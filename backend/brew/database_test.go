package brew

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestDatabaseUpdateRetriesFailureAndCachesSuccess(t *testing.T) {
	brewPath := filepath.Join(t.TempDir(), "brew")
	brewScript := `#!/bin/sh
printf 'attempt\n' >> "$0.attempts"
if [ ! -f "$0.failed" ]; then
    touch "$0.failed"
    echo 'temporary network failure' >&2
    exit 1
fi
printf 'Updated Homebrew\n'
`
	if err := os.WriteFile(brewPath, []byte(brewScript), 0o755); err != nil {
		t.Fatal(err)
	}

	service := NewDatabaseService(NewExecutor(brewPath, nil, nil))
	if _, err := service.UpdateBrewDatabaseWithOutput(); err == nil || !strings.Contains(err.Error(), "temporary network failure") {
		t.Fatalf("first update error = %v, want network failure", err)
	}
	if err := service.UpdateBrewDatabase(); err == nil || !strings.Contains(err.Error(), "temporary network failure") {
		t.Fatalf("cached failure = %v, want original error", err)
	}
	assertAttempts := func(want int) {
		t.Helper()
		attempts, err := os.ReadFile(brewPath + ".attempts")
		if err != nil {
			t.Fatal(err)
		}
		if got := strings.Count(string(attempts), "attempt\n"); got != want {
			t.Fatalf("brew update executions = %d, want %d", got, want)
		}
	}
	assertAttempts(1)

	service.lastUpdateTime = time.Now().Add(-brewUpdateRetryInterval)
	output, err := service.UpdateBrewDatabaseWithOutput()
	if err != nil || output != "Updated Homebrew\n" {
		t.Fatalf("retry returned (%q, %v), want successful output", output, err)
	}
	assertAttempts(2)

	if err := service.UpdateBrewDatabase(); err != nil {
		t.Fatalf("cached success returned error: %v", err)
	}
	assertAttempts(2)
}

func TestParseUpdateWarningWithSharedErrorPrefix(t *testing.T) {
	first := "Error: owner/homebrew-one does not exist! Run `brew untap owner/homebrew-one` to remove it."
	output := first + "\n" +
		"owner/homebrew-two does not exist! Run `brew untap owner/homebrew-two` to remove it.\n" +
		"owner/homebrew-three does not exist! Run `brew untap other/homebrew-three` to remove it."
	warning := ParseUpdateWarning(output)
	if warning.Message != first {
		t.Errorf("message = %q, want %q", warning.Message, first)
	}
	if got := warning.BrokenTaps; len(got) != 2 || got[0] != "owner/one" || got[1] != "owner/two" {
		t.Fatalf("broken taps = %v, want [owner/one owner/two]", got)
	}
}

func TestOnlyMatchExplicitUntapAdvice(t *testing.T) {
	output := "Error: owner/homebrew-old does not exist!\n" +
		"Error: owner/homebrew-old does not exist! Run `brew untap other/homebrew-old` to remove it.\n" +
		"Error: owner/homebrew-old does not exist! Run `brew untap owner/homebrew-old --force` to remove it."
	if taps := ParseUpdateWarning(output).BrokenTaps; len(taps) != 0 {
		t.Fatalf("unexpected advice: %v", taps)
	}
}

func TestUntapDuringRefreshPreservesImmediateRetry(t *testing.T) {
	path := filepath.Join(t.TempDir(), "brew")
	script := `#!/bin/sh
if [ "$1" = untap ]; then
    [ "$2" != "owner/blocked" ]
    exit $?
fi
if [ ! -f "$0.first" ]; then
    touch "$0.first"
elif [ ! -f "$0.second" ]; then
    touch "$0.second"
    while [ ! -f "$0.resume" ]; do sleep 0.02; done
else
    exit 0
fi
` + "echo 'Error: owner/homebrew-one does not exist! Run `brew untap owner/homebrew-one` to remove it.' >&2\n" +
		"echo 'Error: owner/homebrew-two does not exist! Run `brew untap owner/homebrew-two` to remove it.' >&2\n" +
		"echo 'Error: owner/homebrew-blocked does not exist! Run `brew untap owner/homebrew-blocked` to remove it.' >&2\nexit 1\n"
	if err := os.WriteFile(path, []byte(script), 0700); err != nil {
		t.Fatal(err)
	}
	db := NewDatabaseService(NewExecutor(path, nil, nil))
	emitter := &recordingEmitter{}
	tap := NewTapService(path, func() []string { return nil }, func(k string, _ map[string]string) string { return k }, emitter, nil)
	tap.onUntap = db.invalidateFailure
	if err := db.UpdateBrewDatabase(); err == nil {
		t.Fatal("expected failure")
	}
	if len(db.UpdateWarning().BrokenTaps) != 3 {
		t.Fatalf("missing taps: %+v", db.UpdateWarning())
	}
	for _, name := range []string{"owner/blocked", "owner/unrelated"} {
		tap.UntapBrewRepository(t.Context(), name, false)
		if db.lastUpdateTime.IsZero() {
			t.Fatalf("%s invalidated the cache", name)
		}
	}
	tap.UntapBrewRepository(t.Context(), "owner/one", false)
	if !db.lastUpdateTime.IsZero() {
		t.Fatal("removal did not invalidate failure")
	}
	done := make(chan error, 1)
	go func() { done <- db.UpdateBrewDatabase() }()
	defer func() { _ = os.WriteFile(path+".resume", nil, 0600) }()
	deadline := time.Now().Add(4 * time.Second)
	for {
		if _, err := os.Stat(path + ".second"); err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("retry never started")
		}
		time.Sleep(10 * time.Millisecond)
	}
	removed := make(chan string, 1)
	go func() { removed <- tap.UntapBrewRepository(t.Context(), "owner/two", false) }()
	select {
	case msg := <-removed:
		if msg != "backend.untap.success" {
			t.Fatal(msg)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("untap waited for brew update")
	}
	if err := os.WriteFile(path+".resume", nil, 0600); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err == nil {
		t.Fatal("expected second failure")
	}
	if err := db.UpdateBrewDatabase(); err != nil || db.UpdateWarning() != nil {
		t.Fatalf("expected immediate recovery: %v", err)
	}
	db.invalidateFailure("")
	if db.lastUpdateTime.IsZero() {
		t.Fatal("manual retry invalidated a success")
	}
}

func TestParseNewPackagesFromUpdateOutput(t *testing.T) {
	db := NewDatabaseService(nil)
	for _, tt := range []struct {
		name, output    string
		formulae, casks []string
	}{
		{name: "empty output"},
		{name: "no new packages", output: "==> Updating Homebrew...\nAlready up-to-date."},
		{
			name: "only new sections in output order",
			output: `==> Updated Homebrew!
Updated 2 taps (homebrew/core and homebrew/cask).
==> New Formulae
zstd: Compression utility

  foo@2: Tool: second version
==> New Casks
visual-studio-code: Code editor
alfred: Application launcher
==> Outdated Formulae
git
==> Outdated Casks
firefox`,
			formulae: []string{"zstd", "foo@2"},
			casks:    []string{"visual-studio-code", "alfred"},
		},
		{
			name:     "formulae without descriptions",
			output:   "==> New Formulae\r\n  jq  \r\n==> Deleted Formulae\r\nold-tool\r\n",
			formulae: []string{"jq"},
		},
		{
			name:   "standalone casks without trailing newline",
			output: "==> New Casks\nwailbrew: Homebrew GUI",
			casks:  []string{"wailbrew"},
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got := db.ParseNewPackagesFromUpdateOutput(tt.output)
			if got == nil || got.NewFormulae == nil || got.NewCasks == nil {
				t.Fatalf("expected non-nil package lists, got %#v", got)
			}
			if !slices.Equal(got.NewFormulae, tt.formulae) || !slices.Equal(got.NewCasks, tt.casks) {
				t.Errorf("got formulae %v, casks %v; want formulae %v, casks %v", got.NewFormulae, got.NewCasks, tt.formulae, tt.casks)
			}
		})
	}
}
