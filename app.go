package main

import (
	"context"
	"os"
	"path/filepath"

	"tanuki-trades/market"
	"tanuki-trades/storage"
	"tanuki-trades/tanuki"

	"github.com/joho/godotenv"
)

// App struct
type App struct {
	ctx    context.Context
	client *tanuki.Client
	store  *storage.Store
}

// NewApp creates a new App application struct
func NewApp() *App {
	loadEnvFile()
	a := &App{
		client: tanuki.NewClientFromEnv(),
	}
	a.ensureStore()
	return a
}

// startup is called when the app starts. The context is saved
// so we can call the runtime methods
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.ensureClient()
	a.ensureStore()
}

func (a *App) shutdown(ctx context.Context) {
	if a.store != nil {
		_ = a.store.Close()
	}
}

func (a *App) ensureClient() {
	if a.client == nil || !a.client.HasAPIKey() {
		loadEnvFile()
		a.client = tanuki.NewClientFromEnv()
	}
}

func (a *App) ensureStore() {
	if a.store != nil {
		return
	}
	dbPath, err := storage.DefaultDBPath()
	if err != nil {
		return
	}
	if store, err := storage.OpenStore(dbPath); err == nil {
		a.store = store
	}
}

func loadEnvFile() {
	var starts []string
	if wd, err := os.Getwd(); err == nil {
		starts = append(starts, wd)
	}
	if exe, err := os.Executable(); err == nil {
		starts = append(starts, filepath.Dir(exe))
	}

	for _, start := range starts {
		dir := start
		for i := 0; i < 5; i++ {
			candidate := filepath.Join(dir, ".env")
			if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
				if err := godotenv.Load(candidate); err == nil {
					return
				}
			}
			parent := filepath.Dir(dir)
			if parent == dir {
				break
			}
			dir = parent
		}
	}
}

// HasAPIKey reports whether a TanukiTrade API key is loaded.
func (a *App) HasAPIKey() bool {
	a.ensureClient()
	return a.client.HasAPIKey()
}

// GetPreferences returns persisted user preferences from SQLite.
func (a *App) GetPreferences() storage.Preferences {
	a.ensureStore()
	if a.store == nil {
		return storage.DefaultPreferences()
	}
	prefs, err := a.store.LoadPreferences()
	if err != nil {
		return storage.DefaultPreferences()
	}
	return prefs
}

// SavePreferences persists user preferences to SQLite.
func (a *App) SavePreferences(prefs storage.Preferences) error {
	a.ensureStore()
	if a.store == nil {
		return nil
	}
	return a.store.SavePreferences(prefs)
}

// GetStandardLevels fetches 0DTE key levels for /ES1, /NQ1, QQQ, and SPY.
func (a *App) GetStandardLevels(method string) []tanuki.GammaSummary {
	a.ensureClient()
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return a.client.FetchStandardLevels(ctx, method)
}

// GetCustomLevels fetches key levels for any user-specified symbol and expiry.
func (a *App) GetCustomLevels(symbol string, expiry string, method string) tanuki.GammaSummary {
	a.ensureClient()
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return a.client.FetchGammaSummary(ctx, symbol, expiry, method)
}

// GetStrikeExposure fetches strike-by-strike exposure data for live charting.
func (a *App) GetStrikeExposure(symbol string, expiry string, metric string, method string) tanuki.StrikeExposure {
	a.ensureClient()
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return a.client.FetchStrikeExposure(ctx, symbol, expiry, metric, method)
}

// GetCandles fetches OHLCV candlesticks for TradingView-style charting.
func (a *App) GetCandles(symbol string, interval string) market.CandleResponse {
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return market.FetchCandles(ctx, "", symbol, interval)
}
