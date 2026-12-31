package tanuki

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestFetchGammaSummary(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test-key" {
			t.Errorf("unexpected auth header: %s", r.Header.Get("Authorization"))
		}
		var req GammaRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			t.Fatalf("decode request: %v", err)
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/v1/gamma/key-levels/primary":
			_, _ = w.Write([]byte(`{
				"ok": true,
				"data": {
					"items": [{
						"symbol": "SPX",
						"expiration_date": "2026-10-23",
						"dte": 2,
						"aliases": ["0", "w1"],
						"is_monthly": false,
						"snapshot_type": "latest",
						"snapshot_at": "2026-10-21T15:59:05.000-04:00",
						"spot_price": 7760.66,
						"levels": {
							"P1": {"strike": 7700, "weight": -61.08},
							"C1": {"strike": 7800, "weight": 100}
						}
					}]
				}
			}`))
		case "/api/v1/gamma/key-levels/secondary":
			_, _ = w.Write([]byte(`{
				"ok": true,
				"data": {
					"items": [{
						"symbol": "SPX",
						"levels": {
							"P2": {"strike": 7725, "weight": -46.67}
						}
					}]
				}
			}`))
		case "/api/v1/gamma/profile-states":
			_, _ = w.Write([]byte(`{
				"ok": true,
				"data": {
					"items": [{
						"symbol": "SPX",
						"profile": {
							"state": "POS",
							"polarity": "positive",
							"state_description": "Positive gamma profile.",
							"is_broken": false,
							"oi_share_pct": 2.81
						}
					}]
				}
			}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	client := NewClient("test-key", srv.URL)
	res := client.FetchGammaSummary(context.Background(), "spx", "w1", "cumulative")
	if res.Error != "" {
		t.Fatalf("unexpected error: %s", res.Error)
	}
	if res.Symbol != "SPX" || res.SpotPrice != 7760.66 {
		t.Fatalf("unexpected summary: %+v", res)
	}
	if res.PrimaryLevels["P1"].Strike != 7700 {
		t.Fatalf("expected P1 7700, got %+v", res.PrimaryLevels["P1"])
	}
	if res.SecondaryLevels["P2"].Strike != 7725 {
		t.Fatalf("expected P2 7725, got %+v", res.SecondaryLevels["P2"])
	}
	if res.Profile == nil || res.Profile.State != "POS" {
		t.Fatalf("expected POS profile, got %+v", res.Profile)
	}
}

func TestFetchStrikeExposure(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/gamma/strikes/net-gex" {
			t.Fatalf("unexpected path: %s", r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"ok": true,
			"data": {
				"symbol": "SPY",
				"expiration_date": "2026-10-23",
				"dte": 0,
				"snapshot_at": "2026-10-23T12:00:00-04:00",
				"spot_price": 580.5,
				"items": [
					{"strike": 585, "value": 12500.5, "levels": ["C1"]},
					{"strike": 580, "value": -4200.0, "levels": ["HVL"]}
				]
			}
		}`))
	}))
	defer srv.Close()

	client := NewClient("test-key", srv.URL)
	res := client.FetchStrikeExposure(context.Background(), "spy", "0", "net-gex", "standalone")
	if res.Error != "" {
		t.Fatalf("unexpected error: %s", res.Error)
	}
	if res.Symbol != "SPY" || res.SpotPrice != 580.5 || len(res.Items) != 2 {
		t.Fatalf("unexpected strike exposure: %+v", res)
	}
	if res.Items[0].Strike != 585 || len(res.Items[0].Levels) != 1 || res.Items[0].Levels[0] != "C1" {
		t.Fatalf("unexpected first item: %+v", res.Items[0])
	}
}
