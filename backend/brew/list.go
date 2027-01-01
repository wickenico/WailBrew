package brew

import (
	"encoding/json"
	"errors"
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

// parseNameList returns the package, cask or tap names in the output of a
// command that prints one name per line.
func parseNameList(output []byte) []string {
	names := []string{}
	for _, line := range strings.Split(string(output), "\n") {
		line = strings.TrimSpace(line)
		if isPackageNameLine(line) {
			names = append(names, line)
		}
	}
	return names
}

// fetchCatalogNames runs `brew formulae` or `brew casks`. An empty catalog is
// an error: Homebrew prints nothing while it is still downloading it.
func (s *ListService) fetchCatalogNames(command string) ([]string, error) {
	output, err := s.executor.RunStdoutOnly(command)
	if err != nil {
		s.reportFailure(err)
		return nil, s.withHint(err, "backend.errors.freshInstall")
	}
	if names := parseNameList(output); len(names) > 0 {
		return names, nil
	}

	// Retry once without cache in case a transient empty response was cached.
	output, err = s.executor.RunNoCacheStdoutOnly(command)
	if err == nil {
		if names := parseNameList(output); len(names) > 0 {
			return names, nil
		}
	}
	return nil, errors.New(s.getBackendMsg("backend.errors.emptyCatalog", nil))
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

// validationError explains that brew itself cannot be used. The lists report
// other failures as the bare cause: the UI names the list that failed.
func validationError(getBackendMsg func(string, map[string]string) string, err error) error {
	return errors.New(getBackendMsg("backend.errors.validation", map[string]string{"error": err.Error()}))
}

// withHint adds a translated explanation or remedy to the cause of a failure.
func (s *ListService) withHint(err error, key string) error {
	return fmt.Errorf("%w\n\n%s", err, s.getBackendMsg(key, nil))
}

// ListService provides package listing functionality
type ListService struct {
	executor      commandRunner
	validateFunc  func() error
	logFunc       func(string)
	onFailure     func(string)
	getBackendMsg func(string, map[string]string) string
}

// NewListService creates a new list service. onFailure receives the diagnostic
// text of a failed read command so the caller can classify it — for example to
// offer the trust action when a tap is untrusted.
func NewListService(executor commandRunner, validateFunc func() error, logFunc func(string), onFailure func(string), getBackendMsg func(string, map[string]string) string) *ListService {
	return &ListService{
		executor:      executor,
		validateFunc:  validateFunc,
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

// GetAllBrewPackages lists the names of all available formulae
func (s *ListService) GetAllBrewPackages() ([]string, error) {
	return s.fetchCatalogNames("formulae")
}

// GetBrewPackages retrieves the list of installed Homebrew packages
func (s *ListService) GetBrewPackages() ([]InstalledPackage, error) {
	// Validate brew installation first
	if err := s.validateFunc(); err != nil {
		return nil, validationError(s.getBackendMsg, err)
	}

	output, err := s.executor.RunStdoutOnly("list", "--formula", "--versions")
	if err != nil {
		s.reportFailure(err)
		return nil, err
	}

	packages := []InstalledPackage{}
	for _, line := range strings.Split(string(output), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || isBrewDiagnosticLine(line) {
			continue
		}

		parts := strings.Fields(line)
		pkg := InstalledPackage{Name: parts[0], InstalledVersion: "Unknown", InstallReason: "unknown"}
		if len(parts) >= 2 {
			pkg.InstalledVersion = parts[1]
		}
		packages = append(packages, pkg)
	}
	if len(packages) == 0 {
		return packages, nil
	}

	// Resolve install origin (on request vs as dependency) and pin state from
	// Homebrew JSON metadata.
	infoOutput, infoErr := loadInstalledInfo(s.executor, "--formula")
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
			details := make(map[string]int, len(info.Formulae))
			for i, f := range info.Formulae {
				details[f.Name] = i
			}
			for i := range packages {
				index, ok := details[packages[i].Name]
				if !ok {
					continue
				}
				f := info.Formulae[index]
				packages[i].IsPinned = f.Pinned
				packages[i].Desc = f.Desc
				if len(f.Installed) > 0 {
					switch {
					case f.Installed[0].InstalledOnRequest:
						packages[i].InstallReason = "on_request"
					case f.Installed[0].InstalledAsDependency:
						packages[i].InstallReason = "dependency"
					}
				}
			}
		}
	}

	return packages, nil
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

// GetBrewCasks retrieves the list of installed casks
func (s *ListService) GetBrewCasks() ([]InstalledPackage, error) {
	if err := s.validateFunc(); err != nil {
		return nil, validationError(s.getBackendMsg, err)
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
			return nil, s.withHint(err, "backend.errors.brokenHomebrew")
		}
		return nil, err
	}
	casks := make([]InstalledPackage, 0, len(installed))
	for _, cask := range installed {
		version := extractCaskInstalledVersion(cask.Installed)
		if version == "" {
			version = "Unknown"
		}
		casks = append(casks, InstalledPackage{
			Name:             cask.Token,
			FullName:         cask.FullToken,
			InstalledVersion: version,
			IsPinned:         cask.Pinned,
			Desc:             cask.Desc,
			AppBundle:        cask.appBundle(),
		})
	}
	return casks, nil
}

// GetAllBrewCasks lists the full names of all available casks
func (s *ListService) GetAllBrewCasks() ([]string, error) {
	return s.fetchCatalogNames("casks")
}

// GetBrewLeaves retrieves the list of leaf packages
func (s *ListService) GetBrewLeaves() ([]string, error) {
	output, err := s.executor.RunWithTimeoutStdoutOnly(90*time.Second, "leaves")
	if err != nil {
		return nil, err
	}
	return parseNameList(output), nil
}

// GetBrewTaps retrieves the list of tapped repositories
func (s *ListService) GetBrewTaps() ([]Tap, error) {
	output, err := s.executor.RunStdoutOnly("tap")
	if err != nil {
		s.reportFailure(err)
		return nil, err
	}

	names := parseNameList(output)
	taps := make([]Tap, 0, len(names))
	if len(names) == 0 {
		return taps, nil
	}
	trustMap := s.getTapTrustMap()
	for _, name := range names {
		tap := Tap{Name: name}
		if trusted, ok := trustMap[name]; ok {
			tap.Trusted = &trusted
		}
		taps = append(taps, tap)
	}
	return taps, nil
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
