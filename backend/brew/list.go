package brew

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"
)

// isBrewDiagnosticLine reports whether a line is Homebrew diagnostic output
// (e.g. "Warning: Skipping <tap> ... because it is not trusted", "Error: ...",
// "==> ..."). Name-list commands use stdout-only capture, but some diagnostics
// can still appear on stdout and must not be treated as package/cask/tap names.
func isBrewDiagnosticLine(line string) bool {
	lower := strings.ToLower(strings.TrimSpace(line))
	return strings.HasPrefix(lower, "warning:") ||
		strings.HasPrefix(lower, "error:") ||
		strings.HasPrefix(lower, "==>")
}

// isPackageNameLine reports whether a trimmed line looks like a single
// package/cask/tap name. Such names never contain whitespace, so any line with
// spaces (e.g. Homebrew warnings) is rejected.
func isPackageNameLine(line string) bool {
	if line == "" {
		return false
	}
	if strings.ContainsAny(line, " \t") {
		return false
	}
	return !isBrewDiagnosticLine(line)
}

func parseNameListOutput(output []byte) [][]string {
	outputStr := strings.TrimSpace(string(output))
	if outputStr == "" {
		return nil
	}

	lines := strings.Split(outputStr, "\n")
	var results [][]string
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if isPackageNameLine(line) {
			results = append(results, []string{line, "", ""})
		}
	}
	return results
}

func (s *ListService) emptyCatalogError() [][]string {
	return [][]string{{"Error", s.getBackendMsg("backend.errors.emptyCatalog", nil)}}
}

func (s *ListService) fetchCatalogNames(command string) [][]string {
	output, err := s.executor.RunStdoutOnly(command)
	if err != nil {
		s.reportFailure(err)
		return [][]string{{"Error", err.Error() + "\n\n" + s.getBackendMsg("backend.errors.freshInstall", nil)}}
	}

	results := parseNameListOutput(output)
	if len(results) > 0 {
		return results
	}

	// Retry once without cache in case a transient empty response was cached.
	output, err = s.executor.RunNoCacheStdoutOnly(command)
	if err != nil {
		return s.emptyCatalogError()
	}

	results = parseNameListOutput(output)
	if len(results) == 0 {
		return s.emptyCatalogError()
	}
	return results
}

// commandRunner is the subset of *Executor used for listing packages. It exists so
// tests can supply canned brew output — including stderr — without requiring a
// real Homebrew installation.
type commandRunner interface {
	Run(args ...string) ([]byte, error)
	RunWithTimeout(timeout time.Duration, args ...string) ([]byte, error)
	RunStdoutOnly(args ...string) ([]byte, error)
	RunNoCacheStdoutOnly(args ...string) ([]byte, error)
	RunWithTimeoutStdoutOnly(timeout time.Duration, args ...string) ([]byte, error)
}

// validationMessage explains that brew itself cannot be used. The lists report
// other failures as the bare cause: the UI names the list that failed.
func validationMessage(getBackendMsg func(string, map[string]string) string, err error) string {
	return getBackendMsg("backend.errors.validation", map[string]string{"error": err.Error()})
}

// ListService provides package listing functionality
type ListService struct {
	executor      commandRunner
	validateFunc  func() error
	knownPackages func() map[string]bool
	lockKnown     func()
	unlockKnown   func()
	logFunc       func(string)
	onFailure     func(string)
	getBackendMsg func(string, map[string]string) string
}

// NewListService creates a new list service. onFailure receives the diagnostic
// text of a failed read command so the caller can classify it — for example to
// offer the trust action when a tap is untrusted.
func NewListService(executor commandRunner, validateFunc func() error, knownPackages func() map[string]bool, lockFunc func(), unlockFunc func(), logFunc func(string), onFailure func(string), getBackendMsg func(string, map[string]string) string) *ListService {
	return &ListService{
		executor:      executor,
		validateFunc:  validateFunc,
		knownPackages: knownPackages,
		lockKnown:     lockFunc,
		unlockKnown:   unlockFunc,
		logFunc:       logFunc,
		onFailure:     onFailure,
		getBackendMsg: getBackendMsg,
	}
}

// reportFailure hands a failed command's diagnostic to the caller for
// classification. Since Executor wraps brew's stderr into the returned error,
// err.Error() carries Homebrew's own explanation and recovery instructions.
func (s *ListService) reportFailure(err error) {
	if s.onFailure != nil && err != nil {
		s.onFailure(err.Error())
	}
}

// log reports a diagnostic to the session log when one is configured.
func (s *ListService) log(message string) {
	if s.logFunc != nil {
		s.logFunc(message)
	}
}

// GetAllBrewPackages retrieves all available brew packages
func (s *ListService) GetAllBrewPackages() [][]string {
	results := s.fetchCatalogNames("formulae")
	if len(results) == 1 && results[0][0] == "Error" {
		return results
	}

	// Initialize known packages on first call
	s.lockKnown()
	knownPkgs := s.knownPackages()
	if len(knownPkgs) == 0 {
		for _, entry := range results {
			knownPkgs["formula:"+entry[0]] = true
		}
		// Also add casks
		caskOutput, err := s.executor.RunStdoutOnly("casks")
		if err == nil {
			for _, entry := range parseNameListOutput(caskOutput) {
				knownPkgs["cask:"+entry[0]] = true
			}
		}
	}
	s.unlockKnown()

	return results
}

// GetBrewPackages retrieves the list of installed Homebrew packages
func (s *ListService) GetBrewPackages() [][]string {
	// Validate brew installation first
	if err := s.validateFunc(); err != nil {
		return [][]string{{"Error", validationMessage(s.getBackendMsg, err)}}
	}

	output, err := s.executor.RunStdoutOnly("list", "--formula", "--versions")
	if err != nil {
		s.reportFailure(err)
		return [][]string{{"Error", err.Error()}}
	}

	outputStr := strings.TrimSpace(string(output))
	if outputStr == "" {
		return [][]string{}
	}

	lines := strings.Split(outputStr, "\n")
	var packageNames []string
	packageVersions := make(map[string]string)
	installReasonByName := make(map[string]string)

	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" || isBrewDiagnosticLine(line) {
			continue
		}

		parts := strings.Fields(line)
		if len(parts) >= 2 {
			packageNames = append(packageNames, parts[0])
			packageVersions[parts[0]] = parts[1]
		} else if len(parts) == 1 {
			packageNames = append(packageNames, parts[0])
			packageVersions[parts[0]] = "Unknown"
		}
	}

	// Resolve install origin (on request vs as dependency) and pin state from
	// Homebrew JSON metadata.
	infoOutput, infoErr := loadInstalledInfo(s.executor, "--formula")
	pinnedByName := make(map[string]bool)
	descriptionByName := make(map[string]string)
	if infoErr == nil || isPartialResult(infoErr) {
		var info struct {
			Formulae []struct {
				Name      string `json:"name"`
				Desc      string `json:"desc"`
				Pinned    bool   `json:"pinned"`
				Installed []struct {
					InstalledOnRequest    bool `json:"installed_on_request"`
					InstalledAsDependency bool `json:"installed_as_dependency"`
				} `json:"installed"`
			} `json:"formulae"`
		}

		if err := json.Unmarshal(infoOutput, &info); err != nil {
			// Not fatal: the list still renders, but every package falls back to
			// an "unknown" origin. Log it so that degradation is traceable.
			s.log(fmt.Sprintf("Failed to parse install-reason metadata from brew info: %v", err))
		} else {
			for _, f := range info.Formulae {
				reason := "unknown"
				if len(f.Installed) > 0 {
					switch {
					case f.Installed[0].InstalledOnRequest:
						reason = "on_request"
					case f.Installed[0].InstalledAsDependency:
						reason = "dependency"
					}
				}
				installReasonByName[f.Name] = reason
				pinnedByName[f.Name] = f.Pinned
				descriptionByName[f.Name] = f.Desc
			}
		}
	}

	// Build result with name, version, and empty size (lazy loaded)
	var packages [][]string
	for _, name := range packageNames {
		version := packageVersions[name]
		reason := installReasonByName[name]
		if reason == "" {
			reason = "unknown"
		}
		pinned := "false"
		if pinnedByName[name] {
			pinned = "true"
		}
		packages = append(packages, []string{name, version, "", reason, pinned, descriptionByName[name]})
	}

	return packages
}

// extractCaskInstalledVersion reads the installed version from brew info JSON.
// The field may be a version string, an array of strings, or null.
func extractCaskInstalledVersion(installed json.RawMessage) string {
	if len(installed) == 0 || string(installed) == "null" {
		return ""
	}

	var version string
	if err := json.Unmarshal(installed, &version); err == nil && version != "" {
		return version
	}

	var versions []string
	if err := json.Unmarshal(installed, &versions); err == nil && len(versions) > 0 {
		return versions[0]
	}

	return ""
}

// GetBrewCasks returns rows of name, installed version, size, pinned, full name, description, and app bundle.
func (s *ListService) GetBrewCasks() [][]string {
	if err := s.validateFunc(); err != nil {
		return [][]string{{"Error", validationMessage(s.getBackendMsg, err)}}
	}
	installed, err := loadInstalledCasks(s.executor)
	if isPartialResult(err) {
		// Some casks could not be loaded: list the others, and still offer
		// the remedy (such as trusting a tap) for the missing ones.
		s.reportFailure(err)
		s.log(fmt.Sprintf("Listing installed casks partially failed: %v", err))
		err = nil
	}
	if err != nil {
		s.reportFailure(err)
		if IsBrokenRubyStateError(err.Error()) {
			return [][]string{{"Error", err.Error() + "\n\n" + s.getBackendMsg("backend.errors.brokenHomebrew", nil)}}
		}
		return [][]string{{"Error", err.Error()}}
	}
	casks := make([][]string, 0, len(installed))
	for _, cask := range installed {
		version := extractCaskInstalledVersion(cask.Installed)
		if version == "" {
			version = "Unknown"
		}
		pinned := "false"
		if cask.Pinned {
			pinned = "true"
		}
		casks = append(casks, []string{cask.Token, version, "", pinned, cask.FullToken, cask.Desc, cask.appBundle()})
	}
	return casks
}

// GetAllBrewCasks retrieves all available brew casks
func (s *ListService) GetAllBrewCasks() [][]string {
	return s.fetchCatalogNames("casks")
}

// GetBrewLeaves retrieves the list of leaf packages
func (s *ListService) GetBrewLeaves() []string {
	output, err := s.executor.RunWithTimeoutStdoutOnly(90*time.Second, "leaves")
	if err != nil {
		return []string{fmt.Sprintf("Error: %v", err)}
	}

	outputStr := strings.TrimSpace(string(output))
	if outputStr == "" {
		return []string{}
	}

	lines := strings.Split(outputStr, "\n")
	var results []string
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if isPackageNameLine(line) {
			results = append(results, line)
		}
	}

	return results
}

// GetBrewTaps retrieves the list of tapped repositories
func (s *ListService) GetBrewTaps() [][]string {
	output, err := s.executor.RunStdoutOnly("tap")
	if err != nil {
		s.reportFailure(err)
		return [][]string{{"Error", err.Error()}}
	}

	outputStr := strings.TrimSpace(string(output))
	if outputStr == "" {
		return [][]string{}
	}

	trustMap := s.getTapTrustMap()

	lines := strings.Split(outputStr, "\n")
	var taps [][]string
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if isPackageNameLine(line) {
			trusted := ""
			if v, ok := trustMap[line]; ok {
				if v {
					trusted = "true"
				} else {
					trusted = "false"
				}
			}
			taps = append(taps, []string{line, "Active", trusted})
		}
	}

	return taps
}

// installedTap is the subset of `brew tap-info --installed --json=v1` WailBrew
// reads: trust state and the casks each tap provides.
type installedTap struct {
	Name       string   `json:"name"`
	Official   bool     `json:"official"`
	Installed  *bool    `json:"installed"`
	Trusted    *bool    `json:"trusted"`
	CaskTokens []string `json:"cask_tokens"`
}

// readInstalledTaps lists the tapped repositories. It returns nil when the
// information is unavailable; callers treat that as "nothing known".
//
// Before Homebrew 7.0.19, `tap-info --installed` in API mode also listed the
// untapped homebrew/core and homebrew/cask as "installed": false and exited 1,
// although the JSON for the real taps was complete. The output is therefore
// parsed even when the command fails, and uninstalled entries are skipped.
func readInstalledTaps(executor commandRunner) []installedTap {
	output, _ := executor.Run("tap-info", "--installed", "--json=v1")
	if len(output) == 0 {
		return nil
	}
	jsonOutput, _, err := ExtractJSONFromOutput(string(output))
	if err != nil {
		return nil
	}
	var taps []installedTap
	if err := json.Unmarshal([]byte(jsonOutput), &taps); err != nil {
		return nil
	}
	installed := taps[:0]
	for _, tap := range taps {
		if tap.Name == "" || (tap.Installed != nil && !*tap.Installed) {
			continue
		}
		installed = append(installed, tap)
	}
	return installed
}

// getTapTrustMap returns a map of tap name -> trusted state using the Homebrew 6
// `brew tap-info` trusted field. Taps absent from the map have unknown trust
// (e.g. on older Homebrew versions that don't expose the field), in which case
// the UI omits any trust indicator.
func (s *ListService) getTapTrustMap() map[string]bool {
	trustMap := make(map[string]bool)
	for _, tap := range readInstalledTaps(s.executor) {
		if tap.Trusted != nil {
			trustMap[tap.Name] = *tap.Trusted
		}
	}
	return trustMap
}

// GetUntrustedTaps returns the third-party taps Homebrew does not trust, sorted
// by name. Homebrew silently skips their formulae and casks in `brew formulae`
// and `brew casks`, so the catalog views explain why those are missing.
func (s *ListService) GetUntrustedTaps() []string {
	untrusted := []string{}
	for _, tap := range readInstalledTaps(s.executor) {
		if !tap.Official && tap.Trusted != nil && !*tap.Trusted {
			untrusted = append(untrusted, tap.Name)
		}
	}
	sort.Strings(untrusted)
	return untrusted
}

// GetBrewTapInfo retrieves information about a tapped repository
func (s *ListService) GetBrewTapInfo(repositoryName string) (string, error) {
	output, err := s.executor.Run("tap-info", repositoryName)
	if err != nil {
		return "", err
	}
	return string(output), nil
}
