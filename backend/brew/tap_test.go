package brew

import (
	"strings"
	"testing"
	"time"

	"WailBrew/backend/system"
)

// generalTrustWarning is what Homebrew 6 prints on stderr for every command
// while any untrusted tap exists, whether or not the command uses that tap.
const generalTrustWarning = `Warning: The following taps are not trusted:
  openemu-silicon/openemu-silicon
Homebrew is currently ignoring formulae, casks and commands
from these taps because tap trust is required. To trust them, run:
  brew trust openemu-silicon/openemu-silicon
`

func TestUntrustedTapDetectionIgnoresGeneralWarning(t *testing.T) {
	stderr := generalTrustWarning + "Error: No available formula with the name \"nope\".\n"

	if IsUntrustedTapError(stderr) {
		t.Error("the general untrusted-taps warning must not count as a trust error")
	}
	if tap := ExtractUntrustedTap(stderr); tap != "" {
		t.Errorf("ExtractUntrustedTap = %q, want none", tap)
	}
	if tap, ok := TrustRemedy(Capabilities{SupportsTrust: true}, stderr); ok {
		t.Errorf("TrustRemedy offered %q for an unrelated failure", tap)
	}
}

func TestUntrustedTapDetectionFindsBlockingTap(t *testing.T) {
	stderr := generalTrustWarning +
		"Error: Refusing to load cask acme/tools/widget from untrusted tap acme/tools.\n" +
		"Run `brew trust --cask acme/tools/widget` or `brew trust acme/tools` to trust it.\n"

	if !IsUntrustedTapError(stderr) {
		t.Fatal("want a trust error")
	}
	if tap := ExtractUntrustedTap(stderr); tap != "acme/tools" {
		t.Errorf("ExtractUntrustedTap = %q, want acme/tools", tap)
	}
}

func TestCancelledInstallIsNotAFailure(t *testing.T) {
	service, emitter, _ := newImportTestService(t, "#!/bin/sh\nprintf '%s' \""+generalTrustWarning+"\" >&2\necho started\nsleep 30\n")
	logs := make(chan string, 8)
	service.logCallback = func(entry string) { logs <- entry }

	done := make(chan string, 1)
	go func() { done <- service.InstallBrewPackage(t.Context(), "wget", false) }()

	deadline := time.Now().Add(5 * time.Second)
	for !strings.Contains(strings.Join(emitter.data("packageInstallProgress"), "\n"), "started") {
		if time.Now().After(deadline) {
			t.Fatal("install never started")
		}
		time.Sleep(10 * time.Millisecond)
	}
	system.CancelOperations()

	var result string
	select {
	case result = <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("install did not stop after cancel")
	}
	if !strings.HasPrefix(result, "backend.cancelled wget") {
		t.Errorf("result = %q, want the cancelled message", result)
	}
	if trust := emitter.data("packageInstallTrustRequired"); len(trust) != 0 {
		t.Errorf("a cancelled install asked to trust %q", trust)
	}
	if complete := emitter.data("packageInstallComplete"); len(complete) != 1 || complete[0] != outcome(cancelled, result) {
		t.Errorf("complete events = %q, want [%q]", complete, result)
	}
	// The session log must not get an "ERROR:" entry: the UI shows an error
	// toast for those.
	for {
		select {
		case entry := <-logs:
			if strings.HasPrefix(entry, "ERROR:") {
				t.Errorf("cancel was logged as an error: %q", entry)
			}
			if strings.HasPrefix(entry, "CANCELLED:") {
				return
			}
		case <-time.After(2 * time.Second):
			t.Fatal("no CANCELLED log entry")
		}
	}
}

// The real stderr of `brew untap` refusing to remove a tap (#692).
const untapRefusal = `Error: Refusing to untap pikachuexe/freetube because it contains the following installed casks:
pikachuexe/freetube/pikachuexe-freetube
`

func TestParseUntapBlockers(t *testing.T) {
	got := ParseUntapBlockers(untapRefusal)
	if len(got) != 1 || got[0] != "pikachuexe-freetube" {
		t.Errorf("ParseUntapBlockers() = %v, want [pikachuexe-freetube]", got)
	}

	multi := "Error: Refusing to untap a/b because it contains the following installed formulae:\na/b/one\na/b/two\n\nOther text\n"
	if got := ParseUntapBlockers(multi); len(got) != 2 || got[0] != "one" || got[1] != "two" {
		t.Errorf("ParseUntapBlockers(multi) = %v, want [one two]", got)
	}

	if got := ParseUntapBlockers("Error: No available tap a/b."); got != nil {
		t.Errorf("ParseUntapBlockers(other failure) = %v, want nil", got)
	}
}

func TestParseUpdateWarningFindsMissingTap(t *testing.T) {
	output := `==> Updating Homebrew...
remote: Repository not found.
fatal: repository 'https://github.com/abue-ammar/homebrew-tinycast/' not found
Error: abue-ammar/homebrew-tinycast does not exist! Run ` + "`brew untap abue-ammar/homebrew-tinycast`" + ` to remove it.
`
	w := ParseUpdateWarning(output)
	if len(w.BrokenTaps) != 1 || w.BrokenTaps[0] != "abue-ammar/tinycast" {
		t.Errorf("BrokenTaps = %v, want [abue-ammar/tinycast]", w.BrokenTaps)
	}
	if !strings.HasPrefix(w.Message, "fatal:") {
		t.Errorf("Message = %q", w.Message)
	}
}

func TestUpdateWarningOnlyAfterFailure(t *testing.T) {
	s := NewDatabaseService(nil)
	if s.UpdateWarning() != nil {
		t.Error("no update yet: want nil warning")
	}
	s.lastUpdateErr = errBoom{}
	s.lastUpdateOutput = "Error: a/homebrew-b does not exist! Run `brew untap a/homebrew-b` to remove it."
	w := s.UpdateWarning()
	if w == nil || len(w.BrokenTaps) != 1 || w.BrokenTaps[0] != "a/b" {
		t.Errorf("UpdateWarning() = %+v", w)
	}
}

type errBoom struct{}

func (errBoom) Error() string { return "exit status 1" }
