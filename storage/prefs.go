package storage

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	_ "modernc.org/sqlite"
)

// CustomTarget represents a saved custom symbol/expiry lookup.
type CustomTarget struct {
	Symbol string `json:"symbol"`
	Expiry string `json:"expiry"`
}

// Preferences holds persisted user settings.
type Preferences struct {
	Method             string         `json:"method"`
	AutoRefresh        bool           `json:"auto_refresh"`
	RefreshIntervalSec int            `json:"refresh_interval_sec"`
	CustomSymbol       string         `json:"custom_symbol"`
	CustomExpiry       string         `json:"custom_expiry"`
	CustomDate         string         `json:"custom_date"`
	CustomCards        []CustomTarget `json:"custom_cards"`
	MultiChartLayout   string         `json:"multi_chart_layout"`
	MultiChartPanes    []CustomTarget `json:"multi_chart_panes"`
}

// DefaultPreferences returns the initial default user preferences.
func DefaultPreferences() Preferences {
	return Preferences{
		Method:             "standalone",
		AutoRefresh:        false,
		RefreshIntervalSec: 5,
		CustomSymbol:       "SPY",
		CustomExpiry:       "w1",
		CustomDate:         "",
		CustomCards:        []CustomTarget{},
		MultiChartLayout:   "2x2",
		MultiChartPanes: []CustomTarget{
			{Symbol: "/ES1", Expiry: "0"},
			{Symbol: "/NQ1", Expiry: "0"},
			{Symbol: "QQQ", Expiry: "0"},
			{Symbol: "SPY", Expiry: "0"},
		},
	}
}

// Store persists user preferences in SQLite.
type Store struct {
	db *sql.DB
}

// DefaultDBPath returns the OS user-config path for the preferences database.
func DefaultDBPath() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "gex-watchlist.db", nil
	}
	dir := filepath.Join(base, "gex-watchlist")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", fmt.Errorf("create config dir: %w", err)
	}
	return filepath.Join(dir, "preferences.db"), nil
}

// OpenStore opens or creates the SQLite preferences database at dbPath.
func OpenStore(dbPath string) (*Store, error) {
	if dir := filepath.Dir(dbPath); dir != "" && dir != "." {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, fmt.Errorf("create db dir: %w", err)
		}
	}

	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}

	const schema = `
	CREATE TABLE IF NOT EXISTS preferences (
		key TEXT PRIMARY KEY,
		value TEXT NOT NULL
	);`
	if _, err := db.Exec(schema); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("init schema: %w", err)
	}

	return &Store{db: db}, nil
}

// Close closes the underlying SQLite database.
func (s *Store) Close() error {
	if s == nil || s.db == nil {
		return nil
	}
	return s.db.Close()
}

// LoadPreferences reads saved preferences, falling back to defaults for missing keys.
func (s *Store) LoadPreferences() (Preferences, error) {
	prefs := DefaultPreferences()
	if s == nil || s.db == nil {
		return prefs, nil
	}

	var raw string
	err := s.db.QueryRow(`SELECT value FROM preferences WHERE key = 'user_prefs'`).Scan(&raw)
	if err == sql.ErrNoRows {
		return prefs, nil
	}
	if err != nil {
		return prefs, fmt.Errorf("query preferences: %w", err)
	}

	if err := json.Unmarshal([]byte(raw), &prefs); err != nil {
		return DefaultPreferences(), fmt.Errorf("decode preferences: %w", err)
	}

	if prefs.Method != "cumulative" {
		prefs.Method = "standalone"
	}
	if prefs.RefreshIntervalSec < 5 {
		prefs.RefreshIntervalSec = 5
	}
	if prefs.CustomCards == nil {
		prefs.CustomCards = []CustomTarget{}
	}
	if prefs.MultiChartLayout != "1x1" && prefs.MultiChartLayout != "2x1" && prefs.MultiChartLayout != "2x2" {
		prefs.MultiChartLayout = "2x2"
	}
	if len(prefs.MultiChartPanes) == 0 {
		prefs.MultiChartPanes = DefaultPreferences().MultiChartPanes
	}
	return prefs, nil
}

// SavePreferences writes user preferences to SQLite.
func (s *Store) SavePreferences(prefs Preferences) error {
	if s == nil || s.db == nil {
		return nil
	}

	if prefs.Method != "cumulative" {
		prefs.Method = "standalone"
	}
	if prefs.RefreshIntervalSec < 5 {
		prefs.RefreshIntervalSec = 5
	}
	if prefs.CustomCards == nil {
		prefs.CustomCards = []CustomTarget{}
	}
	if prefs.MultiChartLayout != "1x1" && prefs.MultiChartLayout != "2x1" && prefs.MultiChartLayout != "2x2" {
		prefs.MultiChartLayout = "2x2"
	}
	if len(prefs.MultiChartPanes) == 0 {
		prefs.MultiChartPanes = DefaultPreferences().MultiChartPanes
	}

	data, err := json.Marshal(prefs)
	if err != nil {
		return fmt.Errorf("encode preferences: %w", err)
	}

	_, err = s.db.Exec(
		`INSERT INTO preferences (key, value) VALUES ('user_prefs', ?)
		 ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
		string(data),
	)
	if err != nil {
		return fmt.Errorf("save preferences: %w", err)
	}
	return nil
}
