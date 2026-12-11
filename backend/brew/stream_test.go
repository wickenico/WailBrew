package brew

import (
	"errors"
	"os/exec"
	"testing"
	"time"

	"WailBrew/backend/system"
)

func TestRunStreamingCommand_Success(t *testing.T) {
	cmd := exec.Command("/bin/sh", "-c", "echo out1; echo err1 >&2; echo out2")

	var stdoutLines, stderrLines []string
	phase, stderrText, err := runStreamingCommand(cmd,
		func(line string) { stdoutLines = append(stdoutLines, line) },
		func(line string) { stderrLines = append(stderrLines, line) },
	)

	if phase != phaseNone {
		t.Fatalf("expected phaseNone, got %v (err=%v)", phase, err)
	}
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if len(stdoutLines) != 2 || stdoutLines[0] != "out1" || stdoutLines[1] != "out2" {
		t.Fatalf("unexpected stdout lines: %v", stdoutLines)
	}
	if len(stderrLines) != 1 || stderrLines[0] != "err1" {
		t.Fatalf("unexpected stderr lines: %v", stderrLines)
	}
	if stderrText != "err1\n" {
		t.Fatalf("unexpected stderrText: %q", stderrText)
	}
}

func TestRunStreamingCommand_RunFailure(t *testing.T) {
	cmd := exec.Command("/bin/sh", "-c", "echo boom >&2; exit 1")

	phase, stderrText, err := runStreamingCommand(cmd, nil, nil)

	if phase != phaseRun {
		t.Fatalf("expected phaseRun, got %v", phase)
	}
	if err == nil {
		t.Fatal("expected an error")
	}
	if stderrText != "boom\n" {
		t.Fatalf("unexpected stderrText: %q", stderrText)
	}
}

func TestRunStreamingCommand_StartFailure(t *testing.T) {
	cmd := exec.Command("/nonexistent-binary-should-not-exist")

	phase, _, err := runStreamingCommand(cmd, nil, nil)

	if phase != phaseStart {
		t.Fatalf("expected phaseStart, got %v", phase)
	}
	if err == nil {
		t.Fatal("expected an error")
	}
}

// A line longer than the scanner limit must not wedge the child on a full
// pipe: the remainder is drained and the command still completes.
func TestRunStreamingCommand_OversizedLineDoesNotHang(t *testing.T) {
	cmd := exec.Command("/bin/sh", "-c", "head -c 3000000 /dev/zero | tr '\\0' 'a'; echo; echo done")

	finished := make(chan struct{})
	go func() {
		defer close(finished)
		phase, _, err := runStreamingCommand(cmd, nil, nil)
		if phase != phaseNone || err != nil {
			t.Errorf("unexpected result: phase=%v err=%v", phase, err)
		}
	}()

	select {
	case <-finished:
	case <-time.After(15 * time.Second):
		t.Fatal("runStreamingCommand hung on an oversized line")
	}
}

func TestRunStreamingCommand_UserCancel(t *testing.T) {
	cmd := system.Command("/bin/sh", "-c", "echo started; sleep 60")

	started := make(chan struct{}, 1)
	type result struct {
		phase streamPhase
		err   error
	}
	done := make(chan result, 1)
	go func() {
		phase, _, err := runStreamingCommand(cmd, func(string) {
			select {
			case started <- struct{}{}:
			default:
			}
		}, nil)
		done <- result{phase, err}
	}()

	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("command never produced output")
	}
	system.CancelOperations()

	select {
	case r := <-done:
		if r.phase != phaseRun {
			t.Fatalf("expected phaseRun, got %v", r.phase)
		}
		if !errors.Is(r.err, ErrCancelled) {
			t.Fatalf("expected ErrCancelled, got %v", r.err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("cancelled command did not return")
	}
}
