package brew

import (
	"maps"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestInstalledVersions(t *testing.T) {
	prefix := t.TempDir()
	cellar, caskroom := filepath.Join(prefix, "Cellar"), filepath.Join(prefix, "Caskroom")
	old := time.Now().Add(-time.Hour)
	for _, dir := range []string{
		"Cellar/linked/1.0", "Cellar/linked/2.0", "Cellar/unlinked/1.0", "Cellar/unlinked/2.0", "Cellar/empty",
		"Caskroom/firefox/1.0", "Caskroom/firefox/.metadata", "Caskroom/gone/.metadata", "opt",
	} {
		if err := os.MkdirAll(filepath.Join(prefix, dir), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for _, link := range [][2]string{
		{"../Cellar/linked/1.0", "opt/linked"}, // the older one is active
		{"firefox", "Caskroom/old-name"},
	} {
		if err := os.Symlink(link[0], filepath.Join(prefix, link[1])); err != nil {
			t.Fatal(err)
		}
	}
	for _, dir := range []string{"linked", "unlinked"} {
		if err := os.Chtimes(filepath.Join(cellar, dir, "1.0"), old, old); err != nil {
			t.Fatal(err)
		}
	}

	state, err := installedVersions(cellar, caskroom)
	if err != nil {
		t.Fatal(err)
	}
	if want := map[string]string{"linked": "1.0", "unlinked": "2.0"}; !maps.Equal(state.Formulae, want) {
		t.Errorf("formulae = %v, want %v", state.Formulae, want)
	}
	if want := map[string]string{"firefox": "1.0"}; !maps.Equal(state.Casks, want) {
		t.Errorf("casks = %v, want %v", state.Casks, want)
	}
}

func TestInstalledVersionsWithoutHomebrew(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "missing")
	if _, err := installedVersions(missing, missing); err == nil {
		t.Fatal("a missing Homebrew must not look like everything was removed")
	}
}
