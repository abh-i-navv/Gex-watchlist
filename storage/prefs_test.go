package storage

import (
	"path/filepath"
	"testing"
)

func TestStoreLoadAndSave(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "prefs.db")
	store, err := OpenStore(dbPath)
	if err != nil {
		t.Fatalf("OpenStore: %v", err)
	}
	defer store.Close()

	// Initial load returns defaults.
	prefs, err := store.LoadPreferences()
	if err != nil {
		t.Fatalf("LoadPreferences: %v", err)
	}
	if prefs.Method != "standalone" || prefs.RefreshIntervalSec != 5 || prefs.AutoRefresh {
		t.Fatalf("unexpected defaults: %+v", prefs)
	}

	// Save custom preferences and reload.
	updated := Preferences{
		Method:             "cumulative",
		AutoRefresh:        true,
		RefreshIntervalSec: 15,
		CustomSymbol:       "NVDA",
		CustomExpiry:       "M1",
		CustomDate:         "",
		CustomCards: []CustomTarget{
			{Symbol: "NVDA", Expiry: "M1"},
		},
	}
	if err := store.SavePreferences(updated); err != nil {
		t.Fatalf("SavePreferences: %v", err)
	}

	reloaded, err := store.LoadPreferences()
	if err != nil {
		t.Fatalf("LoadPreferences after save: %v", err)
	}
	if reloaded.Method != "cumulative" || !reloaded.AutoRefresh || reloaded.RefreshIntervalSec != 15 {
		t.Fatalf("unexpected reloaded prefs: %+v", reloaded)
	}
	if reloaded.CustomSymbol != "NVDA" || len(reloaded.CustomCards) != 1 || reloaded.CustomCards[0].Symbol != "NVDA" {
		t.Fatalf("unexpected reloaded custom fields: %+v", reloaded)
	}
}
