//go:build !windows

package system

import (
	"context"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

func alive(pid int) bool { return syscall.Kill(pid, 0) == nil }

func waitDead(t *testing.T, pid int) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if !alive(pid) {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("process %d still alive", pid)
}

// spawnTree starts a shell that forks a long-lived child and records its pid.
func spawnTree(t *testing.T, ctx context.Context) (cmd interface{}, childPid int, run func() error) {
	t.Helper()
	pidFile := filepath.Join(t.TempDir(), "child.pid")
	c := CommandContext(ctx, "/bin/sh", "-c", "sleep 60 & echo $! > "+pidFile+"; wait")
	done := make(chan error, 1)
	go func() { done <- Run(c) }()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if b, err := os.ReadFile(pidFile); err == nil && strings.TrimSpace(string(b)) != "" {
			pid, _ := strconv.Atoi(strings.TrimSpace(string(b)))
			return c, pid, func() error { return <-done }
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("child pid never written")
	return
}

func TestContextCancelKillsWholeProcessGroup(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	_, child, wait := spawnTree(t, ctx)
	if !alive(child) {
		t.Fatal("child should be running")
	}
	cancel()
	if err := wait(); err == nil {
		t.Fatal("expected error after cancel")
	}
	waitDead(t, child)
}

func TestKillAllTerminatesTrackedTrees(t *testing.T) {
	t.Cleanup(func() {
		registry.Lock()
		registry.shutdown = false
		registry.Unlock()
	})
	_, child, wait := spawnTree(t, context.Background())
	if TrackedCount() == 0 {
		t.Fatal("expected a tracked process")
	}
	KillAll()
	_ = wait()
	waitDead(t, child)
	if n := TrackedCount(); n != 0 {
		t.Fatalf("expected registry to be empty, got %d", n)
	}
}

func TestStartAfterShutdownKillsImmediately(t *testing.T) {
	KillAll()
	t.Cleanup(func() {
		registry.Lock()
		registry.shutdown = false
		registry.Unlock()
	})
	if err := Run(Command("/bin/sleep", "30")); err == nil {
		t.Fatal("expected sleep to be killed")
	}
}

func TestTimeoutKillsCommand(t *testing.T) {
	start := time.Now()
	err := RunTimeout(200*time.Millisecond, "/bin/sleep", "30")
	if err == nil {
		t.Fatal("expected timeout error")
	}
	if time.Since(start) > 5*time.Second {
		t.Fatal("timeout did not stop the command promptly")
	}
}

func TestOutputPopulatesExitErrorStderr(t *testing.T) {
	_, err := Output(Command("/bin/sh", "-c", "echo boom >&2; exit 3"))
	ee, ok := err.(interface{ ExitCode() int })
	if !ok || ee.ExitCode() != 3 {
		t.Fatalf("expected exit 3, got %v", err)
	}
}

func TestStartDetachedReaps(t *testing.T) {
	if err := StartDetached(Command("/usr/bin/true")); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(3 * time.Second)
	for TrackedCount() != 0 && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	if TrackedCount() != 0 {
		t.Fatal("detached process was not reaped/unregistered")
	}
}

func TestCancelOperationsKillsTreeAndMarksCancelled(t *testing.T) {
	pidFile := filepath.Join(t.TempDir(), "child.pid")
	cmd := Command("/bin/sh", "-c", "sleep 60 & echo $! > "+pidFile+"; wait")
	release, err := StartCancellable(cmd)
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()

	var childPid int
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) && childPid == 0 {
		if b, err := os.ReadFile(pidFile); err == nil && strings.TrimSpace(string(b)) != "" {
			childPid, _ = strconv.Atoi(strings.TrimSpace(string(b)))
		}
		time.Sleep(20 * time.Millisecond)
	}
	if childPid == 0 {
		t.Fatal("child pid was never written")
	}

	epoch := CancelEpoch()
	if n := CancelOperations(); n != 1 {
		t.Fatalf("CancelOperations signalled %d processes, want 1", n)
	}
	if CancelEpoch() == epoch {
		t.Fatal("CancelEpoch did not change")
	}
	select {
	case err := <-done:
		if err == nil {
			t.Fatal("a cancelled command must exit with an error")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("cancelled command did not exit")
	}
	if !Cancelled(cmd) {
		t.Fatal("Cancelled(cmd) = false after CancelOperations")
	}
	waitDead(t, childPid)
}

func TestCancelOperationsIgnoresUntrackedProcesses(t *testing.T) {
	cmd := Command("/bin/sleep", "0.2")
	if err := Run(cmd); err != nil {
		t.Fatal(err)
	}
	if n := CancelOperations(); n != 0 {
		t.Fatalf("CancelOperations signalled %d processes, want 0", n)
	}
	if Cancelled(cmd) {
		t.Fatal("a plain Run command must not be marked cancelled")
	}
}

func TestTimedOutOnlyForDeadline(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	cmd := CommandContext(ctx, "/bin/sleep", "30")
	release, err := Start(cmd)
	if err != nil {
		t.Fatal(err)
	}
	_ = cmd.Wait()
	if !TimedOut(cmd) {
		t.Fatal("expected TimedOut after the deadline passed")
	}
	release()
	if TimedOut(cmd) {
		t.Fatal("release should forget the timeout")
	}

	parent, cancelParent := context.WithCancel(context.Background())
	cancelled := CommandContext(parent, "/bin/sleep", "30")
	releaseCancelled, err := Start(cancelled)
	if err != nil {
		t.Fatal(err)
	}
	defer releaseCancelled()
	cancelParent()
	_ = cancelled.Wait()
	if TimedOut(cancelled) {
		t.Fatal("a cancelled context is not a timeout")
	}
}
