package brew

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"
)

// OutdatedService provides outdated package checking functionality
type OutdatedService struct {
	executor              commandRunner
	validateFunc          func() error
	logFunc               func(string)
	extractJSON           func(string) (string, string, error)
	parseWarnings         func(string) map[string]string
	getSizes              func([]string, bool) map[string]string
	getOutdatedFlag       func() string
	getCustomOutdatedArgs func() string
	getBackendMsg         func(string, map[string]string) string
}

// NewOutdatedService creates a new outdated service
func NewOutdatedService(
	executor commandRunner,
	validateFunc func() error,
	logFunc func(string),
	extractJSON func(string) (string, string, error),
	parseWarnings func(string) map[string]string,
	getSizes func([]string, bool) map[string]string,
	getOutdatedFlag func() string,
	getCustomOutdatedArgs func() string,
	getBackendMsg func(string, map[string]string) string,
) *OutdatedService {
	return &OutdatedService{
		executor:              executor,
		validateFunc:          validateFunc,
		logFunc:               logFunc,
		extractJSON:           extractJSON,
		parseWarnings:         parseWarnings,
		getSizes:              getSizes,
		getOutdatedFlag:       getOutdatedFlag,
		getCustomOutdatedArgs: getCustomOutdatedArgs,
		getBackendMsg:         getBackendMsg,
	}
}

// GetBrewUpdatablePackages checks which packages have updates available using brew outdated
func (s *OutdatedService) GetBrewUpdatablePackages() [][]string {
	// Validate brew installation first
	if err := s.validateFunc(); err != nil {
		return [][]string{{"Error", fmt.Sprintf("Homebrew validation failed: %v", err)}}
	}

	// Use brew outdated with JSON output for accurate detection
	// Use the configured outdated flag setting
	outdatedFlag := s.getOutdatedFlag()
	args := s.outdatedArgs(outdatedFlag)

	output, err := s.executor.RunWithTimeout(outdatedTimeout, args...)
	if err != nil && !hasJSONReport(output) {
		return [][]string{{"Error", fmt.Sprintf("Failed to check for updates: %v", err)}}
	}
	if err != nil && s.logFunc != nil {
		// brew outdated exits non-zero when it cannot load some packages, but
		// still reports the rest; showing those beats an empty list (#597).
		s.logFunc(fmt.Sprintf("brew outdated exited with an error but returned a report: %v", err))
	}

	outputStr := strings.TrimSpace(string(output))
	// If output is empty or "[]", no packages are outdated
	if outputStr == "" || outputStr == "[]" {
		return [][]string{}
	}

	// Extract JSON portion from output (in case there are warnings before the JSON)
	jsonOutput, warnings, err := s.extractJSON(outputStr)
	if err != nil {
		return [][]string{{"Error", fmt.Sprintf("Failed to extract JSON from brew outdated output: %v", err)}}
	}

	// Parse warnings to map them to specific packages
	warningMap := s.parseWarnings(warnings)

	// Log warnings if any were detected
	if warnings != "" && s.logFunc != nil {
		s.logFunc(fmt.Sprintf("Homebrew warnings detected:\n%s", warnings))
	}

	// Parse JSON response from brew outdated
	var brewOutdated struct {
		Formulae []struct {
			Name              string   `json:"name"`
			InstalledVersions []string `json:"installed_versions"`
			CurrentVersion    string   `json:"current_version"`
			Pinned            bool     `json:"pinned"`
			PinnedVersion     string   `json:"pinned_version"`
		} `json:"formulae"`
		Casks []struct {
			Name              string   `json:"name"`
			InstalledVersions []string `json:"installed_versions"`
			CurrentVersion    string   `json:"current_version"`
			Pinned            bool     `json:"pinned"`
			PinnedVersion     string   `json:"pinned_version"`
		} `json:"casks"`
	}

	if err := json.Unmarshal([]byte(jsonOutput), &brewOutdated); err != nil {
		return [][]string{{"Error", fmt.Sprintf("Failed to parse outdated packages: %v", err)}}
	}

	var updatablePackages [][]string
	var formulaeNames []string
	var caskNames []string
	installedCasks := make(map[string]installedCask)
	if len(brewOutdated.Casks) > 0 {
		// Installed cask details only add the full name and the auto-update
		// hint, so failing to load them must not hide every update (#597).
		casks, err := loadInstalledCasks(s.executor)
		if err != nil && s.logFunc != nil {
			s.logFunc(fmt.Sprintf("Could not load installed cask details for outdated casks: %v", err))
		}
		for _, cask := range casks {
			installedCasks[cask.Token] = cask
		}
	}

	// Process formulae (packages)
	for _, formula := range brewOutdated.Formulae {
		// Skip pinned packages as they won't be updated
		if formula.Pinned {
			continue
		}

		installedVersion := "unknown"
		if len(formula.InstalledVersions) > 0 {
			installedVersion = formula.InstalledVersions[0]
		}

		formulaeNames = append(formulaeNames, formula.Name)

		// Get warning for this package if any
		warning := ""
		if w, found := warningMap[formula.Name]; found {
			warning = w
		}

		updatablePackages = append(updatablePackages, []string{
			formula.Name,
			installedVersion,
			formula.CurrentVersion,
			"",        // size placeholder, will be filled below
			warning,   // warning message
			"formula", // package type
		})
	}

	// Process casks (applications)
	for _, cask := range brewOutdated.Casks {
		// Skip pinned casks as they won't be updated, mirroring the formula behavior above.
		if cask.Pinned {
			continue
		}
		caskNames = append(caskNames, caskToken(cask.Name))
	}

	for _, cask := range brewOutdated.Casks {
		if cask.Pinned {
			continue
		}
		installed, ok := installedCasks[caskToken(cask.Name)]
		if !ok {
			installed = installedCask{Token: caskToken(cask.Name), FullToken: cask.Name}
		}

		installedVersion := "unknown"
		if len(cask.InstalledVersions) > 0 {
			installedVersion = cask.InstalledVersions[0]
		}

		// Get warning for this cask if any
		warning := ""
		if w, found := warningMap[cask.Name]; found {
			warning = w
		}
		if installed.AutoUpdates {
			autoUpdateWarning := s.getBackendMsg("backend.outdated.autoUpdateCask", nil)
			if warning != "" {
				warning = warning + "\n\n" + autoUpdateWarning
			} else {
				warning = autoUpdateWarning
			}
		}

		updatablePackages = append(updatablePackages, []string{
			caskToken(cask.Name),
			installedVersion,
			cask.CurrentVersion,
			"",                  // size placeholder, will be filled below
			warning,             // warning message
			"cask",              // package type
			installed.FullToken, // full name
		})
	}

	// Get size information for all packages
	formulaeSizes := s.getSizes(formulaeNames, false)
	caskSizes := s.getSizes(caskNames, true)

	// Fill in size information
	for i := range updatablePackages {
		name := updatablePackages[i][0]
		if size, found := formulaeSizes[name]; found {
			updatablePackages[i][3] = size
		} else if size, found := caskSizes[name]; found {
			updatablePackages[i][3] = size
		} else {
			updatablePackages[i][3] = "Unknown"
		}
	}

	return updatablePackages
}

func (s *OutdatedService) outdatedArgs(mode string) []string {
	args := []string{"outdated", "--json=v2"}
	args = append(args, greedyFlags(mode)...)
	return append(args, strings.Fields(s.getCustomOutdatedArgs())...)
}

// GetOutdatedCounts counts unpinned packages for each detection mode. A failed
// mode is reported as -1 so the UI never presents a failed check as zero updates.
func (s *OutdatedService) GetOutdatedCounts() map[string]int {
	modes := []string{OutdatedFlagNone, OutdatedFlagGreedy, OutdatedFlagGreedyAutoUpdate}
	counts := make(map[string]int, len(modes))
	if err := s.validateFunc(); err != nil {
		for _, mode := range modes {
			counts[mode] = -1
		}
		return counts
	}

	var mutex sync.Mutex
	var group sync.WaitGroup
	for _, mode := range modes {
		group.Add(1)
		go func() {
			defer group.Done()
			count := s.outdatedCount(mode)
			mutex.Lock()
			counts[mode] = count
			mutex.Unlock()
		}()
	}
	group.Wait()
	return counts
}

// outdatedTimeout bounds `brew outdated`, which refreshes API metadata first
// and can take well over the default 30s on large or greedy installs.
const outdatedTimeout = 2 * time.Minute

// hasJSONReport reports whether a failed command still printed a JSON report.
func hasJSONReport(output []byte) bool {
	trimmed := bytes.TrimSpace(output)
	return bytes.Contains(trimmed, []byte("{")) || bytes.Equal(trimmed, []byte("[]"))
}

func (s *OutdatedService) outdatedCount(mode string) int {
	output, err := s.executor.RunWithTimeout(outdatedTimeout, s.outdatedArgs(mode)...)
	if err != nil && !hasJSONReport(output) {
		return -1
	}
	trimmed := strings.TrimSpace(string(output))
	if trimmed == "" || trimmed == "[]" {
		return 0
	}
	jsonOutput, _, err := s.extractJSON(trimmed)
	if err != nil {
		return -1
	}
	var result struct {
		Formulae []struct {
			Pinned bool `json:"pinned"`
		} `json:"formulae"`
		Casks []struct {
			Pinned bool `json:"pinned"`
		} `json:"casks"`
	}
	if err := json.Unmarshal([]byte(jsonOutput), &result); err != nil {
		return -1
	}
	if result.Formulae == nil || result.Casks == nil {
		return -1
	}
	count := 0
	for _, formula := range result.Formulae {
		if !formula.Pinned {
			count++
		}
	}
	for _, cask := range result.Casks {
		if !cask.Pinned {
			count++
		}
	}
	return count
}

// IsPackageCask reports whether packageName is an installed cask. It asks
// brew list with --cask instead of brew info, because brew info resolves a
// token shared with a formula or a renamed formula (e.g. onedrive ->
// onedrive-cli) to the formula. Uncached, since it runs right after installs
// and upgrades that change the answer.
func (s *OutdatedService) IsPackageCask(packageName string) bool {
	if strings.TrimSpace(packageName) == "" {
		return false
	}
	_, err := s.executor.RunNoCacheStdoutOnly("list", "--cask", "--versions", packageName)
	return err == nil
}

// IsAppAlreadyExistsError checks if the error is the "app already exists" error
func (s *OutdatedService) IsAppAlreadyExistsError(stderrOutput string) bool {
	return strings.Contains(stderrOutput, "It seems there is already an app at") ||
		strings.Contains(stderrOutput, "already an App at")
}

// ExtractFailedPackagesFromError extracts package names from "app already exists" errors
func (s *OutdatedService) ExtractFailedPackagesFromError(stderrOutput string) []string {
	var failedPackages []string
	lines := strings.Split(stderrOutput, "\n")
	for _, line := range lines {
		// Error format: "Error: package-name: It seems there is already an app at..."
		if strings.Contains(line, "It seems there is already an app at") ||
			strings.Contains(line, "already an App at") {
			// Try to extract package name
			// Format is typically: "Error: package-name: It seems..."
			parts := strings.Split(line, ":")
			if len(parts) >= 3 {
				// Format: "Error" : "package-name" : "It seems..."
				pkgName := strings.TrimSpace(parts[1])
				if pkgName != "" {
					failedPackages = append(failedPackages, pkgName)
				}
			} else if len(parts) >= 2 {
				// Fallback: "package-name: It seems..."
				pkgName := strings.TrimSpace(parts[0])
				if pkgName != "" && !strings.Contains(pkgName, "Error") {
					failedPackages = append(failedPackages, pkgName)
				}
			}
		}
	}
	return failedPackages
}
