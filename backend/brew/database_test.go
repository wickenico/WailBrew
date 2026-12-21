package brew

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestMissingTaps(t *testing.T) {
	const tinycast = "Error: abue-ammar/homebrew-tinycast does not exist! Run `brew untap abue-ammar/homebrew-tinycast` to remove it."
	output := strings.Join([]string{
		"remote: Repository not found.",
		tinycast, tinycast,
		"owner/tools does not exist! Run `brew untap owner/tools` to remove it.",
		"Error: owner/unknown does not exist!",
		"Error: user/apps does not exist! Run `brew untap owner/apps` to remove it.",
		"Error: user/apps does not exist! Run `brew untap --force user/apps` to remove it.",
		"Error: Authentication failed",
		"fatal: unable to access repository: Could not resolve host",
	}, "\n")
	if got := ParseUpdateWarning(output).BrokenTaps; !slices.Equal(got, []string{"abue-ammar/tinycast", "owner/tools"}) {
		t.Fatalf("unexpected missing taps: %v", got)
	}
}

func TestUntapDuringUpdateDoesNotBlockOrLoseRetry(t *testing.T) {
	started, release := make(chan struct{}), make(chan struct{})
	db := NewDatabaseService(NewExecutorWithEnvProvider("/usr/bin/false", func() []string {
		close(started)
		<-release
		return nil
	}, nil))
	db.lastUpdateTime = time.Now()
	db.lastWarning = &UpdateWarning{BrokenTaps: []string{"owner/tools", "owner/apps"}}
	db.invalidateMissingTap("owner/apps")

	done := make(chan error, 1)
	go func() { done <- db.UpdateBrewDatabase() }()
	select {
	case <-started:
	case err := <-done:
		t.Fatalf("first untap did not trigger a retry (update result: %v)", err)
	}
	invalidated := make(chan struct{})
	go func() {
		db.invalidateMissingTap("owner/tools")
		close(invalidated)
	}()
	select {
	case <-invalidated:
	case <-time.After(2 * time.Second):
		close(release)
		t.Fatalf("untap waited for brew update (update result: %v)", <-done)
	}
	close(release)
	if err := <-done; err == nil || !db.retryAfterUntap {
		t.Fatal("overlapping failed update should allow an immediate retry")
	}
}

func TestMissingTapRecovery(t *testing.T) {
	brewPath := filepath.Join(t.TempDir(), "brew")
	script := `#!/bin/sh
case "$1" in
  update)
    echo update >> "$0.attempts"
    for tap in tools apps; do
      if [ ! -f "$0.$tap" ]; then
        printf 'owner/homebrew-%s does not exist! Run \140brew untap owner/homebrew-%s\140 to remove it.\n' "$tap" "$tap" >&2
        failed=1
      fi
    done
    exit "${failed:-0}" ;;
  untap)
    if [ "$2" = owner/apps ] && [ ! -f "$0.tools" ]; then exit 1; fi
    touch "$0.${2#owner/}" ;;
  outdated) echo '{"formulae":[{"name":"wget","installed_versions":["1"],"current_version":"2"}]}' ;;
  info) echo '{"formulae":[],"casks":[]}' ;;
esac
`
	if err := os.WriteFile(brewPath, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	msg := func(key string, _ map[string]string) string { return key }
	service := NewService(NewExecutor(brewPath, nil, nil), brewPath, os.Environ,
		nil, func() error { return nil }, msg, &recordingEmitter{},
		func() string { return OutdatedFlagNone }, func() string { return "" },
		ExtractJSONFromOutput, func(string) map[string]string { return nil }, nil, nil, nil)

	check := func(attempts int, missing ...string) {
		t.Helper()
		data := service.GetStartupDataWithUpdate()
		warning := service.GetBrewUpdateWarning()
		if (warning == nil) != (len(missing) == 0) || (warning != nil && !slices.Equal(warning.BrokenTaps, missing)) {
			t.Fatalf("warning = %+v, want missing taps %v", warning, missing)
		}
		if len(data.Updatable) != 1 || data.Updatable[0][0] != "wget" {
			t.Fatalf("lost available update: %v", data.Updatable)
		}
		log, err := os.ReadFile(brewPath + ".attempts")
		if err != nil || strings.Count(string(log), "update") != attempts {
			t.Fatalf("expected %d updates, got %q (%v)", attempts, log, err)
		}
	}
	check(1, "owner/tools", "owner/apps")
	service.UntapBrewRepository(t.Context(), "owner/apps", false) // refused
	check(1, "owner/tools", "owner/apps")
	service.UntapBrewRepository(t.Context(), "owner/other", false)
	check(1, "owner/tools", "owner/apps")
	service.UntapBrewRepository(t.Context(), "owner/tools", false)
	check(2, "owner/apps")
	service.UntapBrewRepository(t.Context(), "owner/apps", false)
	check(3)
	service.UntapBrewRepository(t.Context(), "owner/normal", false)
	check(3)
}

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
	if output, err := service.UpdateBrewDatabaseWithOutput(); output != "" || err == nil || !strings.Contains(err.Error(), "temporary network failure") {
		t.Fatalf("cached failure = (%q, %v), want empty output and original error", output, err)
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
