package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadEnvFromSubdir(t *testing.T) {
	origWD, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = os.Chdir(origWD) }()

	sub := filepath.Join(origWD, "build", "bin")
	if err := os.Chdir(sub); err != nil {
		t.Skip("build/bin not present")
	}

	_ = os.Unsetenv("TANUKI_API")
	app := NewApp()
	if !app.HasAPIKey() {
		t.Fatalf("expected HasAPIKey() to be true when launched from %s", sub)
	}
}
