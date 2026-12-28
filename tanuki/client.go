package tanuki

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const defaultBaseURL = "https://api.tanukitrade.com"

// Client communicates with the TanukiTrade REST API.
type Client struct {
	baseURL    string
	apiKey     string
	httpClient *http.Client
}

// NewClient creates a TanukiTrade API client using the provided key and optional base URL.
func NewClient(apiKey, baseURL string) *Client {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = defaultBaseURL
	}
	baseURL = strings.TrimRight(baseURL, "/")
	return &Client{
		baseURL: baseURL,
		apiKey:  strings.TrimSpace(apiKey),
		httpClient: &http.Client{
			Timeout: 20 * time.Second,
		},
	}
}

// NewClientFromEnv constructs a Client from environment variables.
func NewClientFromEnv() *Client {
	key := os.Getenv("TANUKI_API")
	if key == "" {
		key = os.Getenv("TANUKI_TOKEN")
	}
	return NewClient(key, os.Getenv("TANUKI_BASE_URL"))
}

// HasAPIKey reports whether an API key is configured.
func (c *Client) HasAPIKey() bool {
	return c.apiKey != ""
}

// GammaRequest is the POST body sent to TanukiTrade gamma endpoints.
type GammaRequest struct {
	Symbol string `json:"symbol,omitempty"`
	Expiry string `json:"expiry,omitempty"`
	Method string `json:"method,omitempty"`
}

// LevelValue represents a key level strike and optional signed GEX weight.
type LevelValue struct {
	Strike float64  `json:"strike"`
	Weight *float64 `json:"weight"`
}

// KeyLevelsItem represents one item from /key-levels/primary or /key-levels/secondary.
type KeyLevelsItem struct {
	Symbol         string                `json:"symbol"`
	ExpirationDate string                `json:"expiration_date"`
	DTE            int                   `json:"dte"`
	Aliases        []string              `json:"aliases"`
	IsMonthly      bool                  `json:"is_monthly"`
	SnapshotType   string                `json:"snapshot_type"`
	SnapshotAt     string                `json:"snapshot_at"`
	SpotPrice      float64               `json:"spot_price"`
	Levels         map[string]LevelValue `json:"levels"`
}

// ConfluenceItem represents a strike with multiple overlapping levels.
type ConfluenceItem struct {
	Strike float64  `json:"strike"`
	Count  int      `json:"count"`
	Levels []string `json:"levels"`
}

// ProfileInfo holds the classified gamma profile state.
type ProfileInfo struct {
	State            string           `json:"state"`
	Polarity         string           `json:"polarity"`
	StateDescription string           `json:"state_description"`
	IsBroken         bool             `json:"is_broken"`
	OISharePct       float64          `json:"oi_share_pct"`
	Confluence       []ConfluenceItem `json:"confluence"`
}

// ProfileStateItem represents one item from /profile-states.
type ProfileStateItem struct {
	Symbol         string      `json:"symbol"`
	ExpirationDate string      `json:"expiration_date"`
	DTE            int         `json:"dte"`
	Aliases        []string    `json:"aliases"`
	IsMonthly      bool        `json:"is_monthly"`
	SnapshotType   string      `json:"snapshot_type"`
	SnapshotAt     string      `json:"snapshot_at"`
	SpotPrice      float64     `json:"spot_price"`
	Profile        ProfileInfo `json:"profile"`
}

type apiResponse[T any] struct {
	OK   bool `json:"ok"`
	Data struct {
		Items []T `json:"items"`
	} `json:"data"`
	Error *struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	} `json:"error,omitempty"`
	Message string `json:"message,omitempty"`
}

// GammaSummary combines primary levels, secondary levels, and profile state for a symbol & expiry.
type GammaSummary struct {
	Symbol          string                `json:"symbol"`
	RequestedExpiry string                `json:"requested_expiry"`
	ExpirationDate  string                `json:"expiration_date"`
	DTE             int                   `json:"dte"`
	Aliases         []string              `json:"aliases"`
	IsMonthly       bool                  `json:"is_monthly"`
	SnapshotAt      string                `json:"snapshot_at"`
	SpotPrice       float64               `json:"spot_price"`
	Method          string                `json:"method"`
	PrimaryLevels   map[string]LevelValue `json:"primary_levels"`
	SecondaryLevels map[string]LevelValue `json:"secondary_levels"`
	Profile         *ProfileInfo          `json:"profile,omitempty"`
	Error           string                `json:"error,omitempty"`
}

func doPost[T any](ctx context.Context, c *Client, path string, reqBody GammaRequest) ([]T, error) {
	if !c.HasAPIKey() {
		return nil, fmt.Errorf("TANUKI_API key is missing in .env")
	}

	payload, err := json.Marshal(reqBody)
	if err != nil {
		return nil, fmt.Errorf("marshal request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+path, bytes.NewReader(payload))
	if err != nil {
		return nil, fmt.Errorf("create request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+c.apiKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("request %s failed: %w", path, err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read response %s: %w", path, err)
	}

	var parsed apiResponse[T]
	if err := json.Unmarshal(body, &parsed); err != nil {
		if resp.StatusCode >= 400 {
			return nil, fmt.Errorf("API %s returned HTTP %d: %s", path, resp.StatusCode, strings.TrimSpace(string(body)))
		}
		return nil, fmt.Errorf("decode response %s: %w", path, err)
	}

	if resp.StatusCode >= 400 || !parsed.OK {
		if parsed.Error != nil && parsed.Error.Message != "" {
			return nil, fmt.Errorf("API error (%s): %s", parsed.Error.Code, parsed.Error.Message)
		}
		if parsed.Message != "" {
			return nil, fmt.Errorf("API error: %s", parsed.Message)
		}
		return nil, fmt.Errorf("API %s returned HTTP %d", path, resp.StatusCode)
	}

	return parsed.Data.Items, nil
}

// FetchGammaSummary fetches primary levels, secondary levels, and profile state concurrently.
func (c *Client) FetchGammaSummary(ctx context.Context, symbol, expiry, method string) GammaSummary {
	sym := strings.ToUpper(strings.TrimSpace(symbol))
	exp := strings.TrimSpace(expiry)
	m := strings.ToLower(strings.TrimSpace(method))
	if m != "cumulative" {
		m = "standalone"
	}

	summary := GammaSummary{
		Symbol:          sym,
		RequestedExpiry: exp,
		Method:          m,
		PrimaryLevels:   map[string]LevelValue{},
		SecondaryLevels: map[string]LevelValue{},
	}

	if sym == "" && exp == "" {
		summary.Error = "Symbol or expiry is required"
		return summary
	}

	req := GammaRequest{
		Symbol: sym,
		Expiry: exp,
		Method: m,
	}

	var (
		wg            sync.WaitGroup
		primaryItems  []KeyLevelsItem
		secondaryItems []KeyLevelsItem
		profileItems  []ProfileStateItem
		primaryErr    error
		secondaryErr  error
		profileErr    error
	)

	wg.Add(3)
	go func() {
		defer wg.Done()
		primaryItems, primaryErr = doPost[KeyLevelsItem](ctx, c, "/api/v1/gamma/key-levels/primary", req)
	}()
	go func() {
		defer wg.Done()
		secondaryItems, secondaryErr = doPost[KeyLevelsItem](ctx, c, "/api/v1/gamma/key-levels/secondary", req)
	}()
	go func() {
		defer wg.Done()
		profileItems, profileErr = doPost[ProfileStateItem](ctx, c, "/api/v1/gamma/profile-states", req)
	}()
	wg.Wait()

	if primaryErr != nil {
		summary.Error = primaryErr.Error()
		return summary
	}

	if len(primaryItems) == 0 {
		summary.Error = fmt.Sprintf("No gamma data found for %s (%s)", sym, exp)
		return summary
	}

	p := primaryItems[0]
	summary.Symbol = p.Symbol
	summary.ExpirationDate = p.ExpirationDate
	summary.DTE = p.DTE
	summary.Aliases = p.Aliases
	summary.IsMonthly = p.IsMonthly
	summary.SnapshotAt = p.SnapshotAt
	summary.SpotPrice = p.SpotPrice
	if p.Levels != nil {
		summary.PrimaryLevels = p.Levels
	}

	if secondaryErr == nil && len(secondaryItems) > 0 && secondaryItems[0].Levels != nil {
		summary.SecondaryLevels = secondaryItems[0].Levels
	}

	if profileErr == nil && len(profileItems) > 0 {
		prof := profileItems[0].Profile
		summary.Profile = &prof
	}

	return summary
}

// FetchStandardLevels fetches 0DTE levels for /ES1, /NQ1, QQQ, and SPY concurrently.
func (c *Client) FetchStandardLevels(ctx context.Context, method string) []GammaSummary {
	targets := []struct {
		symbol string
		expiry string
	}{
		{"/ES1", "0"},
		{"/NQ1", "0"},
		{"QQQ", "0"},
		{"SPY", "0"},
	}

	results := make([]GammaSummary, len(targets))
	var wg sync.WaitGroup
	wg.Add(len(targets))
	for i, t := range targets {
		go func(idx int, sym, exp string) {
			defer wg.Done()
			results[idx] = c.FetchGammaSummary(ctx, sym, exp, method)
		}(i, t.symbol, t.expiry)
	}
	wg.Wait()
	return results
}
