package brew

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const formulaAnalyticsJSON = `{
  "category": "formula_install_on_request",
  "start_date": "2026-11-02",
  "end_date": "2026-12-02",
  "items": [
    {"number": 1, "formula": "gh", "count": "328,217", "percent": "3.73"},
    {"number": 2, "formula": "hashicorp/tap/terraform", "count": "200,000", "percent": "2.10"},
    {"number": 3, "formula": "node", "count": "243,783", "percent": "2.77"},
    {"number": 4, "formula": "removed-formula", "count": "1,000", "percent": "0.01"},
    {"number": 5, "formula": "git", "count": "999", "percent": "0.01"}
  ]
}`

const formulaInfoJSON = `{"formulae": [
  {"name": "gh", "full_name": "gh", "desc": "GitHub command-line tool", "homepage": "https://cli.github.com/"},
  {"name": "node", "full_name": "node", "desc": null, "homepage": "https://nodejs.org/"},
  {"name": "git", "full_name": "git", "desc": "Distributed revision control system", "homepage": "https://git-scm.com"}
], "casks": []}`

// fakeTrendingRunner returns canned brew output and records the commands.
type fakeTrendingRunner struct {
	outputs  map[string]string
	failures map[string]bool
	commands []string
}

func (f *fakeTrendingRunner) run(args ...string) ([]byte, error) {
	command := strings.Join(args, " ")
	f.commands = append(f.commands, command)
	key := args[0]
	if f.failures[key] {
		return nil, errors.New("brew " + key + " failed")
	}
	return []byte(f.outputs[key]), nil
}

func (f *fakeTrendingRunner) RunStdoutOnly(args ...string) ([]byte, error) { return f.run(args...) }

func (f *fakeTrendingRunner) RunWithTimeoutStdoutOnly(_ time.Duration, args ...string) ([]byte, error) {
	return f.run(args...)
}

func newTestTrendingService(t *testing.T, serverURL string, runner *fakeTrendingRunner) *trendingService {
	t.Helper()
	cacheDir := t.TempDir()
	service := newTrendingService(runner, func() []string {
		return []string{"HOMEBREW_API_DOMAIN=" + serverURL + "/api"}
	}, nil)
	service.cacheDir = func() (string, error) { return cacheDir, nil }
	return service
}

func TestTrendingServiceGet(t *testing.T) {
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		if r.URL.Path != "/api/analytics/install-on-request/30d.json" {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write([]byte(formulaAnalyticsJSON))
	}))
	defer server.Close()

	runner := &fakeTrendingRunner{outputs: map[string]string{
		"formulae": "gh\nnode\ngit\n",
		"info":     formulaInfoJSON,
	}}
	service := newTestTrendingService(t, server.URL, runner)

	result, err := service.Get(context.Background(), TrendingFormulae, TrendingInstallsOnRequest, "30d")
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if result.Stale || result.Metric != TrendingInstallsOnRequest || result.StartDate != "2026-11-02" || result.EndDate != "2026-12-02" {
		t.Fatalf("unexpected result metadata: %+v", result)
	}

	want := []TrendingPackage{
		{Rank: 1, Name: "gh", Desc: "GitHub command-line tool", Homepage: "https://cli.github.com/", Count: 328217, Percent: 3.73},
		{Rank: 2, Name: "node", Homepage: "https://nodejs.org/", Count: 243783, Percent: 2.77},
		{Rank: 3, Name: "git", Desc: "Distributed revision control system", Homepage: "https://git-scm.com", Count: 999, Percent: 0.01},
	}
	if len(result.Packages) != len(want) {
		t.Fatalf("got %d packages, want %d: %+v", len(result.Packages), len(want), result.Packages)
	}
	for i := range want {
		if result.Packages[i] != want[i] {
			t.Errorf("package %d = %+v, want %+v", i, result.Packages[i], want[i])
		}
	}

	infoCommand := runner.commands[len(runner.commands)-1]
	if infoCommand != "info --json=v2 --formula gh node git" {
		t.Errorf("brew info command = %q", infoCommand)
	}

	// A second call within the TTL is served from memory.
	if _, err := service.Get(context.Background(), TrendingFormulae, TrendingInstallsOnRequest, "30d"); err != nil {
		t.Fatalf("cached Get: %v", err)
	}
	if requests.Load() != 1 {
		t.Errorf("requests = %d, want 1 (cached)", requests.Load())
	}

	// After the TTL the list is downloaded again.
	later := time.Now().Add(trendingMemoryTTL + time.Minute)
	service.now = func() time.Time { return later }
	if _, err := service.Get(context.Background(), TrendingFormulae, TrendingInstallsOnRequest, "30d"); err != nil {
		t.Fatalf("Get after TTL: %v", err)
	}
	if requests.Load() != 2 {
		t.Errorf("requests = %d, want 2 after the TTL", requests.Load())
	}
}

func TestTrendingServiceCasks(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/analytics/cask-install/90d.json" {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write([]byte(`{"start_date":"a","end_date":"b","items":[
			{"number":1,"cask":"ublue-os/tap/visual-studio-code-linux","count":"10","percent":"1"},
			{"number":2,"cask":"iterm2","count":"5","percent":"0.5"}]}`))
	}))
	defer server.Close()

	runner := &fakeTrendingRunner{outputs: map[string]string{
		"casks": "iterm2\n",
		"info":  `{"formulae":[],"casks":[{"token":"iterm2","full_token":"iterm2","desc":"Terminal emulator","homepage":"https://iterm2.com/"}]}`,
	}}
	service := newTestTrendingService(t, server.URL, runner)

	result, err := service.Get(context.Background(), TrendingCasks, TrendingInstallsOnRequest, "90d")
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if len(result.Packages) != 1 {
		t.Fatalf("packages = %+v, want only iterm2", result.Packages)
	}
	got := result.Packages[0]
	if result.Metric != TrendingInstalls {
		t.Errorf("cask metric = %q, want %q", result.Metric, TrendingInstalls)
	}
	if got.Name != "iterm2" || !got.IsCask || got.Rank != 1 || got.Desc != "Terminal emulator" {
		t.Errorf("unexpected cask entry: %+v", got)
	}
	if runner.commands[len(runner.commands)-1] != "info --json=v2 --cask iterm2" {
		t.Errorf("brew info command = %q", runner.commands[len(runner.commands)-1])
	}
}

func TestTrendingServiceDetailsAreBestEffort(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(formulaAnalyticsJSON))
	}))
	defer server.Close()

	// Neither the name list nor brew info is available: core packages are
	// still listed, packages from taps are skipped.
	runner := &fakeTrendingRunner{failures: map[string]bool{"formulae": true, "info": true}}
	service := newTestTrendingService(t, server.URL, runner)

	result, err := service.Get(context.Background(), TrendingFormulae, TrendingInstallsOnRequest, "30d")
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	var names []string
	for _, pkg := range result.Packages {
		names = append(names, pkg.Name)
		if pkg.Desc != "" {
			t.Errorf("%s has a description without brew info", pkg.Name)
		}
	}
	if strings.Join(names, ",") != "gh,node,removed-formula,git" {
		t.Errorf("names = %v", names)
	}
}

func TestTrendingServiceOfflineFallback(t *testing.T) {
	var down atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if down.Load() {
			http.Error(w, "unavailable", http.StatusServiceUnavailable)
			return
		}
		_, _ = w.Write([]byte(formulaAnalyticsJSON))
	}))
	defer server.Close()

	runner := &fakeTrendingRunner{outputs: map[string]string{"formulae": "gh\nnode\ngit\n", "info": formulaInfoJSON}}
	service := newTestTrendingService(t, server.URL, runner)
	if _, err := service.Get(context.Background(), TrendingFormulae, TrendingInstallsOnRequest, "30d"); err != nil {
		t.Fatalf("Get: %v", err)
	}

	down.Store(true)
	later := time.Now().Add(trendingMemoryTTL + time.Minute)
	service.now = func() time.Time { return later }

	// Same process: the in-memory copy is returned as stale.
	result, err := service.Get(context.Background(), TrendingFormulae, TrendingInstallsOnRequest, "30d")
	if err != nil {
		t.Fatalf("offline Get: %v", err)
	}
	if !result.Stale || len(result.Packages) != 3 {
		t.Errorf("want stale cached list, got stale=%v packages=%d", result.Stale, len(result.Packages))
	}

	// New process: the copy saved on disk is used.
	fresh := newTrendingService(runner, service.getEnv, nil)
	fresh.cacheDir = service.cacheDir
	result, err = fresh.Get(context.Background(), TrendingFormulae, TrendingInstallsOnRequest, "30d")
	if err != nil {
		t.Fatalf("offline Get from disk: %v", err)
	}
	if !result.Stale || len(result.Packages) != 3 || result.Packages[0].Desc != "GitHub command-line tool" {
		t.Errorf("unexpected disk fallback: %+v", result)
	}

	// Nothing cached at all: the error is returned.
	empty := newTestTrendingService(t, server.URL, runner)
	if _, err := empty.Get(context.Background(), TrendingFormulae, TrendingInstallsOnRequest, "30d"); err == nil {
		t.Error("want an error without network and cache")
	}
}

func TestTrendingServiceRejectsUnknownArguments(t *testing.T) {
	service := newTestTrendingService(t, "http://127.0.0.1:0", &fakeTrendingRunner{})
	if _, err := service.Get(context.Background(), "bottles", TrendingInstalls, "30d"); err == nil {
		t.Error("want an error for an unknown kind")
	}
	if _, err := service.Get(context.Background(), TrendingFormulae, "build-error", "30d"); err == nil {
		t.Error("want an error for an unknown metric")
	}
	if _, err := service.Get(context.Background(), TrendingFormulae, TrendingInstalls, "7d"); err == nil {
		t.Error("want an error for an unknown period")
	}
}

func TestTrendingServiceMetrics(t *testing.T) {
	var paths []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		_, _ = w.Write([]byte(formulaAnalyticsJSON))
	}))
	defer server.Close()

	runner := &fakeTrendingRunner{outputs: map[string]string{"formulae": "gh\nnode\ngit\n", "info": formulaInfoJSON}}
	service := newTestTrendingService(t, server.URL, runner)

	for _, metric := range []TrendingMetric{TrendingInstallsOnRequest, TrendingInstalls} {
		result, err := service.Get(context.Background(), TrendingFormulae, metric, "365d")
		if err != nil {
			t.Fatalf("Get(%s): %v", metric, err)
		}
		if result.Metric != metric {
			t.Errorf("metric = %q, want %q", result.Metric, metric)
		}
	}
	want := []string{"/api/analytics/install-on-request/365d.json", "/api/analytics/install/365d.json"}
	if strings.Join(paths, ",") != strings.Join(want, ",") {
		t.Errorf("requested %v, want %v (each metric cached separately)", paths, want)
	}
}
