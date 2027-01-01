package brew

import (
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"testing"
)

// One cask brew cannot load makes `brew info --installed` exit non-zero, but
// stdout still holds every other package. The list keeps them and the failure
// hook still receives brew's diagnostic, so the UI can offer to trust the tap.
func TestGetBrewCasks_partialInstalledInfo(t *testing.T) {
	const stderr = "Error: Refusing to load cask acme/tools/widget from untrusted tap. Run `brew trust acme/tools`.\n"
	exitErr := errors.New("exit status 1")
	runner := &fakeRunner{
		stdout: map[string]string{
			"info --json=v2 --installed":        `{"formulae":[],"casks":[{"token":"firefox","full_token":"firefox","installed":"121.0"}]}`,
			"info --cask --json=v2 --installed": `{"formulae":[],"casks":[{"token":"firefox","full_token":"firefox","installed":"121.0"}]}`,
		},
		errs: map[string]error{
			"info --json=v2 --installed":        fmt.Errorf("%w: %s", exitErr, stderr),
			"info --cask --json=v2 --installed": fmt.Errorf("%w: %s", exitErr, stderr),
		},
	}
	var reported string
	service := newTestListServiceWithFailureHook(runner, nil, func(diagnostic string) { reported = diagnostic })

	casks, err := service.GetBrewCasks()
	if err != nil || len(casks) != 1 || casks[0].Name != "firefox" {
		t.Fatalf("expected the loadable cask, got %v, %v", casks, err)
	}
	if !strings.Contains(reported, "brew trust acme/tools") {
		t.Fatalf("diagnostic not reported, got %q", reported)
	}
}

func TestLoadInstalledInfo_failureWithoutJSON(t *testing.T) {
	runner := &fakeRunner{errs: map[string]error{
		"info --json=v2 --installed":        errors.New("exit status 1"),
		"info --cask --json=v2 --installed": errors.New("exit status 1"),
	}}
	if _, err := loadInstalledInfo(runner, "--cask"); err == nil || isPartialResult(err) {
		t.Fatalf("expected a plain error, got %v", err)
	}
}

func TestIsAdminPasswordError(t *testing.T) {
	for _, stderr := range []string{
		"sudo: no password was provided\nsudo: a password is required",
		"sudo: 3 incorrect password attempts",
	} {
		if !IsAdminPasswordError(stderr) {
			t.Errorf("expected admin password error for %q", stderr)
		}
	}
	if IsAdminPasswordError("Error: Download failed") {
		t.Error("unrelated failure classified as admin password error")
	}
}

// flakyRunner fails the first probe like a timeout, then succeeds.
type flakyRunner struct {
	countingRunner
	firstErr error
}

func (f *flakyRunner) Run(args ...string) ([]byte, error) {
	f.calls++
	if f.calls == 1 {
		return nil, f.firstErr
	}
	return nil, nil
}

func TestCapabilityDetector_retriesAfterTimeout(t *testing.T) {
	runner := &flakyRunner{firstErr: fmt.Errorf("%w after 30s: brew [help trust]", ErrCommandTimeout)}
	detector := NewCapabilityDetector(runner)
	if detector.Capabilities().SupportsTrust {
		t.Fatal("a timed out probe cannot confirm trust support")
	}
	if !detector.Capabilities().SupportsTrust {
		t.Fatal("expected the probe to run again after a timeout")
	}
	if runner.calls != 2 {
		t.Fatalf("expected 2 probes, got %d", runner.calls)
	}
}

func TestCapabilityDetector_cachesDefinitiveAnswer(t *testing.T) {
	runner := &flakyRunner{firstErr: &exec.ExitError{}}
	detector := NewCapabilityDetector(runner)
	detector.Capabilities()
	if detector.Capabilities().SupportsTrust || runner.calls != 1 {
		t.Fatalf("a non-zero exit is a definitive answer, got %d probes", runner.calls)
	}
}
