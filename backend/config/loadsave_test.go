package config

import (
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestLoadFailureProtectsSettingsUntilRecovery(t *testing.T) {
	for _, broken := range []string{`{"brewPath":`, `{"brewPath":"partial","landingTab":42}`, "null"} {
		t.Run(broken, func(t *testing.T) {
			c, dir := isolatedConfig(t)
			path := filepath.Join(dir, "config.json")
			if err := os.WriteFile(path, []byte(broken), 0600); err != nil {
				t.Fatal(err)
			}
			if c.Load() == nil || c.LoadError() == nil {
				t.Fatal("expected read-only mode")
			}
			if c.BrewPath != "" || c.LandingTab != "casks" {
				t.Fatal("partially loaded invalid settings")
			}
			if c.Save() == nil || c.Update(func(next *Config) { next.WindowWidth = 999 }) == nil {
				t.Fatal("write allowed after failed load")
			}
			if _, err := c.MoveToDirectory(t.TempDir()); err == nil {
				t.Fatal("relocation allowed after failed load")
			}
			if data, err := os.ReadFile(path); err != nil || string(data) != broken {
				t.Fatalf("original changed: %q, %v", data, err)
			}
			if err := os.WriteFile(path, []byte(`{"landingTab":"doctor"}`), 0600); err != nil {
				t.Fatal(err)
			}
			if err := c.Load(); err != nil {
				t.Fatal(err)
			}
			if c.LoadError() != nil || c.LandingTab != "doctor" || !c.AutoRelaunch || len(c.Favorites) != 0 {
				t.Fatal("settings not restored")
			}
			if err := c.Save(); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestUpdateFailureKeepsOriginalSettings(t *testing.T) {
	c, dir := isolatedConfig(t)
	path := filepath.Join(dir, "config.json")
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	err := c.Update(func(next *Config) { next.Favorites[0] = "changed"; next.LandingTab = "doctor" })
	if err == nil || c.Favorites[0] != "go" || c.LandingTab != "casks" {
		t.Fatal("failed write changed in-memory settings")
	}
	if err := c.Load(); err == nil {
		t.Fatal("expected read failure")
	}
	if err := c.Reset(); err == nil {
		t.Fatal("reset must not remove a directory")
	}
}

func TestConcurrentSettingsUpdates(t *testing.T) {
	c, _ := isolatedConfig(t)
	var wg sync.WaitGroup
	for i := range 12 {
		wg.Go(func() {
			if err := c.Update(func(next *Config) {
				next.Favorites = append(next.Favorites, fmt.Sprint(i))
			}); err != nil {
				t.Error(err)
			}
			_ = c.Snapshot()
		})
	}
	wg.Wait()
	var loaded Config
	if err := loaded.Load(); err != nil {
		t.Fatal(err)
	}
	if len(loaded.Favorites) != 13 {
		t.Fatalf("lost changes: %v", loaded.Favorites)
	}
}

func TestAtomicSavePreservesSymlink(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "config.json")
	target := filepath.Join(dir, "settings.json")
	t.Setenv("WAILBREW_CONFIG_FILE", path)
	if err := os.Symlink("settings.json", path); err != nil {
		t.Fatal(err)
	}
	var c Config
	if c.Load() == nil || c.Save() == nil {
		t.Fatal("dangling link treated as a fresh install")
	}
	if err := os.WriteFile(target, []byte("{}"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	old, err := os.Stat(target)
	if err != nil {
		t.Fatal(err)
	}
	if err := c.Save(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Readlink(path); err != nil {
		t.Fatal(err)
	}
	updated, err := os.Stat(target)
	if err != nil {
		t.Fatal(err)
	}
	if os.SameFile(old, updated) || updated.Mode().Perm() != 0600 {
		t.Fatal("expected private replacement file")
	}
}
