package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestUnreadableSettingsBlockAutomaticAndManualSaves(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	t.Setenv("WAILBREW_CONFIG_FILE", path)
	const broken = `{"landingTab":"doctor","windowWidth":"invalid"}`
	if err := os.WriteFile(path, []byte(broken), 0600); err != nil {
		t.Fatal(err)
	}
	a := NewApp()
	if a.GetLandingTab() != "installed" {
		t.Fatal("partially applied settings")
	}
	if a.SaveWindowGeometry(900, 600, 0, 0, false) == nil || a.SetLandingTab("casks") == nil || a.ToggleFavorite("go") == nil {
		t.Fatal("changes accepted in read-only mode")
	}
	if data, err := os.ReadFile(path); err != nil || string(data) != broken {
		t.Fatalf("file changed: %q, %v", data, err)
	}
	if err := a.ClearConfigFile(); err != nil {
		t.Fatal(err)
	}
	if err := a.SetLandingTab("casks"); err != nil {
		t.Fatal(err)
	}
	if NewApp().GetLandingTab() != "casks" {
		t.Fatal("reset did not restore saving")
	}
}
