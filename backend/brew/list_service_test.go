package brew

import (
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"
)

// fakeRunner mimics *Executor's two capture modes: Run merges stderr into the
// returned bytes (CombinedOutput), RunStdoutOnly does not. Keyed by the joined
// argument list. Like *Executor, a failing command still returns whatever it
// printed, so partial results can be tested.
type fakeRunner struct {
	stdout map[string]string
	stderr map[string]string
	errs   map[string]error
}

func argKey(args ...string) string { return strings.Join(args, " ") }

func (f *fakeRunner) Run(args ...string) ([]byte, error) {
	k := argKey(args...)
	return []byte(f.stderr[k] + f.stdout[k]), f.errs[k]
}

func (f *fakeRunner) RunStdoutOnly(args ...string) ([]byte, error) {
	k := argKey(args...)
	return []byte(f.stdout[k]), f.errs[k]
}

func (f *fakeRunner) RunNoCacheStdoutOnly(args ...string) ([]byte, error) {
	return f.RunStdoutOnly(args...)
}

func (f *fakeRunner) RunWithTimeoutStdoutOnly(_ time.Duration, args ...string) ([]byte, error) {
	return f.RunStdoutOnly(args...)
}

// Homebrew writes deprecation warnings from third-party taps to stderr while
// still producing valid JSON on stdout. Reading the install reason through a
// combined-output call puts "Warning: ..." in front of the JSON, so the parse
// fails and every package silently reports its origin as "unknown".
func TestGetBrewPackages_installReasonSurvivesStderrWarnings(t *testing.T) {
	const infoJSON = `{"formulae":[{"name":"wget","installed":[{"installed_on_request":true}]}]}`

	runner := &fakeRunner{
		stdout: map[string]string{
			"list --formula --versions":  "wget 1.21\n",
			"info --json=v2 --installed": infoJSON,
		},
		stderr: map[string]string{
			"info --json=v2 --installed": "Warning: Calling `depends_on :macos` is deprecated!\n",
		},
	}

	service := newTestListService(runner, nil)

	packages, _ := service.GetBrewPackages()

	if len(packages) != 1 {
		t.Fatalf("expected 1 package, got %v", packages)
	}
	if reason := packages[0].InstallReason; reason != "on_request" {
		t.Fatalf("expected install reason %q, got %q", "on_request", reason)
	}
}

// A pinned formula must be flagged in the returned row so the UI can render
// its pin toggle in the "unpin" state and the outdated check can exclude it.
func TestGetBrewPackages_surfacesPinnedState(t *testing.T) {
	const infoJSON = `{"formulae":[
		{"name":"wget","desc":"Download files","pinned":true,"installed":[{"installed_on_request":true}]},
		{"name":"jq","pinned":false,"installed":[{"installed_on_request":true}]}
	]}`

	runner := &fakeRunner{
		stdout: map[string]string{
			"list --formula --versions":  "wget 1.21\njq 1.7\n",
			"info --json=v2 --installed": infoJSON,
		},
	}

	service := newTestListService(runner, nil)
	packages, _ := service.GetBrewPackages()

	if len(packages) != 2 {
		t.Fatalf("expected 2 packages, got %v", packages)
	}
	if !packages[0].IsPinned {
		t.Fatal("expected wget to be pinned")
	}
	if packages[0].Desc != "Download files" {
		t.Fatalf("expected formula description: %v", packages[0])
	}
	if packages[1].IsPinned {
		t.Fatal("expected jq to be unpinned")
	}
}

// A pinned cask must likewise be flagged, now that Homebrew supports pinning
// casks (Homebrew/brew#22276) symmetrically with formulae.
func TestGetBrewCasks_surfacesPinnedState(t *testing.T) {
	runner := &fakeRunner{stdout: map[string]string{
		"info --json=v2 --installed": `{"casks":[{"token":"firefox","full_token":"firefox","pinned":true,"installed":"120.0","desc":"Web browser","artifacts":[{"app":["Firefox.app"],"target":"/Applications/Firefox.app"}]}]}`,
	}}
	casks, err := newTestListService(runner, nil).GetBrewCasks()
	want := []InstalledPackage{{
		Name: "firefox", FullName: "firefox", InstalledVersion: "120.0", IsPinned: true,
		Desc: "Web browser", AppBundle: "/Applications/Firefox.app",
	}}
	if err != nil || !reflect.DeepEqual(casks, want) {
		t.Fatalf("got %+v, %v, want %+v", casks, err, want)
	}
}

func TestGetBrewCasks_fullName(t *testing.T) {
	runner := &fakeRunner{stdout: map[string]string{
		"info --json=v2 --installed": `{"casks":[{"token":"orca","full_token":"stablyai/orca/orca","installed":"1.4.226","pinned":true}]}`,
	}}
	casks, err := newTestListService(runner, nil).GetBrewCasks()
	want := []InstalledPackage{{Name: "orca", FullName: "stablyai/orca/orca", InstalledVersion: "1.4.226", IsPinned: true}}
	if err != nil || !reflect.DeepEqual(casks, want) {
		t.Fatalf("got %v, want %v", casks, want)
	}

}

func TestGetBrewCasks_infoError(t *testing.T) {
	runner := &fakeRunner{errs: map[string]error{"info --json=v2 --installed": errors.New("lookup failed"), "info --cask --json=v2 --installed": errors.New("lookup failed")}}
	casks, err := newTestListService(runner, nil).GetBrewCasks()
	if err == nil || err.Error() != "lookup failed" || casks != nil {
		t.Fatalf("got %v, %v, want the cause", casks, err)
	}
}

// The remedies around a failure are translated; brew's own words are not.
func TestListErrorsAreTranslated(t *testing.T) {
	broken := errors.New("uninitialized constant Cask::CaskLoader")
	runner := &fakeRunner{errs: map[string]error{
		"info --json=v2 --installed":        broken,
		"info --cask --json=v2 --installed": broken,
		"formulae":                          errors.New("exit status 1"),
	}}
	service := newTestListService(runner, nil)
	_, brokenErr := service.GetBrewCasks()
	_, failedErr := service.GetAllBrewPackages()
	_, emptyErr := service.GetAllBrewCasks()
	service.validateFunc = func() error { return errors.New("brew not found") }
	_, validationErr := service.GetBrewPackages()
	for _, tc := range []struct {
		name string
		err  error
		want string
	}{
		{"broken Homebrew", brokenErr, broken.Error() + "\n\nbackend.errors.brokenHomebrew"},
		{"failed catalog", failedErr, "exit status 1\n\nbackend.errors.freshInstall"},
		{"empty catalog", emptyErr, "backend.errors.emptyCatalog"},
		{"validation", validationErr, "backend.errors.validation brew not found"},
	} {
		if tc.err == nil || tc.err.Error() != tc.want {
			t.Errorf("%s: got %v, want %s", tc.name, tc.err, tc.want)
		}
	}
}

func newTestListService(runner commandRunner, logFunc func(string)) *ListService {
	return newTestListServiceWithFailureHook(runner, logFunc, nil)
}

func newTestListServiceWithFailureHook(runner commandRunner, logFunc func(string), onFailure func(string)) *ListService {
	if logFunc == nil {
		logFunc = func(string) {}
	}
	if onFailure == nil {
		onFailure = func(string) {}
	}
	return NewListService(runner,
		func() error { return nil },
		logFunc, onFailure, testBackendMsg)
}

// testBackendMsg stands in for the translations: the key and its error.
func testBackendMsg(key string, params map[string]string) string {
	return strings.TrimSpace(key + " " + params["error"])
}

// Homebrew names the untrusted tap and the exact recovery command in its
// diagnostic. Read paths must hand that text to the failure hook so the UI can
// offer the trust action that already exists for install and tap flows.
func TestGetBrewCasks_reportsDiagnosticWhenTapIsUntrusted(t *testing.T) {
	const diagnostic = "exit status 1: Error: Refusing to load cask " +
		"macos-fuse-t/cask/fuse-t-sshfs from untrusted tap macos-fuse-t/cask."

	runner := &fakeRunner{
		errs: map[string]error{"info --json=v2 --installed": errors.New(diagnostic), "info --cask --json=v2 --installed": errors.New(diagnostic)},
	}

	var reported []string
	service := newTestListServiceWithFailureHook(runner, nil, func(stderr string) {
		reported = append(reported, stderr)
	})

	_, _ = service.GetBrewCasks()

	if len(reported) != 1 {
		t.Fatalf("expected the failure diagnostic to be reported once, got %d", len(reported))
	}
	if tap, ok := TrustRemedy(Capabilities{SupportsTrust: true}, reported[0]); !ok || tap != "macos-fuse-t/cask" {
		t.Fatalf("reported diagnostic did not yield the untrusted tap: %q", reported[0])
	}
}

// A malformed install-reason payload silently degrades every package to
// "unknown". Swallowing the parse error leaves no trace of why, so the failure
// must reach the session log.
func TestGetBrewPackages_logsWhenInstallReasonJSONIsUnreadable(t *testing.T) {
	runner := &fakeRunner{
		stdout: map[string]string{
			"list --formula --versions":  "wget 1.21\n",
			"info --json=v2 --installed": "this is not json",
		},
	}

	var logged []string
	service := newTestListService(runner, func(msg string) { logged = append(logged, msg) })

	_, _ = service.GetBrewPackages()

	if len(logged) == 0 {
		t.Fatal("expected a log entry when the install-reason JSON could not be parsed")
	}
}

// One broken cask (for example from an untrusted tap) makes the combined info
// call fail. The formula list must still load via the scoped fallback.
func TestGetBrewPackages_fallsBackWhenCombinedInfoFails(t *testing.T) {
	runner := &fakeRunner{
		stdout: map[string]string{
			"list --formula --versions":            "wget 1.21\n",
			"info --formula --json=v2 --installed": `{"formulae":[{"name":"wget","installed":[{"installed_on_request":true}]}]}`,
		},
		errs: map[string]error{"info --json=v2 --installed": errors.New("untrusted tap")},
	}
	pkgs, _ := newTestListService(runner, nil).GetBrewPackages()
	if len(pkgs) != 1 || pkgs[0].InstallReason != "on_request" {
		t.Fatalf("expected wget with on_request via fallback, got %v", pkgs)
	}
}

// failingOutputRunner returns its output together with an error, as *Executor
// does when brew exits non-zero after printing a result.
type failingOutputRunner struct {
	fakeRunner
	output string
	err    error
}

func (f *failingOutputRunner) Run(args ...string) ([]byte, error) {
	return []byte(f.output), f.err
}

// Homebrew before 7.0.19 listed the untapped homebrew/core and homebrew/cask
// in `tap-info --installed` (API mode) and exited 1, while the JSON for the
// real taps was still complete.
func TestGetTapTrustMap_parsesOutputWhenTapInfoExitsNonZero(t *testing.T) {
	runner := &failingOutputRunner{
		output: `Error: homebrew/core: Not installed
[{"name":"homebrew/cask","installed":false,"trusted":true},` +
			`{"name":"homebrew/core","installed":false,"trusted":true},` +
			`{"name":"hashicorp/tap","installed":true,"trusted":false},` +
			`{"name":"mongodb/brew","installed":true,"trusted":true}]`,
		err: errors.New("exit status 1"),
	}
	service := NewListService(runner, nil, nil, nil, nil)

	got := service.getTapTrustMap()
	want := map[string]bool{"hashicorp/tap": false, "mongodb/brew": true}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("getTapTrustMap() = %v, want %v", got, want)
	}
}

func TestGetTapTrustMap_emptyWhenTapInfoFailsWithoutOutput(t *testing.T) {
	runner := &failingOutputRunner{err: errors.New("exit status 1")}
	service := NewListService(runner, nil, nil, nil, nil)

	if got := service.getTapTrustMap(); len(got) != 0 {
		t.Fatalf("getTapTrustMap() = %v, want empty map", got)
	}
}

// `brew casks` skips untrusted taps with only a stderr warning, so the catalog
// views need the list of untrusted taps to explain the gap.
func TestGetUntrustedTaps(t *testing.T) {
	runner := &fakeRunner{stdout: map[string]string{
		"tap-info --installed --json=v1": `[
			{"name":"zeta/tap","official":false,"installed":true,"trusted":false},
			{"name":"homebrew/cask","official":true,"installed":false,"trusted":false},
			{"name":"alpha/tap","official":false,"installed":true,"trusted":false},
			{"name":"good/tap","official":false,"installed":true,"trusted":true},
			{"name":"old/tap","official":false,"installed":true}
		]`,
	}}
	s := &ListService{executor: runner}
	want := []string{"alpha/tap", "zeta/tap"}
	if got := s.GetUntrustedTaps(); !reflect.DeepEqual(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func (f *fakeRunner) RunWithTimeout(_ time.Duration, args ...string) ([]byte, error) {
	return f.Run(args...)
}

func TestGetBrewTaps(t *testing.T) {
	runner := &fakeRunner{stdout: map[string]string{
		"tap":                            "good/tap\nbad/tap\nold/tap\n",
		"tap-info --installed --json=v1": `[{"name":"good/tap","trusted":true},{"name":"bad/tap","trusted":false},{"name":"old/tap"}]`,
	}}
	yes, no := true, false
	want := []Tap{{Name: "good/tap", Trusted: &yes}, {Name: "bad/tap", Trusted: &no}, {Name: "old/tap"}}
	if got, err := newTestListService(runner, nil).GetBrewTaps(); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, %v, want %+v", got, err, want)
	}
}

// A failed list must not take the others down, and the UI must never get null.
func TestStartupDataReportsErrorsPerList(t *testing.T) {
	runner := &fakeRunner{
		stdout: map[string]string{"list --formula --versions": "wget 1.21\n"},
		errs:   map[string]error{"tap": errors.New("taps failed"), "leaves": errors.New("leaves failed")},
	}
	data := NewStartupService(newTestListService(runner, nil), newTestOutdatedService(runner), nil).GetStartupData()
	if len(data.Packages) != 1 || data.PackagesError != "" {
		t.Errorf("packages = %v, %q", data.Packages, data.PackagesError)
	}
	if data.Taps == nil || data.TapsError != "taps failed" || data.Leaves == nil || data.LeavesError != "leaves failed" {
		t.Errorf("data = %+v", data)
	}
	if data.Updatable == nil || data.UpdatableError != "" {
		t.Errorf("updatable = %v, %q", data.Updatable, data.UpdatableError)
	}
}
