package brew

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Trending packages come from Homebrew's public analytics
// (formulae.brew.sh/api/analytics/...). The files list every package with its
// install count; WailBrew keeps the top entries that the local Homebrew knows,
// so every row can be installed and has a description.
const (
	trendingLimit       = 50
	trendingMemoryTTL   = time.Hour
	trendingInfoTimeout = 60 * time.Second
)

// TrendingKind selects formulae or casks.
type TrendingKind string

const (
	TrendingFormulae TrendingKind = "formulae"
	TrendingCasks    TrendingKind = "casks"
)

// TrendingMetric selects how formulae are counted. Casks have a single
// report, so the metric is ignored for them.
type TrendingMetric string

const (
	// TrendingInstallsOnRequest counts formulae users asked for explicitly.
	TrendingInstallsOnRequest TrendingMetric = "install-on-request"
	// TrendingInstalls counts every install, including dependencies.
	TrendingInstalls TrendingMetric = "install"
)

// trendingPeriods are the windows Homebrew publishes analytics for.
var trendingPeriods = map[string]bool{"30d": true, "90d": true, "365d": true}

// TrendingPackage is one ranked entry of the trending list.
type TrendingPackage struct {
	Rank     int     `json:"rank"`
	Name     string  `json:"name"`
	Desc     string  `json:"desc"`
	Homepage string  `json:"homepage"`
	Count    int64   `json:"count"`
	Percent  float64 `json:"percent"`
	IsCask   bool    `json:"isCask"`
}

// TrendingResult is the trending list for one kind and period.
type TrendingResult struct {
	Kind      TrendingKind      `json:"kind"`
	Metric    TrendingMetric    `json:"metric"`
	Period    string            `json:"period"`
	StartDate string            `json:"startDate"`
	EndDate   string            `json:"endDate"`
	Packages  []TrendingPackage `json:"packages"`
	// Stale is true when the network was unavailable and a cached copy is shown.
	Stale     bool      `json:"stale"`
	FetchedAt time.Time `json:"fetchedAt"`
}

// analyticsResponse is the subset of an analytics file WailBrew reads. Items
// carry either "formula" or "cask", and counts are formatted ("328,217").
type analyticsResponse struct {
	StartDate string `json:"start_date"`
	EndDate   string `json:"end_date"`
	Items     []struct {
		Number  int    `json:"number"`
		Formula string `json:"formula"`
		Cask    string `json:"cask"`
		Count   string `json:"count"`
		Percent string `json:"percent"`
	} `json:"items"`
}

// trendingRunner is the subset of *Executor the trending service needs.
type trendingRunner interface {
	RunStdoutOnly(args ...string) ([]byte, error)
	RunWithTimeoutStdoutOnly(timeout time.Duration, args ...string) ([]byte, error)
}

type trendingService struct {
	executor trendingRunner
	getEnv   func() []string
	cacheDir func() (string, error)
	client   func(env []string) *http.Client
	logFunc  func(string)
	now      func() time.Time

	mu     sync.Mutex
	memory map[string]*TrendingResult
}

func newTrendingService(executor trendingRunner, getEnv func() []string, logFunc func(string)) *trendingService {
	return &trendingService{
		executor: executor,
		getEnv:   getEnv,
		cacheDir: defaultCatalogCacheDir,
		client:   proxyAwareClient,
		logFunc:  logFunc,
		now:      time.Now,
		memory:   map[string]*TrendingResult{},
	}
}

func (s *trendingService) log(message string) {
	if s.logFunc != nil {
		s.logFunc(message)
	}
}

func analyticsPath(kind TrendingKind, metric TrendingMetric, period string) string {
	if kind == TrendingCasks {
		return "/analytics/cask-install/" + period + ".json"
	}
	return "/analytics/" + string(metric) + "/" + period + ".json"
}

// Get returns the trending list, cached in memory for an hour. When the
// download fails, the last list saved to disk is returned with Stale set.
func (s *trendingService) Get(ctx context.Context, kind TrendingKind, metric TrendingMetric, period string) (*TrendingResult, error) {
	if kind != TrendingFormulae && kind != TrendingCasks {
		return nil, fmt.Errorf("unknown trending kind %q", kind)
	}
	if kind == TrendingCasks {
		metric = TrendingInstalls
	} else if metric != TrendingInstalls && metric != TrendingInstallsOnRequest {
		return nil, fmt.Errorf("unknown trending metric %q", metric)
	}
	if !trendingPeriods[period] {
		return nil, fmt.Errorf("unknown trending period %q", period)
	}
	key := string(kind) + "-" + string(metric) + "-" + period

	s.mu.Lock()
	defer s.mu.Unlock()

	if cached := s.memory[key]; cached != nil && !cached.Stale &&
		s.now().Sub(cached.FetchedAt) < trendingMemoryTTL {
		return cached, nil
	}

	result, err := s.fetch(ctx, kind, metric, period)
	if err == nil {
		s.memory[key] = result
		s.saveToDisk(key, result)
		return result, nil
	}

	s.log(fmt.Sprintf("Trending packages: %v", err))
	if cached := s.memory[key]; cached != nil {
		stale := *cached
		stale.Stale = true
		return &stale, nil
	}
	if cached := s.loadFromDisk(key); cached != nil {
		cached.Stale = true
		s.memory[key] = cached
		return cached, nil
	}
	return nil, err
}

func (s *trendingService) fetch(ctx context.Context, kind TrendingKind, metric TrendingMetric, period string) (*TrendingResult, error) {
	env := s.getEnv()
	domain := strings.TrimRight(envValue(env, "HOMEBREW_API_DOMAIN"), "/")
	if domain == "" {
		domain = defaultHomebrewAPIDomain
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, domain+analyticsPath(kind, metric, period), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "WailBrew")

	resp, err := s.client(env).Do(req)
	if err != nil {
		return nil, fmt.Errorf("downloading analytics: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("analytics request failed: HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("downloading analytics: %w", err)
	}
	var parsed analyticsResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("parsing analytics: %w", err)
	}

	known := s.knownNames(kind)
	packages := topTrending(parsed, kind, known, trendingLimit)
	s.addDetails(kind, packages)

	return &TrendingResult{
		Kind:      kind,
		Metric:    metric,
		Period:    period,
		StartDate: parsed.StartDate,
		EndDate:   parsed.EndDate,
		Packages:  packages,
		FetchedAt: s.now(),
	}, nil
}

// knownNames lists the packages the local Homebrew can install. nil means the
// list is unavailable and no filtering happens.
func (s *trendingService) knownNames(kind TrendingKind) map[string]bool {
	command := "formulae"
	if kind == TrendingCasks {
		command = "casks"
	}
	output, err := s.executor.RunStdoutOnly(command)
	if err != nil {
		s.log(fmt.Sprintf("Trending packages: brew %s failed: %v", command, err))
		return nil
	}
	entries := parseNameListOutput(output)
	if len(entries) == 0 {
		return nil
	}
	names := make(map[string]bool, len(entries))
	for _, entry := range entries {
		names[entry[0]] = true
	}
	return names
}

// topTrending keeps the first limit entries that Homebrew knows. Packages
// from taps that aren't tapped, or removed from Homebrew, are skipped because
// they can't be installed or described without extra steps. Ranks are
// renumbered so the list has no gaps.
func topTrending(parsed analyticsResponse, kind TrendingKind, known map[string]bool, limit int) []TrendingPackage {
	packages := make([]TrendingPackage, 0, limit)
	for _, item := range parsed.Items {
		name := item.Formula
		if kind == TrendingCasks {
			name = item.Cask
		}
		if name == "" {
			continue
		}
		if known != nil && !known[name] {
			continue
		}
		if known == nil && strings.Contains(name, "/") {
			continue
		}
		count, _ := strconv.ParseInt(strings.ReplaceAll(item.Count, ",", ""), 10, 64)
		percent, _ := strconv.ParseFloat(item.Percent, 64)
		packages = append(packages, TrendingPackage{
			Rank:    len(packages) + 1,
			Name:    name,
			Count:   count,
			Percent: percent,
			IsCask:  kind == TrendingCasks,
		})
		if len(packages) == limit {
			break
		}
	}
	return packages
}

// addDetails fills in descriptions and homepages with a single brew info call.
// It is best effort: without details the list still shows names and counts.
func (s *trendingService) addDetails(kind TrendingKind, packages []TrendingPackage) {
	if len(packages) == 0 {
		return
	}
	args := []string{"info", "--json=v2", "--formula"}
	if kind == TrendingCasks {
		args[2] = "--cask"
	}
	for _, pkg := range packages {
		args = append(args, pkg.Name)
	}
	output, err := s.executor.RunWithTimeoutStdoutOnly(trendingInfoTimeout, args...)
	if err != nil {
		s.log(fmt.Sprintf("Trending packages: brew info failed: %v", err))
		return
	}
	details, err := parseTrendingDetails(output)
	if err != nil {
		s.log(fmt.Sprintf("Trending packages: %v", err))
		return
	}
	for i := range packages {
		if d, ok := details[packages[i].Name]; ok {
			packages[i].Desc = d.desc
			packages[i].Homepage = d.homepage
		}
	}
}

type trendingDetail struct {
	desc, homepage string
}

// parseTrendingDetails maps names (and full names) to details from
// `brew info --json=v2` output.
func parseTrendingDetails(output []byte) (map[string]trendingDetail, error) {
	start := strings.IndexByte(string(output), '{')
	if start < 0 {
		return nil, errors.New("brew info returned no JSON")
	}
	var info struct {
		Formulae []struct {
			Name     string  `json:"name"`
			FullName string  `json:"full_name"`
			Desc     *string `json:"desc"`
			Homepage string  `json:"homepage"`
		} `json:"formulae"`
		Casks []struct {
			Token     string  `json:"token"`
			FullToken string  `json:"full_token"`
			Desc      *string `json:"desc"`
			Homepage  string  `json:"homepage"`
		} `json:"casks"`
	}
	if err := json.Unmarshal(output[start:], &info); err != nil {
		return nil, fmt.Errorf("parsing brew info: %w", err)
	}
	details := map[string]trendingDetail{}
	deref := func(s *string) string {
		if s == nil {
			return ""
		}
		return *s
	}
	for _, f := range info.Formulae {
		d := trendingDetail{desc: deref(f.Desc), homepage: f.Homepage}
		details[f.Name] = d
		details[f.FullName] = d
	}
	for _, c := range info.Casks {
		d := trendingDetail{desc: deref(c.Desc), homepage: c.Homepage}
		details[c.Token] = d
		details[c.FullToken] = d
	}
	return details, nil
}

func (s *trendingService) cacheFile(key string) (string, error) {
	dir, err := s.cacheDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "trending-"+key+".json"), nil
}

// saveToDisk is best effort: failing to cache only loses the offline fallback.
func (s *trendingService) saveToDisk(key string, result *TrendingResult) {
	path, err := s.cacheFile(key)
	if err != nil || os.MkdirAll(filepath.Dir(path), 0o755) != nil {
		return
	}
	body, err := json.Marshal(result)
	if err != nil {
		return
	}
	tmp := path + ".tmp"
	if os.WriteFile(tmp, body, 0o644) != nil {
		return
	}
	if os.Rename(tmp, path) != nil {
		_ = os.Remove(tmp)
	}
}

func (s *trendingService) loadFromDisk(key string) *TrendingResult {
	path, err := s.cacheFile(key)
	if err != nil {
		return nil
	}
	body, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var result TrendingResult
	if json.Unmarshal(body, &result) != nil {
		return nil
	}
	return &result
}
