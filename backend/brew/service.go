package brew

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"regexp"
	"runtime"
	"strings"
	"time"

	"WailBrew/backend/system"
)

// Service provides a high-level interface for brew operations
type Service interface {
	// Startup - optimized data loading for app initialization
	GetStartupData() *StartupData
	GetStartupLocalData() *StartupData
	GetStartupDataWithUpdate() *StartupData

	// Package listing
	GetAllBrewPackages() [][]string
	GetAllBrewCasks() [][]string
	GetUntrustedTaps() []string
	GetBrewPackages() [][]string
	GetBrewCasks() [][]string
	GetBrewLeaves() []string
	GetBrewTaps() [][]string
	GetBrewTapInfo(repositoryName string) string

	// Package sizes
	GetBrewPackageSizes(packageNames []string) map[string]string
	GetBrewCaskSizes(caskNames []string) map[string]string

	// Database operations
	UpdateBrewDatabase() error
	UpdateBrewDatabaseWithOutput() (string, error)
	// GetBrewUpdateWarning explains the last `brew update` when it failed, else nil.
	GetBrewUpdateWarning() *UpdateWarning
	RetryFailedRefresh()
	ParseNewPackagesFromUpdateOutput(output string) *NewPackagesInfo
	CheckForNewPackages() (*NewPackagesInfo, error)

	// Outdated packages
	GetBrewUpdatablePackages() [][]string
	GetOutdatedCounts() map[string]int
	IsPackageCask(packageName string) bool
	IsAppAlreadyExistsError(stderrOutput string) bool
	ExtractFailedPackagesFromError(stderrOutput string) []string

	// Actions
	InstallBrewPackage(ctx context.Context, packageName string, isCask bool) string
	AdoptBrewCask(ctx context.Context, token string, replace bool) string
	RemoveBrewPackage(ctx context.Context, packageName string, zap, isCask, unpin bool) string
	UpdateBrewPackage(ctx context.Context, packageName string, isCask bool) string
	UpdateSelectedBrewPackages(ctx context.Context, formulae, casks []string) string
	UpdateAllBrewPackages(ctx context.Context, packageType string) string
	PinBrewPackage(packageName string) string
	UnpinBrewPackage(packageName string) string

	// Tap operations
	TapBrewRepository(ctx context.Context, repositoryName, repositoryURL string) string
	UntapBrewRepository(ctx context.Context, repositoryName string, force bool) string
	TrustBrewTap(ctx context.Context, tapName string) (string, error)
	UntrustBrewTap(ctx context.Context, tapName string) (string, error)

	// Services operations
	GetBrewServices() [][]string
	GetBrewServiceInfo(name string) string
	GetBrewServicePid(name string) int
	StartBrewService(ctx context.Context, name string) string
	StopBrewService(ctx context.Context, name string) string
	RestartBrewService(ctx context.Context, name string) string
	RunBrewService(ctx context.Context, name string) string

	// Package info
	GetBrewPackageInfoAsJson(packageName string) map[string]interface{}
	GetBrewPackageInfo(packageName string) string
	GetBrewPackageFiles(packageName string, isCask bool) string
	GetInstalledDependencies(packageName string) ([]string, error)
	GetInstalledDependents(packageName string) ([]string, error)

	// Adoptable apps
	GetAdoptableApps(ctx context.Context, appDir string) (*AdoptScanResult, error)

	// Trending packages from Homebrew's public analytics
	GetTrendingPackages(ctx context.Context, kind TrendingKind, metric TrendingMetric, period string) (*TrendingResult, error)

	// Other operations
	GetBrewVulnerabilities() (*VulnerabilityReport, error)
	RunBrewDoctor() string
	ExecuteBrewDoctorCommand(command string) string
	GetDeprecatedFormulae(doctorOutput string) []string
	GetBrewCleanupDryRun() (string, error)
	RunBrewCleanupDryRun() string
	RunBrewCleanup() string
	RunBrewAutoremoveDryRun() string
	RunBrewAutoremove() string
	GetHomebrewVersion() (string, error)
	CheckHomebrewUpdate() (map[string]interface{}, error)
	UpdateHomebrew(ctx context.Context) string
	GetHomebrewCaskVersion() (string, error)
	GetWailbrewCaskInfo() (WailbrewCaskInfo, error)
	ExportBrewfile(filePath string) error
	PreviewBrewfile(filePath string) (*BrewfilePreview, error)
	ImportBrewfile(ctx context.Context, filePath string, cleanup bool) string

	// Snapshot operations
	CreateSnapshot(label string) (SnapshotEntry, error)
	ListSnapshots() ([]SnapshotEntry, error)
	RestoreSnapshot(ctx context.Context, fileName string, cleanup bool) string
	DeleteSnapshot(fileName string) error
	RevealSnapshot(fileName string) error

	// Cache management
	ClearCache()

	// GetInstalledStateFingerprint returns a value that changes whenever the
	// installed packages change, including changes made outside WailBrew.
	GetInstalledStateFingerprint() string
}

// NewPackagesInfo contains information about newly discovered packages
type NewPackagesInfo struct {
	NewFormulae []string `json:"newFormulae"`
	NewCasks    []string `json:"newCasks"`
}

// serviceImpl implements the Service interface
type serviceImpl struct {
	executor        *Executor
	getBrewEnvFunc  func() []string
	logFunc         func(string)
	validateFunc    func() error
	brewPath        string
	getBackendMsg   func(string, map[string]string) string
	eventEmitter    EventEmitter
	getOutdatedFlag func() string
	extractJSON     func(string) (string, string, error)
	parseWarnings   func(string) map[string]string

	// Module services
	listService     *ListService
	sizeService     *SizeService
	databaseService *DatabaseService
	outdatedService *OutdatedService
	actionsService  *ActionsService
	tapService      *TapService
	servicesService *ServicesService
	startupService  *StartupService
	snapshotService *SnapshotService
	installedState  *InstalledStateService
	caskCatalog     *caskCatalog
	trending        *trendingService
}

// NewService creates a new brew service
func NewService(
	executor *Executor,
	brewPath string,
	getBrewEnvFunc func() []string,
	logFunc func(string),
	validateFunc func() error,
	getBackendMsg func(string, map[string]string) string,
	eventEmitter EventEmitter,
	getOutdatedFlag func() string,
	getCustomOutdatedArgs func() string,
	extractJSON func(string) (string, string, error),
	parseWarnings func(string) map[string]string,
	getNoQuarantine func() bool,
	getAutoRelaunch func() bool,
	getCaskAppDir func() string,
	getSnapshotsDir func() (string, error),
) Service {
	// Create database service first (needs executor)
	databaseService := NewDatabaseService(executor)

	// Probed lazily on the first read failure, so no cost on the happy path.
	capabilities := NewCapabilityDetector(executor)

	// Create list service
	listService := NewListService(
		executor,
		validateFunc,
		func() map[string]bool { return databaseService.knownPackages },
		func() { databaseService.knownPackagesMux.Lock() },
		func() { databaseService.knownPackagesMux.Unlock() },
		logFunc,
		func(stderr string) {
			// A read failed. If Homebrew blocked it on an untrusted tap and this
			// install can actually run `brew trust`, offer the same remediation
			// the install and tap flows already provide.
			tap, ok := TrustRemedy(capabilities.Capabilities(), stderr)
			if !ok {
				return
			}
			if payload, err := json.Marshal(map[string]string{"tap": tap}); err == nil {
				eventEmitter.Emit("packageListTrustRequired", string(payload))
			}
		},
	)

	// Create size service
	sizeService := NewSizeService(executor)

	// Create outdated service
	outdatedService := NewOutdatedService(
		executor,
		validateFunc,
		logFunc,
		extractJSON,
		parseWarnings,
		// Only sizes measured before: running du for every outdated package
		// would hold the list back for minutes on large installations.
		func(names []string, isCask bool) map[string]string {
			return sizeService.CachedPackageSizes(names, isCask)
		},
		getOutdatedFlag,
		getCustomOutdatedArgs,
		getBackendMsg,
	)

	// Create actions service
	actionsService := NewActionsService(
		brewPath,
		getBrewEnvFunc,
		getBackendMsg,
		eventEmitter,
		outdatedService.IsPackageCask,
		outdatedService.IsAppAlreadyExistsError,
		outdatedService.ExtractFailedPackagesFromError,
		validateFunc,
		getOutdatedFlag,
		getNoQuarantine,
		getAutoRelaunch,
		getCaskAppDir,
		logFunc,
	)

	// Create tap service
	tapService := NewTapService(brewPath, getBrewEnvFunc, getBackendMsg, eventEmitter, logFunc)
	tapService.onUntap = databaseService.invalidateFailure

	// Create services service
	servicesService := NewServicesService(executor, brewPath, getBrewEnvFunc, getBackendMsg, eventEmitter, logFunc)

	// Create startup service for optimized initial data loading
	startupService := NewStartupService(listService, outdatedService, databaseService)

	// Create snapshot service
	snapshotService := NewSnapshotService(brewPath, getBrewEnvFunc, getSnapshotsDir)

	return &serviceImpl{
		executor:        executor,
		getBrewEnvFunc:  getBrewEnvFunc,
		logFunc:         logFunc,
		validateFunc:    validateFunc,
		brewPath:        brewPath,
		getBackendMsg:   getBackendMsg,
		eventEmitter:    eventEmitter,
		getOutdatedFlag: getOutdatedFlag,
		extractJSON:     extractJSON,
		parseWarnings:   parseWarnings,
		listService:     listService,
		sizeService:     sizeService,
		databaseService: databaseService,
		outdatedService: outdatedService,
		actionsService:  actionsService,
		tapService:      tapService,
		servicesService: servicesService,
		startupService:  startupService,
		snapshotService: snapshotService,
		installedState:  NewInstalledStateService(executor),
		caskCatalog:     newCaskCatalog(getBrewEnvFunc, brewPath),
		trending:        newTrendingService(executor, getBrewEnvFunc, logFunc),
	}
}

// Startup methods
func (s *serviceImpl) GetStartupData() *StartupData {
	return s.startupService.GetStartupData()
}

func (s *serviceImpl) GetStartupLocalData() *StartupData {
	return s.startupService.GetStartupLocalData()
}

func (s *serviceImpl) GetStartupDataWithUpdate() *StartupData {
	return s.startupService.GetStartupDataWithUpdate()
}

// Cache management
func (s *serviceImpl) ClearCache() {
	s.executor.ClearCache()
	s.sizeService.ClearCache()
}

func (s *serviceImpl) GetInstalledStateFingerprint() string {
	return s.installedState.Fingerprint()
}

// Package listing methods
func (s *serviceImpl) GetAllBrewPackages() [][]string {
	return s.listService.GetAllBrewPackages()
}

func (s *serviceImpl) GetAllBrewCasks() [][]string {
	return s.listService.GetAllBrewCasks()
}

func (s *serviceImpl) GetUntrustedTaps() []string {
	return s.listService.GetUntrustedTaps()
}

func (s *serviceImpl) GetBrewPackages() [][]string {
	return s.listService.GetBrewPackages()
}

func (s *serviceImpl) GetBrewCasks() [][]string {
	return s.listService.GetBrewCasks()
}

func (s *serviceImpl) GetBrewLeaves() []string {
	return s.listService.GetBrewLeaves()
}

func (s *serviceImpl) GetBrewTaps() [][]string {
	return s.listService.GetBrewTaps()
}

func (s *serviceImpl) GetBrewTapInfo(repositoryName string) string {
	return s.listService.GetBrewTapInfo(repositoryName)
}

// Package size methods
func (s *serviceImpl) GetBrewPackageSizes(packageNames []string) map[string]string {
	return s.sizeService.GetPackageSizes(packageNames, false)
}

func (s *serviceImpl) GetBrewCaskSizes(caskNames []string) map[string]string {
	return s.sizeService.GetPackageSizes(caskNames, true)
}

// Database methods
func (s *serviceImpl) UpdateBrewDatabase() error {
	return s.databaseService.UpdateBrewDatabase()
}

func (s *serviceImpl) UpdateBrewDatabaseWithOutput() (string, error) {
	return s.databaseService.UpdateBrewDatabaseWithOutput()
}

func (s *serviceImpl) RetryFailedRefresh() { s.databaseService.invalidateFailure("") }

func (s *serviceImpl) GetBrewUpdateWarning() *UpdateWarning {
	return s.databaseService.UpdateWarning()
}

func (s *serviceImpl) ParseNewPackagesFromUpdateOutput(output string) *NewPackagesInfo {
	return s.databaseService.ParseNewPackagesFromUpdateOutput(output)
}

func (s *serviceImpl) CheckForNewPackages() (*NewPackagesInfo, error) {
	return s.databaseService.CheckForNewPackages()
}

// Outdated package methods
func (s *serviceImpl) GetBrewUpdatablePackages() [][]string {
	return s.outdatedService.GetBrewUpdatablePackages()
}

func (s *serviceImpl) GetOutdatedCounts() map[string]int {
	return s.outdatedService.GetOutdatedCounts()
}

func (s *serviceImpl) IsPackageCask(packageName string) bool {
	return s.outdatedService.IsPackageCask(packageName)
}

func (s *serviceImpl) IsAppAlreadyExistsError(stderrOutput string) bool {
	return s.outdatedService.IsAppAlreadyExistsError(stderrOutput)
}

func (s *serviceImpl) ExtractFailedPackagesFromError(stderrOutput string) []string {
	return s.outdatedService.ExtractFailedPackagesFromError(stderrOutput)
}

// Action methods
func (s *serviceImpl) InstallBrewPackage(ctx context.Context, packageName string, isCask bool) string {
	return s.actionsService.InstallBrewPackage(ctx, packageName, isCask)
}

func (s *serviceImpl) AdoptBrewCask(ctx context.Context, token string, replace bool) string {
	return s.actionsService.AdoptBrewCask(ctx, token, replace)
}

// GetAdoptableApps scans appDir for apps installed outside Homebrew and
// matches them against the cask catalog.
func (s *serviceImpl) GetAdoptableApps(ctx context.Context, appDir string) (*AdoptScanResult, error) {
	if appDir == "" {
		appDir = "/Applications"
	}
	if err := s.validateFunc(); err != nil {
		return nil, err
	}
	catalog, stale, err := s.caskCatalog.Load(ctx)
	if err != nil {
		return nil, err
	}
	if tapCasks := tapCatalogCasks(s.executor); len(tapCasks) > 0 {
		// Copy so the cached public catalog is never appended to.
		merged := make([]catalogCask, 0, len(catalog)+len(tapCasks))
		catalog = append(append(merged, catalog...), tapCasks...)
	}
	managed, err := managedAppNames(s.executor)
	if err != nil {
		return nil, err
	}
	apps, err := scanAppDir(appDir, readInfoPlist)
	if err != nil {
		return nil, err
	}
	result := buildAdoptResult(appDir, apps, catalog, managed)
	result.CatalogStale = stale
	return result, nil
}

// GetTrendingPackages returns the most installed packages of the period.
func (s *serviceImpl) GetTrendingPackages(ctx context.Context, kind TrendingKind, metric TrendingMetric, period string) (*TrendingResult, error) {
	if err := s.validateFunc(); err != nil {
		return nil, err
	}
	return s.trending.Get(ctx, kind, metric, period)
}

func (s *serviceImpl) RemoveBrewPackage(ctx context.Context, packageName string, zap, isCask, unpin bool) string {
	return s.actionsService.RemoveBrewPackage(ctx, packageName, zap, isCask, unpin)
}

func (s *serviceImpl) UpdateBrewPackage(ctx context.Context, packageName string, isCask bool) string {
	return s.actionsService.UpdateBrewPackage(ctx, packageName, isCask)
}

func (s *serviceImpl) UpdateSelectedBrewPackages(ctx context.Context, formulae, casks []string) string {
	return s.actionsService.UpdateSelectedBrewPackages(ctx, formulae, casks)
}

func (s *serviceImpl) UpdateAllBrewPackages(ctx context.Context, packageType string) string {
	return s.actionsService.UpdateAllBrewPackages(ctx, packageType)
}

// PinBrewPackage pins an installed formula or cask so brew upgrade skips it.
// Pinning is a fast metadata-only write (no download/build), so unlike the
// install/upgrade actions above it runs synchronously without progress events.
func (s *serviceImpl) PinBrewPackage(packageName string) string {
	_, err := s.executor.RunNoCache(BuildPinArgs(packageName)...)
	s.executor.ClearCache()
	if err != nil {
		return s.getBackendMsg("backend.pin.failed", map[string]string{"name": packageName, "error": err.Error()})
	}
	return s.getBackendMsg("backend.pin.success", map[string]string{"name": packageName})
}

// UnpinBrewPackage removes a pin, making the formula or cask eligible for
// brew upgrade again.
func (s *serviceImpl) UnpinBrewPackage(packageName string) string {
	_, err := s.executor.RunNoCache(BuildUnpinArgs(packageName)...)
	s.executor.ClearCache()
	if err != nil {
		return s.getBackendMsg("backend.unpin.failed", map[string]string{"name": packageName, "error": err.Error()})
	}
	return s.getBackendMsg("backend.unpin.success", map[string]string{"name": packageName})
}

// Tap methods
func (s *serviceImpl) TapBrewRepository(ctx context.Context, repositoryName, repositoryURL string) string {
	return s.tapService.TapBrewRepository(ctx, repositoryName, repositoryURL)
}

func (s *serviceImpl) UntapBrewRepository(ctx context.Context, repositoryName string, force bool) string {
	return s.tapService.UntapBrewRepository(ctx, repositoryName, force)
}

func (s *serviceImpl) TrustBrewTap(ctx context.Context, tapName string) (string, error) {
	return s.tapService.TrustBrewTap(ctx, tapName)
}

func (s *serviceImpl) UntrustBrewTap(ctx context.Context, tapName string) (string, error) {
	return s.tapService.UntrustBrewTap(ctx, tapName)
}

// Services methods
func (s *serviceImpl) GetBrewServices() [][]string {
	return s.servicesService.GetBrewServices()
}

func (s *serviceImpl) GetBrewServiceInfo(name string) string {
	return s.servicesService.GetBrewServiceInfo(name)
}

func (s *serviceImpl) GetBrewServicePid(name string) int {
	return s.servicesService.GetBrewServicePid(name)
}

func (s *serviceImpl) StartBrewService(ctx context.Context, name string) string {
	return s.servicesService.StartBrewService(ctx, name)
}

func (s *serviceImpl) StopBrewService(ctx context.Context, name string) string {
	return s.servicesService.StopBrewService(ctx, name)
}

func (s *serviceImpl) RestartBrewService(ctx context.Context, name string) string {
	return s.servicesService.RestartBrewService(ctx, name)
}

func (s *serviceImpl) RunBrewService(ctx context.Context, name string) string {
	return s.servicesService.RunBrewService(ctx, name)
}

// Package info methods - these can be extracted to a separate module later
func (s *serviceImpl) GetBrewPackageInfoAsJson(packageName string) map[string]interface{} {
	output, err := s.executor.Run("info", "--json=v2", packageName)
	if err != nil {
		return map[string]interface{}{
			"error": fmt.Sprintf("Failed to get package info: %v", err),
		}
	}

	outputStr := strings.TrimSpace(string(output))
	jsonOutput, warnings, err := s.extractJSON(outputStr)
	if err != nil {
		return map[string]interface{}{
			"error": fmt.Sprintf("Failed to extract JSON from package info: %v", err),
		}
	}

	if warnings != "" && s.logFunc != nil {
		s.logFunc(fmt.Sprintf("Homebrew warnings in package info for %s: %s", packageName, warnings))
	}

	var result struct {
		Formulae []map[string]interface{} `json:"formulae"`
		Casks    []map[string]interface{} `json:"casks"`
	}
	if err := json.Unmarshal([]byte(jsonOutput), &result); err != nil {
		return map[string]interface{}{
			"error": "Failed to parse package info",
		}
	}

	if len(result.Formulae) > 0 {
		return result.Formulae[0]
	}

	if len(result.Casks) > 0 {
		caskInfo := result.Casks[0]
		// Normalize cask data
		if conflictsObj, ok := caskInfo["conflicts_with"].(map[string]interface{}); ok {
			if caskConflicts, ok := conflictsObj["cask"].([]interface{}); ok {
				caskInfo["conflicts_with"] = caskConflicts
			} else {
				caskInfo["conflicts_with"] = []interface{}{}
			}
		}
		dependencies := []string{}
		if dependsOn, ok := caskInfo["depends_on"].(map[string]interface{}); ok {
			if formulaDeps, ok := dependsOn["formula"].([]interface{}); ok {
				for _, dep := range formulaDeps {
					if depStr, ok := dep.(string); ok {
						dependencies = append(dependencies, depStr)
					}
				}
			}
		}
		caskInfo["dependencies"] = dependencies
		return caskInfo
	}

	return map[string]interface{}{
		"error": "No package info found",
	}
}

func (s *serviceImpl) GetBrewPackageInfo(packageName string) string {
	output, err := s.executor.Run("info", packageName)
	if err != nil {
		return fmt.Sprintf("Error: Failed to get package info: %v", err)
	}
	return string(output)
}

// GetBrewPackageFiles returns the `brew ls` output for an installed package:
// the files in its keg (formula) or Caskroom entry (cask). Large directories
// stay summarised by Homebrew, which keeps the list readable.
func (s *serviceImpl) GetBrewPackageFiles(packageName string, isCask bool) string {
	kind := "--formula"
	if isCask {
		kind = "--cask"
	}
	output, err := s.executor.Run("ls", kind, packageName)
	if err != nil {
		return fmt.Sprintf("Error: Failed to list package files: %v\n%s", err, strings.TrimSpace(string(output)))
	}
	return string(output)
}

// A failure is returned as an error so the UI does not claim "none" (#597).
// Stdout only: warnings on stderr are not package names.
func (s *serviceImpl) GetInstalledDependencies(packageName string) ([]string, error) {
	output, err := s.executor.RunStdoutOnly("deps", packageName, "--installed")
	if err != nil {
		return nil, fmt.Errorf("brew deps %s failed: %w", packageName, err)
	}
	raw := strings.TrimSpace(string(output))
	if raw == "" {
		return []string{}, nil
	}
	lines := strings.Split(raw, "\n")
	deps := make([]string, 0, len(lines))
	for _, line := range lines {
		dep := strings.TrimSpace(line)
		if dep != "" {
			deps = append(deps, dep)
		}
	}
	return deps, nil
}

// A failure is returned as an error so the UI does not claim "none" (#597).
// Stdout only: warnings on stderr are not package names.
func (s *serviceImpl) GetInstalledDependents(packageName string) ([]string, error) {
	output, err := s.executor.RunStdoutOnly("uses", packageName, "--installed")
	if err != nil {
		return nil, fmt.Errorf("brew uses %s failed: %w", packageName, err)
	}
	raw := strings.TrimSpace(string(output))
	if raw == "" {
		return []string{}, nil
	}
	lines := strings.Split(raw, "\n")
	deps := make([]string, 0, len(lines))
	for _, line := range lines {
		dep := strings.TrimSpace(line)
		if dep != "" {
			deps = append(deps, dep)
		}
	}
	return deps, nil
}

// doctorTimeout bounds `brew doctor`, which checks every keg and often needs
// longer than the default 30s on large installations (#597).
const doctorTimeout = 3 * time.Minute

func (s *serviceImpl) RunBrewDoctor() string {
	output, err := s.executor.RunWithTimeout(doctorTimeout, "doctor")
	outputStr := string(output)
	if err != nil {
		if strings.Contains(outputStr, "Warning:") ||
			strings.Contains(outputStr, "Your system is ready to brew") {
			return outputStr
		}
		return fmt.Sprintf("Error running brew doctor: %v\n\nOutput:\n%s", err, outputStr)
	}
	return outputStr
}

// ExecuteBrewDoctorCommand runs a brew command suggested by `brew doctor`.
// The command is parsed into arguments and passed directly to the configured
// brew executable, so no shell expansion or command chaining can occur.
func (s *serviceImpl) ExecuteBrewDoctorCommand(command string) string {
	args, err := ParseBrewCommand(command)
	if err != nil {
		return fmt.Sprintf("Invalid brew command: %v", err)
	}

	output, runErr := s.executor.RunNoCacheWithTimeout(30*time.Minute, args...)
	// Any suggested command may change installed packages or Homebrew state.
	// Invalidate cached reads before the UI reruns doctor and refreshes lists.
	s.executor.ClearCache()
	outputStr := strings.TrimSpace(string(output))
	if runErr != nil {
		if outputStr != "" {
			return outputStr
		}
		return fmt.Sprintf("Command failed: %v", runErr)
	}
	if outputStr == "" {
		return "Command completed successfully."
	}
	return outputStr
}

func (s *serviceImpl) GetDeprecatedFormulae(doctorOutput string) []string {
	var deprecated []string
	lines := strings.Split(doctorOutput, "\n")
	inDeprecatedSection := false

	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.Contains(trimmed, "Some installed formulae are deprecated or disabled") ||
			strings.Contains(trimmed, "You should find replacements for the following formulae") {
			inDeprecatedSection = true
			continue
		}

		if inDeprecatedSection {
			if strings.HasPrefix(line, "  ") && trimmed != "" {
				formula := strings.TrimSpace(trimmed)
				formula = strings.TrimRight(formula, ":")
				if formula != "" {
					deprecated = append(deprecated, formula)
				}
			} else if trimmed == "" {
				continue
			} else if !strings.HasPrefix(line, " ") {
				break
			}
		}
	}

	return deprecated
}

func (s *serviceImpl) GetBrewCleanupDryRun() (string, error) {
	output, err := s.executor.RunNoCacheWithTimeout(120*time.Second, "cleanup", "--dry-run")
	// Don't discard output on error — brew cleanup --dry-run often exits non-zero
	// due to warnings but still produces valid output with the summary line.
	if err != nil && len(output) == 0 {
		return "", fmt.Errorf("failed to run brew cleanup --dry-run: %w", err)
	}

	outputStr := string(output)
	lines := strings.Split(outputStr, "\n")
	for _, line := range lines {
		if strings.Contains(line, "would free approximately") {
			re := regexp.MustCompile(`approximately ([\d.]+\s*(MB|GB|KB|B))`)
			matches := re.FindStringSubmatch(line)
			if len(matches) > 1 {
				return matches[1], nil
			}
		}
	}

	return "0B", nil
}

func (s *serviceImpl) RunBrewCleanupDryRun() string {
	output, err := s.executor.RunNoCacheWithTimeout(120*time.Second, "cleanup", "--dry-run")
	if err != nil {
		return fmt.Sprintf("Error running brew cleanup --dry-run: %v\n\nOutput:\n%s", err, string(output))
	}
	return string(output)
}

func (s *serviceImpl) RunBrewCleanup() string {
	output, err := s.executor.RunNoCacheWithTimeout(120*time.Second, "cleanup")
	// Cleanup can change installed versions and cached files, even on failure.
	s.executor.ClearCache()
	if err != nil {
		return fmt.Sprintf("Error running brew cleanup: %v\n\nOutput:\n%s", err, string(output))
	}
	return string(output)
}

// RunBrewAutoremoveDryRun lists the formulae `brew autoremove` would uninstall
// (dependencies that nothing requires anymore) without removing anything.
func (s *serviceImpl) RunBrewAutoremoveDryRun() string {
	output, err := s.executor.RunNoCacheWithTimeout(120*time.Second, "autoremove", "--dry-run")
	if err != nil {
		return fmt.Sprintf("Error running brew autoremove --dry-run: %v\n\nOutput:\n%s", err, string(output))
	}
	return string(output)
}

// RunBrewAutoremove uninstalls formulae that were only installed as
// dependencies and are no longer needed.
func (s *serviceImpl) RunBrewAutoremove() string {
	output, err := s.executor.RunNoCacheWithTimeout(300*time.Second, "autoremove")
	// Autoremove changes the installed set, even when it fails part-way.
	s.executor.ClearCache()
	if err != nil {
		return fmt.Sprintf("Error running brew autoremove: %v\n\nOutput:\n%s", err, string(output))
	}
	return string(output)
}

func (s *serviceImpl) GetHomebrewVersion() (string, error) {
	output, err := s.executor.Run("--version")
	if err != nil {
		return "", fmt.Errorf("failed to get Homebrew version: %w", err)
	}

	outputStr := strings.TrimSpace(string(output))
	lines := strings.Split(outputStr, "\n")
	if len(lines) > 0 {
		parts := strings.Fields(lines[0])
		if len(parts) >= 2 {
			return parts[1], nil
		}
		return lines[0], nil
	}
	return outputStr, nil
}

// homebrewRepository returns Homebrew's own git checkout. It is asked from
// brew, because it differs from the prefix on Intel (/usr/local/Homebrew)
// and with custom prefixes; a guessed path silently reported "up to date"
// (#597). The standard locations are only the fallback.
func (s *serviceImpl) homebrewRepository() string {
	if output, err := s.executor.RunStdoutOnly("--repository"); err == nil {
		if dir := strings.TrimSpace(string(output)); strings.HasPrefix(dir, "/") {
			return dir
		}
	}
	if runtime.GOOS != "darwin" {
		return ""
	}
	if _, err := os.Stat("/opt/workbrew"); err == nil {
		return "/opt/workbrew"
	}
	if runtime.GOARCH == "arm64" {
		return "/opt/homebrew"
	}
	return "/usr/local/Homebrew"
}

func (s *serviceImpl) CheckHomebrewUpdate() (map[string]interface{}, error) {
	currentVersion, err := s.GetHomebrewVersion()
	if err != nil {
		return nil, err
	}

	result := map[string]interface{}{
		"currentVersion": currentVersion,
		"isUpToDate":     true,
		"latestVersion":  currentVersion,
	}

	// Check Homebrew's git repository status
	brewDir := s.homebrewRepository()
	if brewDir != "" {
		gitDir := fmt.Sprintf("%s/.git", brewDir)
		if _, err := os.Stat(gitDir); err == nil {
			target, latestVersion := s.homebrewUpdateTarget(brewDir)
			behindOutput, _ := s.runGit(brewDir, "rev-list", "--count", "HEAD.."+target)

			behindCount := strings.TrimSpace(string(behindOutput))
			if behindCount != "" && behindCount != "0" {
				result["isUpToDate"] = false
				result["latestVersion"] = latestVersion
			}
		}
	}

	return result, nil
}

// homebrewReleaseTag matches the tags `brew update` considers releases.
var homebrewReleaseTag = regexp.MustCompile(`^\d+\.\d+\.\d+$`)

// homebrewUpdateTarget returns the git ref `brew update` would move Homebrew
// to, and its version. Most installations follow releases: brew update puts
// them on a "stable" branch at the newest release tag, although it fetches the
// development branch too. Only developer installations stay on main.
func (s *serviceImpl) homebrewUpdateTarget(brewDir string) (ref, version string) {
	branch, err := s.runGit(brewDir, "rev-parse", "--abbrev-ref", "HEAD")
	name := strings.TrimSpace(string(branch))
	if err == nil && (name == "stable" || name == "HEAD") { // HEAD: a tag is checked out
		tags, _ := s.runGit(brewDir, "tag", "--list", "--sort=-version:refname")
		for _, tag := range strings.Fields(string(tags)) {
			if homebrewReleaseTag.MatchString(tag) {
				return "refs/tags/" + tag, tag
			}
		}
	}

	described, err := s.runGit(brewDir, "describe", "--tags", "origin/HEAD")
	if version = strings.TrimSpace(string(described)); err != nil || version == "" {
		version = "latest"
	}
	return "origin/HEAD", version
}

func (s *serviceImpl) UpdateHomebrew(ctx context.Context) string {
	startMessage := s.getBackendMsg("backend.homebrewUpdate.start", map[string]string{})
	s.eventEmitter.Emit("homebrewUpdateProgress", startMessage)

	// brew update talks to the network and can hang; bound it so the process
	// tree is always torn down.
	ctx, cancel := context.WithTimeout(ctx, manualUpdateTimeout)
	defer cancel()
	cmd := system.CommandContext(ctx, s.brewPath, "update")
	system.ApplyEnvironment(cmd, s.getBrewEnvFunc())

	phase, _, err := runStreamingCommand(cmd,
		func(line string) {
			s.eventEmitter.Emit("homebrewUpdateProgress", s.getBackendMsg("backend.homebrewUpdate.output", map[string]string{"line": line}))
		},
		func(line string) {
			s.eventEmitter.Emit("homebrewUpdateProgress", s.getBackendMsg("backend.homebrewUpdate.warning", map[string]string{"line": line}))
		},
	)

	switch phase {
	case phaseStdoutPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("homebrewUpdateProgress", errorMsg)
		s.eventEmitter.Emit("homebrewUpdateComplete", errorMsg)
		return errorMsg
	case phaseStderrPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingErrorPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("homebrewUpdateProgress", errorMsg)
		s.eventEmitter.Emit("homebrewUpdateComplete", errorMsg)
		return errorMsg
	case phaseStart:
		errorMsg := s.getBackendMsg("backend.errors.startingHomebrewUpdate", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("homebrewUpdateProgress", errorMsg)
		s.eventEmitter.Emit("homebrewUpdateComplete", errorMsg)
		return errorMsg
	}

	var finalMessage string
	if phase == phaseRun {
		finalMessage = s.getBackendMsg("backend.homebrewUpdate.failed", map[string]string{"error": err.Error()})
	} else {
		finalMessage = s.getBackendMsg("backend.homebrewUpdate.success", map[string]string{})
	}

	s.eventEmitter.Emit("homebrewUpdateComplete", finalMessage)
	return finalMessage
}

func (s *serviceImpl) GetHomebrewCaskVersion() (string, error) {
	info, err := s.GetWailbrewCaskInfo()
	if err != nil {
		return "", err
	}
	return info.Version, nil
}

// WailbrewCaskInfo is what Homebrew knows about the wailbrew cask.
type WailbrewCaskInfo struct {
	// Version is the latest version known to the local wailbrew tap.
	Version string
	// Installed reports whether this machine has the cask installed, i.e.
	// whether `brew upgrade --cask wailbrew` can update the running app.
	Installed bool
}

func (s *serviceImpl) GetWailbrewCaskInfo() (WailbrewCaskInfo, error) {
	if err := s.validateFunc(); err != nil {
		return WailbrewCaskInfo{}, fmt.Errorf("homebrew validation failed: %v", err)
	}

	infoOutput, err := s.executor.RunStdoutOnly("info", "--cask", "--json=v2", "wailbrew")
	if err != nil {
		return WailbrewCaskInfo{}, fmt.Errorf("failed to get Homebrew Cask info: %v", err)
	}

	return parseWailbrewCaskInfo(infoOutput)
}

// parseWailbrewCaskInfo reads `brew info --cask --json=v2 wailbrew` output.
// "installed" holds the installed version, or null when the cask isn't installed.
func parseWailbrewCaskInfo(infoOutput []byte) (WailbrewCaskInfo, error) {
	var caskInfo struct {
		Casks []struct {
			Token     string  `json:"token"`
			Version   string  `json:"version"`
			Installed *string `json:"installed"`
		} `json:"casks"`
	}

	if err := json.Unmarshal(infoOutput, &caskInfo); err != nil {
		return WailbrewCaskInfo{}, fmt.Errorf("failed to parse Homebrew Cask JSON: %v", err)
	}

	if len(caskInfo.Casks) == 0 {
		return WailbrewCaskInfo{}, fmt.Errorf("wailbrew cask not found in Homebrew")
	}

	cask := caskInfo.Casks[0]
	if cask.Version == "" {
		return WailbrewCaskInfo{}, fmt.Errorf("version not found in Homebrew Cask info")
	}

	return WailbrewCaskInfo{
		Version:   cask.Version,
		Installed: cask.Installed != nil && *cask.Installed != "",
	}, nil
}

func (s *serviceImpl) ExportBrewfile(filePath string) error {
	ctx, cancel := context.WithTimeout(context.Background(), bundleDumpTimeout)
	defer cancel()
	cmd := system.CommandContext(ctx, s.brewPath, "bundle", "dump", "--file="+filePath, "--force")
	system.ApplyEnvironment(cmd, s.getBrewEnvFunc())

	output, err := system.CombinedOutput(cmd)
	if err != nil {
		return fmt.Errorf("brew bundle dump failed: %v\nOutput: %s", err, string(output))
	}

	return nil
}

// PreviewBrewfile lists what importing the Brewfile at filePath would
// install, compared with what is installed now.
func (s *serviceImpl) PreviewBrewfile(filePath string) (*BrewfilePreview, error) {
	if err := s.validateFunc(); err != nil {
		return nil, err
	}
	return PreviewBrewfile(s.executor, filePath)
}

// ImportBrewfile installs everything listed in the Brewfile at filePath with
// live output (see ActionsService.ImportBrewfile). When cleanup is true, it
// also uninstalls any installed formulae, casks, or taps that are not listed
// in the file, matching the machine to the file exactly.
func (s *serviceImpl) ImportBrewfile(ctx context.Context, filePath string, cleanup bool) string {
	return s.actionsService.ImportBrewfile(ctx, filePath, cleanup)
}

func (s *serviceImpl) CreateSnapshot(label string) (SnapshotEntry, error) {
	return s.snapshotService.CreateSnapshot(label)
}

func (s *serviceImpl) ListSnapshots() ([]SnapshotEntry, error) {
	return s.snapshotService.ListSnapshots()
}

func (s *serviceImpl) RestoreSnapshot(ctx context.Context, fileName string, cleanup bool) string {
	filePath, err := s.snapshotService.resolveSnapshotPath(fileName)
	if err != nil {
		return s.actionsService.failBundle(fileName, err.Error(), snapshotMessages)
	}
	return s.actionsService.RestoreSnapshot(ctx, filePath, cleanup)
}

func (s *serviceImpl) DeleteSnapshot(fileName string) error {
	return s.snapshotService.DeleteSnapshot(fileName)
}

func (s *serviceImpl) RevealSnapshot(fileName string) error {
	return s.snapshotService.RevealSnapshot(fileName)
}

// Upper bounds for commands that can hang on network or disk.
const (
	manualUpdateTimeout  = 15 * time.Minute
	bundleDumpTimeout    = 5 * time.Minute
	bundleInstallTimeout = 2 * time.Hour
	gitTimeout           = 30 * time.Second
)

// runGit runs git against the Homebrew checkout with a hard timeout.
func (s *serviceImpl) runGit(brewDir string, args ...string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), gitTimeout)
	defer cancel()
	cmd := system.CommandContext(ctx, "git", append([]string{"-C", brewDir}, args...)...)
	system.ApplyEnvironment(cmd, s.getBrewEnvFunc())
	return system.CombinedOutput(cmd)
}
