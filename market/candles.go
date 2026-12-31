package market

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Candle represents a single OHLCV bar for TradingView Lightweight Charts.
type Candle struct {
	Time   int64   `json:"time"`
	Open   float64 `json:"open"`
	High   float64 `json:"high"`
	Low    float64 `json:"low"`
	Close  float64 `json:"close"`
	Volume float64 `json:"volume"`
}

// CandleResponse holds fetched OHLCV bars and metadata.
type CandleResponse struct {
	Symbol      string   `json:"symbol"`
	YahooSymbol string   `json:"yahoo_symbol"`
	IsFallback  bool     `json:"is_fallback"`
	Interval    string   `json:"interval"`
	Candles     []Candle `json:"candles"`
	Error       string   `json:"error,omitempty"`
}

// MapSymbolToYahoo maps TanukiTrade tickers (including /ES1, /NQ1, SPX) to Yahoo Finance symbols.
func MapSymbolToYahoo(symbol string) string {
	s := strings.ToUpper(strings.TrimSpace(symbol))
	switch s {
	case "/ES1", "/ES", "ES", "ES1!":
		return "ES=F"
	case "/NQ1", "/NQ", "NQ", "NQ1!":
		return "NQ=F"
	case "/RTY1", "/RTY", "RTY", "RTY1!":
		return "RTY=F"
	case "/YM1", "/YM", "YM", "YM1!":
		return "YM=F"
	case "/GC1", "/GC", "GC", "GC1!":
		return "GC=F"
	case "/SI1", "/SI", "SI", "SI1!":
		return "SI=F"
	case "/MES1", "/MES", "MES":
		return "MES=F"
	case "/MNQ1", "/MNQ", "MNQ":
		return "MNQ=F"
	case "SPX":
		return "^GSPC"
	case "NDX":
		return "^NDX"
	case "RUT":
		return "^RUT"
	case "VIX":
		return "^VIX"
	default:
		return strings.TrimPrefix(s, "/")
	}
}

func intervalRange(interval string) (string, string) {
	switch strings.ToLower(strings.TrimSpace(interval)) {
	case "1m":
		return "1m", "5d"
	case "15m":
		return "15m", "5d"
	case "1h", "60m":
		return "60m", "1mo"
	case "1d":
		return "1d", "6mo"
	default:
		return "5m", "5d"
	}
}

func fallbackYahooSymbol(yahooSym string) string {
	switch yahooSym {
	case "ES=F", "MES=F":
		return "^GSPC"
	case "NQ=F", "MNQ=F":
		return "^NDX"
	case "RTY=F":
		return "^RUT"
	case "YM=F":
		return "^DJI"
	default:
		return ""
	}
}

type yahooChartResp struct {
	Chart struct {
		Result []struct {
			Timestamp  []int64 `json:"timestamp"`
			Indicators struct {
				Quote []struct {
					Open   []*float64 `json:"open"`
					High   []*float64 `json:"high"`
					Low    []*float64 `json:"low"`
					Close  []*float64 `json:"close"`
					Volume []*float64 `json:"volume"`
				} `json:"quote"`
			} `json:"indicators"`
		} `json:"result"`
		Error *struct {
			Code        string `json:"code"`
			Description string `json:"description"`
		} `json:"error"`
	} `json:"chart"`
}

// FetchCandles fetches OHLCV candlesticks from Yahoo Finance.
func FetchCandles(ctx context.Context, baseURL, symbol, interval string) CandleResponse {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = "https://query1.finance.yahoo.com"
	}
	baseURL = strings.TrimRight(baseURL, "/")

	iv, rng := intervalRange(interval)
	yahooSym := MapSymbolToYahoo(symbol)
	out := CandleResponse{
		Symbol:      strings.ToUpper(strings.TrimSpace(symbol)),
		YahooSymbol: yahooSym,
		Interval:    iv,
		Candles:     []Candle{},
	}

	if yahooSym == "" {
		out.Error = "Symbol is required"
		return out
	}

	out = fetchYahooCandles(ctx, baseURL, out.Symbol, yahooSym, iv, rng)
	if out.Error == "" && len(out.Candles) == 0 {
		if fb := fallbackYahooSymbol(yahooSym); fb != "" {
			fbOut := fetchYahooCandles(ctx, baseURL, out.Symbol, fb, iv, rng)
			if fbOut.Error == "" && len(fbOut.Candles) > 0 {
				fbOut.IsFallback = true
				return fbOut
			}
		}
	}
	return out
}

func fetchYahooCandles(ctx context.Context, baseURL, origSym, yahooSym, iv, rng string) CandleResponse {
	out := CandleResponse{
		Symbol:      origSym,
		YahooSymbol: yahooSym,
		Interval:    iv,
		Candles:     []Candle{},
	}

	endpoint := fmt.Sprintf("%s/v8/finance/chart/%s?interval=%s&range=%s&includePrePost=true",
		baseURL, url.PathEscape(yahooSym), url.QueryEscape(iv), url.QueryEscape(rng))

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		out.Error = fmt.Sprintf("create request: %v", err)
		return out
	}
	req.Header.Set("User-Agent", "Mozilla/5.0")

	client := &http.Client{Timeout: 15 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		out.Error = fmt.Sprintf("fetch candles failed: %v", err)
		return out
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		out.Error = fmt.Sprintf("read candles response: %v", err)
		return out
	}

	var parsed yahooChartResp
	if err := json.Unmarshal(body, &parsed); err != nil {
		out.Error = fmt.Sprintf("decode candles: %v", err)
		return out
	}

	if parsed.Chart.Error != nil {
		out.Error = fmt.Sprintf("%s: %s", parsed.Chart.Error.Code, parsed.Chart.Error.Description)
		return out
	}
	if len(parsed.Chart.Result) == 0 {
		out.Error = fmt.Sprintf("No candle data found for %s", yahooSym)
		return out
	}

	res := parsed.Chart.Result[0]
	if len(res.Indicators.Quote) == 0 {
		out.Error = fmt.Sprintf("No OHLC quotes for %s", yahooSym)
		return out
	}

	q := res.Indicators.Quote[0]
	candles := make([]Candle, 0, len(res.Timestamp))
	for i, ts := range res.Timestamp {
		if i >= len(q.Open) || i >= len(q.High) || i >= len(q.Low) || i >= len(q.Close) {
			break
		}
		if q.Open[i] == nil || q.High[i] == nil || q.Low[i] == nil || q.Close[i] == nil {
			continue
		}
		var vol float64
		if i < len(q.Volume) && q.Volume[i] != nil {
			vol = *q.Volume[i]
		}
		candles = append(candles, Candle{
			Time:   ts,
			Open:   *q.Open[i],
			High:   *q.High[i],
			Low:    *q.Low[i],
			Close:  *q.Close[i],
			Volume: vol,
		})
	}
	out.Candles = candles
	return out
}
