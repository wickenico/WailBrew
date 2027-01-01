package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"WailBrew/backend/brew"
	"WailBrew/backend/config"
)

// A fixture matching the JSON emitted by v0.15.8's Config, not the current
// serializer. Explicit false values are intentional: defaults must not override them.
const legacy0158Config = `{
  "brewPath": "/opt/homebrew/bin/brew",
  "gitRemote": "https://example.org/brew.git",
  "bottleDomain": "https://example.org/bottles",
  "outdatedFlag": "none",
  "caskAppDir": "/Applications/Other",
  "customCaskOpts": "--fontdir=/Library/Fonts",
  "customOutdatedArgs": "--verbose --formula",
  "proxy": "http://127.0.0.1:8080",
  "landingTab": "security",
  "noQuarantine": true,
  "autoRelaunch": false,
  "autoCleanupAfterUpgrade": true,
  "uninstallCaskWithZap": true,
  "favorites": ["go", "visual-studio-code", "user/tap/tool"],
  "sortFavoritesToTop": true,
  "windowWidth": 1180,
  "windowHeight": 820,
  "windowX": 42,
  "windowY": -20,
  "windowMaximized": true
}`

func TestUpgradeFrom0158PreservesSettingsAndSnapshots(t *testing.T) {
	for _, location := range []string{"xdg", "legacy", "selected", "override"} {
		t.Run(location, func(t *testing.T) {
			home := t.TempDir()
			xdg := filepath.Join(home, ".config")
			t.Setenv("HOME", home)
			t.Setenv("XDG_CONFIG_HOME", xdg)
			t.Setenv("APPDATA", filepath.Join(home, "AppData"))
			t.Setenv("WAILBREW_CONFIG_FILE", "")
			path := filepath.Join(xdg, "wailbrew", "config.json")
			switch location {
			case "legacy":
				path = filepath.Join(home, ".wailbrew", "config.json")
			case "selected":
				path = filepath.Join(home, "custom settings", "config.json")
				dir, err := os.UserConfigDir()
				if err != nil {
					t.Fatal(err)
				}
				locator := filepath.Join(dir, "WailBrew", "config-location.json")
				encoded, err := json.Marshal(path)
				if err != nil {
					t.Fatal(err)
				}
				writeMigrationFixture(t, locator, encoded)
			case "override":
				path = filepath.Join(home, "overridden", "settings.json")
				t.Setenv("WAILBREW_CONFIG_FILE", path)
			}
			writeMigrationFixture(t, path, []byte(legacy0158Config))
			name := "2026-12-22_09-30-00--before-upgrade.Brewfile"
			snapshotPath := filepath.Join(filepath.Dir(path), "snapshots", name)
			content := []byte("tap \"user/tap\"\nbrew \"go\"\ncask \"visual-studio-code\"\n")
			writeMigrationFixture(t, snapshotPath, content)

			app := NewApp()
			if err := app.config.LoadError(); err != nil {
				t.Fatal(err)
			}
			resolved, err := app.config.ResolvedPath()
			if err != nil || resolved != path {
				t.Fatalf("config resolved to %q, want %q (%v)", resolved, path, err)
			}
			want := *config.New() // settings added since then get their defaults
			if err := json.Unmarshal([]byte(legacy0158Config), &want); err != nil {
				t.Fatal(err)
			}
			checkSettings := func(a *App) {
				t.Helper()
				// JSON compares every persisted field, ignoring private runtime state.
				gotJSON, err := json.Marshal(a.config.Snapshot())
				if err != nil {
					t.Fatal(err)
				}
				var got Config
				if err := json.Unmarshal(gotJSON, &got); err != nil {
					t.Fatal(err)
				}
				if !reflect.DeepEqual(got, want) {
					t.Fatal("persisted settings changed during upgrade")
				}
				if a.GetLandingTab() != "security" || a.GetAutoRelaunch() || !a.GetSortFavoritesToTop() ||
					!reflect.DeepEqual(a.GetFavorites(), want.Favorites) {
					t.Fatal("loaded configuration not reflected in app getters")
				}
			}
			checkSettings(app)
			if data, err := os.ReadFile(path); err != nil || !bytes.Equal(data, []byte(legacy0158Config)) {
				t.Fatal("initial load rewrote the legacy config")
			}
			// A normal save by the new app must retain all unrelated settings.
			if err := app.SaveWindowGeometry(1200, 850, 50, 60, false); err != nil {
				t.Fatal(err)
			}
			want.WindowWidth, want.WindowHeight, want.WindowX, want.WindowY, want.WindowMaximized = 1200, 850, 50, 60, false
			// Reload after a normal save, as on restart after an upgrade.
			checkSettings(NewApp())
			svc := brew.NewSnapshotService("", nil, config.GetSnapshotsDir)
			entries, err := svc.ListSnapshots()
			if err != nil || len(entries) != 1 || entries[0].FileName != name || entries[0].Label != "before-upgrade" {
				t.Fatalf("old Brewfile snapshot not listed: %v (%v)", entries, err)
			}
			if data, err := os.ReadFile(snapshotPath); err != nil || !bytes.Equal(data, content) {
				t.Fatal("snapshot changed")
			}
		})
	}
}

func writeMigrationFixture(t *testing.T, path string, contents []byte) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, contents, 0600); err != nil {
		t.Fatal(err)
	}
}

type migrationCaskService struct {
	brew.Service
	info brew.WailbrewCaskInfo
	err  error
}

func (s migrationCaskService) GetWailbrewCaskInfo() (brew.WailbrewCaskInfo, error) {
	return s.info, s.err
}

func TestMajorReleaseUpdatePath(t *testing.T) {
	originalVersion := Version
	t.Cleanup(func() { Version = originalVersion })
	for _, tc := range []struct {
		name, current, latest string
		installed, available  bool
	}{
		{"Homebrew upgrade", "0.15.8", "1.0.0", true, true},
		{"Manual installation", "0.15.8", "1.0.0", false, true},
		{"Prefixed version", "v0.15.8", "v1.0.0", true, true},
		{"Already upgraded", "1.0.0", "1.0.0", true, false},
		{"Stale tap", "1.0.0", "0.15.8", true, false},
		{"Subsequent patch", "1.0.0", "1.0.1", true, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			Version = tc.current
			a := &App{brewService: migrationCaskService{info: brew.WailbrewCaskInfo{Version: tc.latest, Installed: tc.installed}}}
			info, err := a.CheckForUpdates()
			if err != nil || info.Available != tc.available || info.InstalledViaHomebrew != tc.installed ||
				info.LatestVersion != strings.TrimPrefix(tc.latest, "v") ||
				info.ReleaseURL != "https://github.com/wickenico/WailBrew/releases/tag/v"+strings.TrimPrefix(tc.latest, "v") ||
				info.CurrentVersion != tc.current {
				t.Fatalf("unexpected update check: %#v, %v", info, err)
			}
		})
	}
	a := &App{brewService: migrationCaskService{err: errors.New("offline")}}
	if _, err := a.CheckForUpdates(); err == nil {
		t.Fatal("offline update check reported no update")
	}
}
