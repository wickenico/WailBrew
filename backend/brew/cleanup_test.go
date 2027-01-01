package brew

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"WailBrew/backend/system"
)

func TestCleanupRefreshesEstimateImmediately(t *testing.T) {
	dir := t.TempDir()
	brewPath := filepath.Join(dir, "brew")
	// Simulate removable files appearing again between cleanup runs.
	script := `#!/bin/sh
state="$(dirname "$0")/removable"
if [ "$2" = "--dry-run" ]; then
    if [ -f "$state" ]; then
        echo '==> This operation would free approximately 137.4MB of disk space.'
    fi
else
    rm -f "$state"
    echo '==> This operation has freed approximately 137.4MB of disk space.'
fi
`
	if err := os.WriteFile(brewPath, []byte(script), 0700); err != nil {
		t.Fatal(err)
	}
	s, emitter := newCleanupTestService(brewPath)
	for range 2 {
		if err := os.WriteFile(filepath.Join(dir, "removable"), nil, 0600); err != nil {
			t.Fatal(err)
		}
		if estimate, err := s.GetBrewCleanupDryRun(); err != nil || estimate != "137.4MB" {
			t.Fatalf("before cleanup: estimate = %q, error = %v", estimate, err)
		}
		if result := s.RunBrewCleanupDryRun(t.Context()); !strings.Contains(result, `"completed"`) || !strings.Contains(emitter.last("cleanupProgress"), "would free approximately 137.4MB") {
			t.Fatalf("before cleanup: dry run = %q, events = %q", result, emitter.data("cleanupProgress"))
		}
		if result := s.RunBrewCleanup(t.Context()); !strings.Contains(result, "backend.cleanup.success") || !strings.Contains(emitter.last("cleanupProgress"), "has freed") {
			t.Fatalf("cleanup = %q, events = %q", result, emitter.data("cleanupProgress"))
		}
		if estimate, err := s.GetBrewCleanupDryRun(); err != nil || estimate != "0B" {
			t.Fatalf("after cleanup: estimate = %q, error = %v", estimate, err)
		}
		if result := s.RunBrewCleanupDryRun(t.Context()); !strings.Contains(result, "backend.cleanup.nothing") {
			t.Fatalf("after cleanup: dry run = %q", result)
		}
	}
}

func newCleanupTestService(brewPath string) (*serviceImpl, *recordingEmitter) {
	emitter := &recordingEmitter{}
	msg := func(key string, params map[string]string) string {
		return strings.TrimSpace(key + " " + params["command"] + " " + params["error"])
	}
	env := func() []string { return nil }
	return &serviceImpl{
		executor:       NewExecutor(brewPath, nil, nil),
		brewPath:       brewPath,
		getBrewEnvFunc: env,
		getBackendMsg:  msg,
		eventEmitter:   emitter,
		actionsService: &ActionsService{getBackendMsg: msg, getBrewEnvFunc: env},
	}, emitter
}

func (r *recordingEmitter) last(name string) string {
	if all := r.data(name); len(all) > 0 {
		return all[len(all)-1]
	}
	return ""
}

func TestCleanupReportsFailure(t *testing.T) {
	brewPath := filepath.Join(t.TempDir(), "brew")
	script := "#!/bin/sh\necho 'Uninstalling old'\necho 'Error: Permission denied' >&2\nexit 1\n"
	if err := os.WriteFile(brewPath, []byte(script), 0700); err != nil {
		t.Fatal(err)
	}
	s, emitter := newCleanupTestService(brewPath)
	result := s.RunBrewAutoremove(t.Context())
	if !strings.Contains(result, `"failed"`) || !strings.Contains(result, "backend.cleanup.failed brew autoremove exit status 1") {
		t.Errorf("result = %q", result)
	}
	if log := strings.Join(emitter.data("cleanupProgress"), "\n"); !strings.Contains(log, "Uninstalling old") || !strings.Contains(log, "⚠️ Error: Permission denied") {
		t.Errorf("progress = %q", log)
	}
}

func TestCleanupCanBeCancelled(t *testing.T) {
	brewPath := filepath.Join(t.TempDir(), "brew")
	if err := os.WriteFile(brewPath, []byte("#!/bin/sh\necho started\nsleep 60\n"), 0700); err != nil {
		t.Fatal(err)
	}
	s, emitter := newCleanupTestService(brewPath)
	done := make(chan string, 1)
	go func() { done <- s.RunBrewCleanup(t.Context()) }()
	deadline := time.Now().Add(10 * time.Second)
	for emitter.last("cleanupProgress") == "" {
		if time.Now().After(deadline) {
			t.Fatal("cleanup did not start")
		}
		time.Sleep(10 * time.Millisecond)
	}
	system.CancelOperations()
	select {
	case result := <-done:
		if !strings.Contains(result, `"cancelled"`) {
			t.Errorf("result = %q", result)
		}
	case <-time.After(15 * time.Second):
		t.Fatal("cleanup was not stopped")
	}
}
