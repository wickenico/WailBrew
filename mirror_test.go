package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBottleMirrorLeavesGitUntouched(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	t.Setenv("WAILBREW_CONFIG_FILE", path)
	const legacy = "https://example.org/brew.git"
	if err := os.WriteFile(path, []byte(`{"gitRemote":"`+legacy+`","bottleDomain":"https://example.org/bottles"}`), 0600); err != nil {
		t.Fatal(err)
	}
	a := NewApp()
	check := func(want string) {
		t.Helper()
		var domain string
		for _, entry := range a.getBrewEnv() {
			if strings.HasPrefix(entry, "HOMEBREW_") && strings.Contains(entry, "GIT_REMOTE=") {
				t.Fatal("unexpected Git override")
			}
			if value, ok := strings.CutPrefix(entry, "HOMEBREW_BOTTLE_DOMAIN="); ok {
				domain = value
			}
		}
		if domain != want || a.GetMirrorSource()["bottleDomain"] != want {
			t.Fatalf("got %q, want %q", domain, want)
		}
	}
	check("https://example.org/bottles")
	if err := a.SetMirrorSource(" https://mirror.example.org/bottles/ "); err != nil {
		t.Fatal(err)
	}
	check("https://mirror.example.org/bottles")
	for _, bad := range []string{"https://", "ftp://example.org", "https://user:pass@example.org", "https://example.org?x=1", "https://example.org/a b"} {
		if err := a.SetMirrorSource(bad); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
	check("https://mirror.example.org/bottles")
	if err := a.SetMirrorSource(""); err != nil {
		t.Fatal(err)
	}
	check("")
	a = NewApp()
	check("")
	if a.config.Snapshot().GitRemote != legacy {
		t.Fatal("lost legacy Git setting")
	}
}
