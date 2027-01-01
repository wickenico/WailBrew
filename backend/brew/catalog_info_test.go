package brew

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestGetCatalogInfo(t *testing.T) {
	cache := t.TempDir()
	if err := os.MkdirAll(filepath.Join(cache, "api", "internal"), 0o755); err != nil {
		t.Fatal(err)
	}
	for path, content := range map[string]string{
		"formula_aliases.txt":      "golang|go\nold|unlisted\n",
		"internal/executables.txt": "go:go gofmt\nripgrep(14.1.0):rg\n",
	} {
		if err := os.WriteFile(filepath.Join(cache, "api", path), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	runner := &fakeRunner{stdout: map[string]string{
		"formulae":                    "go\nripgrep\n",
		"casks":                       "font-fira\nfoo\nplain\n",
		"desc --search --formula /./": "Warning: something: else\n==> Formulae\ngo: Open source language: simple\nripgrep: Search tool like grep\n",
		"desc --search --cask /./":    "==> Casks\nfoo: (Foo (Beta), Bar) Does things\nplain: No name\n",
		"--cache":                     cache + "\n",
	}}

	got := newTestListService(runner, nil).GetCatalogInfo()
	want := &CatalogInfo{
		Formulae: map[string]CatalogEntryInfo{
			"go":      {Desc: "Open source language: simple", Aliases: []string{"golang"}, Commands: []string{"go", "gofmt"}},
			"ripgrep": {Desc: "Search tool like grep", Commands: []string{"rg"}},
		},
		Casks: map[string]CatalogEntryInfo{
			"font-fira": {},
			"foo":       {Desc: "Does things", AppNames: []string{"Foo (Beta)", "Bar"}},
			"plain":     {Desc: "No name"},
		},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

// An older Homebrew may refuse the search; the lists must keep working.
func TestGetCatalogInfoWithoutHomebrewSupport(t *testing.T) {
	failed := errors.New("unsupported")
	runner := &fakeRunner{errs: map[string]error{
		"formulae": failed, "casks": failed,
		"desc --search --formula /./": failed, "desc --search --cask /./": failed, "--cache": failed,
	}}
	got := newTestListService(runner, nil).GetCatalogInfo()
	if got.Formulae == nil || got.Casks == nil || len(got.Formulae)+len(got.Casks) != 0 {
		t.Fatalf("got %+v, want empty maps", got)
	}
}
