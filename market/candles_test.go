package market

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestMapSymbolToYahoo(t *testing.T) {
	cases := map[string]string{
		"/ES1": "ES=F",
		"/nq1": "NQ=F",
		"SPX":  "^GSPC",
		"QQQ":  "QQQ",
		"SPY":  "SPY",
	}
	for in, want := range cases {
		if got := MapSymbolToYahoo(in); got != want {
			t.Errorf("MapSymbolToYahoo(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestFetchCandles(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"chart": {
				"result": [{
					"timestamp": [1700000000, 1700000300],
					"indicators": {
						"quote": [{
							"open": [580.1, 581.0],
							"high": [581.5, 582.0],
							"low": [579.8, 580.5],
							"close": [581.0, 581.8],
							"volume": [1000, 1500]
						}]
					}
				}]
			}
		}`))
	}))
	defer srv.Close()

	res := FetchCandles(context.Background(), srv.URL, "SPY", "5m")
	if res.Error != "" {
		t.Fatalf("unexpected error: %s", res.Error)
	}
	if len(res.Candles) != 2 || res.Candles[1].Close != 581.8 {
		t.Fatalf("unexpected candles: %+v", res.Candles)
	}
}
