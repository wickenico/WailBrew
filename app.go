package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"WailBrew/backend/brew"
	"WailBrew/backend/config"
	"WailBrew/backend/logging"
	"WailBrew/backend/system"
	"WailBrew/backend/ui"
	"WailBrew/i18n"
)

// Initialize i18n FS from main package's i18n.go
func init() {
	i18n.FS = i18nFS
}

var Version = "0.dev"

// Standard PATH and locale for brew commands (includes Workbrew paths for enterprise users)
const brewEnvPath = "PATH=/opt/workbrew/sbin:/opt/workbrew/bin:/opt/homebrew/sbin:/opt/homebrew/bin:/usr/local/sbin:/usr/local/bin:/usr/bin:/bin"
const brewEnvLang = "LANG=en_US.UTF-8"
const brewEnvLCAll = "LC_ALL=en_US.UTF-8"
const brewEnvNoAutoUpdate = "HOMEBREW_NO_AUTO_UPDATE=1"

// brewEnvNonInteractive makes brew never prompt for input. WailBrew runs brew with
// streaming pipes and no stdin, so any prompt (Homebrew 6 ask mode, cask quit, etc.)
// would block forever. The user-initiated GUI action is itself the confirmation, and
// sudo passwords are still supplied via SUDO_ASKPASS.
const brewEnvNonInteractive = "NONINTERACTIVE=1"

// wailsEventEmitter implements brew.EventEmitter for Wails.
type wailsEventEmitter struct {
	app *application.App
}

func (e *wailsEventEmitter) Emit(event string, data string) {
	if e.app != nil {
		e.app.Event.Emit(event, data)
	}
}

// UpdateInfo contains information about available updates
type UpdateInfo struct {
	Available      bool   `json:"available"`
	CurrentVersion string `json:"currentVersion"`
	LatestVersion  string `json:"latestVersion"`
	// InstalledViaHomebrew is true when the wailbrew cask is installed, so the
	// app can update itself with `brew upgrade --cask wailbrew`. Otherwise (e.g.
	// a DMG install) the user has to download the new version themselves.
	InstalledViaHomebrew bool `json:"installedViaHomebrew"`
	// ReleaseURL is the GitHub release page of LatestVersion.
	ReleaseURL string `json:"releaseUrl"`
}

// NewPackagesInfo contains information about newly discovered packages
type NewPackagesInfo = brew.NewPackagesInfo

// Config represents the application configuration (see config.GetConfigPath for location)
type Config = config.Config

// App struct - minimal orchestrator
type App struct {
	configFolderMu    sync.RWMutex // Prevent relocation during snapshot operations.
	ctx               context.Context
	wailsApp          *application.App
	mainWindow        *application.WebviewWindow
	brewPath          string
	missingBrewPath   string // configured path that was gone at startup, for the UI
	currentLanguage   string
	config            *config.Config
	configWarningOnce sync.Once
	askpassManager    *system.Manager
	sessionLogManager *logging.Manager
	brewExecutor      *brew.Executor
	brewService       brew.Service
	i18nManager       *i18n.Manager
	eventEmitter      *wailsEventEmitter
	deepLinks         deepLinkQueue
	tray              *trayMenu // nil except on macOS
	// Set while a closed fullscreen window leaves fullscreen before it is hidden.
	hideAfterFullscreen atomic.Bool
	quitGuard           quitGuard
	askQuit             func(answer func(quit bool)) // replaces the quit dialog in tests
}

func (a *App) setApplication(app *application.App) {
	a.wailsApp = app
}

func (a *App) setMainWindow(window *application.WebviewWindow) {
	a.mainWindow = window
}

// detectBrewPathByArchitecture detects the brew binary path based on system architecture
// Returns the default path for the architecture, prioritizing architecture-specific paths
func detectBrewPathByArchitecture() string {
	// Check for workbrew first (enterprise users)
	if _, err := os.Stat("/opt/workbrew/bin/brew"); err == nil {
		return "/opt/workbrew/bin/brew"
	}

	// Detect architecture-specific default paths
	switch runtime.GOARCH {
	case "arm64":
		// Apple Silicon Macs
		if _, err := os.Stat("/opt/homebrew/bin/brew"); err == nil {
			return "/opt/homebrew/bin/brew"
		}
	case "amd64", "386":
		// Intel Macs or Linux
		switch runtime.GOOS {
		case "darwin":
			// Intel Macs
			if _, err := os.Stat("/usr/local/bin/brew"); err == nil {
				return "/usr/local/bin/brew"
			}
		case "linux":
			if _, err := os.Stat("/home/linuxbrew/.linuxbrew/bin/brew"); err == nil {
				return "/home/linuxbrew/.linuxbrew/bin/brew"
			}
		}
	}

	// Fallback: try to find brew in PATH
	if path, err := exec.LookPath("brew"); err == nil {
		return path
	}

	// Final fallback: return architecture-specific default
	return getArchitectureDefaultPath()
}

// getArchitectureDefaultPath returns the default brew path for the current architecture
// This is used as a fallback when no brew installation is found
func getArchitectureDefaultPath() string {
	switch runtime.GOARCH {
	case "arm64":
		return "/opt/homebrew/bin/brew"
	case "amd64", "386":
		if runtime.GOOS == "darwin" {
			return "/usr/local/bin/brew"
		}
		return "/home/linuxbrew/.linuxbrew/bin/brew"
	default:
		return "/opt/homebrew/bin/brew"
	}
}

// detectBrewPath automatically detects the brew binary path (legacy function for compatibility)
func detectBrewPath() string {
	return detectBrewPathByArchitecture()
}

// NewApp creates a new App application struct
func NewApp() *App {
	brewPath := detectBrewPath()
	cfg := &config.Config{AutoRelaunch: true}
	_ = cfg.Load() // Window setup needs the geometry. ServiceStartup reports any load error.

	app := &App{
		brewPath:          brewPath,
		currentLanguage:   "en",
		config:            cfg,
		askpassManager:    system.NewManager(),
		sessionLogManager: logging.NewManager(),
	}

	// Initialize i18n manager
	var err error
	app.i18nManager, err = i18n.NewManager("en")
	if err != nil {
		fmt.Fprintf(os.Stderr, "Warning: failed to load translations: %v\n", err)
	}

	return app
}

// brewEnvPathFor puts the bin and sbin directories of a Homebrew in a custom
// prefix in front of the standard PATH, so brew finds its own tools there too
// (#597).
func brewEnvPathFor(brewPath string) string {
	standard := strings.TrimPrefix(brewEnvPath, "PATH=")
	known := map[string]bool{}
	for _, dir := range strings.Split(standard, ":") {
		known[dir] = true
	}
	var extra []string
	if brewPath != "" && filepath.IsAbs(brewPath) {
		bin := filepath.Dir(brewPath)
		for _, dir := range []string{filepath.Join(filepath.Dir(bin), "sbin"), bin} {
			if !known[dir] {
				extra = append(extra, dir)
				known[dir] = true
			}
		}
	}
	if len(extra) == 0 {
		return brewEnvPath
	}
	return "PATH=" + strings.Join(extra, ":") + ":" + standard
}

// getBrewEnv returns the standard brew environment variables
func (a *App) getBrewEnv() []string {
	cfg := a.config.Snapshot()
	env := []string{
		brewEnvPathFor(a.brewPath),
		brewEnvLang,
		brewEnvLCAll,
		brewEnvNoAutoUpdate,
		brewEnvNonInteractive,
	}

	// Recover XDG_CONFIG_HOME from the login shell so Homebrew finds the same
	// trust configuration the user's terminal does (see brew.HomebrewConfigEnv).
	env = append(env, brew.HomebrewConfigEnv()...)

	// Add proxy environment variables if configured
	if cfg.Proxy != "" {
		proxy := cfg.Proxy
		env = append(env, fmt.Sprintf("http_proxy=%s", proxy))
		env = append(env, fmt.Sprintf("https_proxy=%s", proxy))
		env = append(env, fmt.Sprintf("all_proxy=%s", proxy))
		env = append(env, fmt.Sprintf("HTTP_PROXY=%s", proxy))
		env = append(env, fmt.Sprintf("HTTPS_PROXY=%s", proxy))
		env = append(env, fmt.Sprintf("ALL_PROXY=%s", proxy))
	}

	// Add SUDO_ASKPASS if askpass helper is available
	if a.askpassManager != nil {
		askpassPath := a.askpassManager.GetPath()
		if askpassPath != "" {
			env = append(env,
				"SUDO_ASKPASS="+askpassPath,
				system.AskpassTitleEnv+"="+a.GetTranslation("backend.askpass.title", nil),
				system.AskpassTextEnv+"="+a.GetTranslation("backend.askpass.message", nil),
			)
		}
	}

	// Only redirect bottle downloads. Never change Homebrew's Git origin.
	if cfg.BottleDomain != "" {
		env = append(env, fmt.Sprintf("HOMEBREW_BOTTLE_DOMAIN=%s", cfg.BottleDomain))
	}

	// Build and add HOMEBREW_CASK_OPTS if cask options are configured
	caskOpts := a.buildCaskOpts()
	if caskOpts != "" {
		env = append(env, fmt.Sprintf("HOMEBREW_CASK_OPTS=%s", caskOpts))
	}

	return env
}

// buildCaskOpts builds HOMEBREW_CASK_OPTS by merging UI-configured options with custom options.
// Homebrew splits it like a shell, so words with spaces are quoted.
// Note: --no-quarantine is intentionally NOT added here; it is deprecated by Homebrew (Sep 2025).
// Quarantine removal is handled post-install via xattr(1) when NoQuarantine is enabled.
func (a *App) buildCaskOpts() string {
	cfg := a.config.Snapshot()
	var opts []string

	// Add UI-configured appdir if set
	if cfg.CaskAppDir != "" {
		opts = append(opts, system.QuoteShellWord(caskAppDirOption+cfg.CaskAppDir))
	}

	// Parse and append custom opts, but skip --appdir if already set via UI
	if cfg.CustomCaskOpts != "" {
		customParts, err := system.SplitShellWords(cfg.CustomCaskOpts)
		if err != nil {
			// Saved before the options were checked: brew reports what is wrong.
			return strings.Join(append(opts, cfg.CustomCaskOpts), " ")
		}
		hasAppDir := cfg.CaskAppDir != ""

		for _, part := range customParts {
			// Skip --appdir in custom opts if already set via UI setting
			if hasAppDir && strings.HasPrefix(part, "--appdir") {
				continue
			}
			opts = append(opts, system.QuoteShellWord(part))
		}
	}

	return strings.Join(opts, " ")
}

const caskAppDirOption = "--appdir="

// ServiceStartup saves the application context and sets up services.
func (a *App) ServiceStartup(ctx context.Context, _ application.ServiceOptions) error {
	a.ctx = ctx

	// NewApp loaded settings before window creation. Never persist defaults
	// when the original file could not be read.
	cfg := a.config.Snapshot()
	if err := a.config.LoadError(); err != nil {
		fmt.Fprintf(os.Stderr, "Warning: failed to load config: %v\n", err)
	} else if cfg.BrewPath == "" {
		for _, path := range []string{a.brewPath, getArchitectureDefaultPath()} {
			if _, err := os.Stat(path); err != nil {
				continue
			}
			a.brewPath = path
			if err := a.config.Update(func(c *Config) { c.BrewPath = path }); err != nil {
				fmt.Fprintf(os.Stderr, "Warning: failed to save auto-detected brew path: %v\n", err)
			}
			break
		}
	} else if _, err := os.Stat(cfg.BrewPath); err == nil {
		a.brewPath = cfg.BrewPath
	} else {
		fmt.Fprintf(os.Stderr, "Warning: configured brew path %s does not exist, using detected path %s\n", cfg.BrewPath, a.brewPath)
		a.missingBrewPath = cfg.BrewPath
	}

	// Set up the askpass helper
	if a.askpassManager != nil {
		if err := a.askpassManager.Setup(); err != nil {
			fmt.Fprintf(os.Stderr, "Warning: failed to setup askpass helper: %v\n", err)
		}
	}

	// Reload translations for current language
	if a.i18nManager != nil {
		if err := a.i18nManager.LoadLanguage(a.currentLanguage); err != nil {
			fmt.Fprintf(os.Stderr, "Warning: failed to load translations: %v\n", err)
		}
	}

	a.eventEmitter = &wailsEventEmitter{app: a.wailsApp}

	// Initialize brew executor + service with all dependencies
	a.reconfigureBrew()

	return nil
}

// recoverOffscreenWindow centers the window when its restored position is on a
// display that is no longer connected. Displays left of or above the primary
// one have negative coordinates, so only the actual screens can tell.
func (a *App) recoverOffscreenWindow(window *application.WebviewWindow) {
	var workAreas []application.Rect
	for _, screen := range a.wailsApp.Screen.GetAll() {
		workAreas = append(workAreas, screen.WorkArea)
	}
	if len(workAreas) > 0 && !isReachable(window.Bounds(), workAreas) {
		window.Center()
	}
}

// isReachable reports whether enough of the window's title bar is on one of
// the screens to grab it.
func isReachable(window application.Rect, workAreas []application.Rect) bool {
	const titleBarHeight, minWidth, minHeight = 40, 80, 10
	titleBar := window
	titleBar.Height = min(window.Height, titleBarHeight)
	for _, area := range workAreas {
		if visible := titleBar.Intersect(area); visible.Width >= minWidth && visible.Height >= minHeight {
			return true
		}
	}
	return false
}

// ServiceShutdown cleans up resources when the application exits.
func (a *App) ServiceShutdown() error {
	a.persistWindowGeometry()

	// Terminate any brew/git/helper process trees still running so nothing
	// outlives the app.
	system.KillAll()

	if a.askpassManager != nil {
		a.askpassManager.Cleanup()
	}
	if a.sessionLogManager != nil {
		a.sessionLogManager.Clear()
	}
	return nil
}

// persistWindowGeometry saves the main window's bounds so the next launch can
// restore them. It runs on WindowClosing and again on shutdown (Cmd+Q does not
// close the window first). Minimized bounds aren't meaningful, and a destroyed
// window reports a zero size; both are skipped. When maximized, the last
// "restored" bounds are kept so unmaximizing on next launch returns to a
// sensible size.
func (a *App) persistWindowGeometry() {
	w := a.mainWindow
	if w == nil || w.IsMinimised() {
		return
	}
	width, height := w.Size()
	if width <= 0 || height <= 0 {
		return
	}
	maximized := w.IsMaximised()
	x, y := w.Position()
	if err := a.SaveWindowGeometry(width, height, x, y, maximized); err != nil {
		fmt.Fprintf(os.Stderr, "Warning: failed to save window geometry: %v\n", err)
	}
}

// SaveWindowGeometry persists the current window size, position and
// maximized state. Called from the frontend (debounced) on resize/move so
// the window geometry survives force-quits and crashes where shutdown()
// would not run.
func (a *App) SaveWindowGeometry(width, height, x, y int, maximized bool) error {
	return a.config.Update(func(c *Config) {
		c.WindowMaximized = maximized
		if !maximized && width > 0 && height > 0 {
			c.WindowWidth, c.WindowHeight = width, height
			c.WindowX, c.WindowY = x, y
		}
	})
}

// menu builds the application menu using the UI module
func (a *App) menu() *application.Menu {
	return ui.Build(a.wailsApp, a)
}

// GetTranslation returns a translation (for ui.AppInterface)
func (a *App) GetTranslation(key string, params map[string]string) string {
	if a.i18nManager != nil {
		return a.i18nManager.GetTranslation(key, params)
	}
	return key
}

// OpenURL opens a URL in the browser
func (a *App) OpenURL(url string) {
	if a.wailsApp != nil {
		_ = a.wailsApp.Browser.OpenURL(url)
	}
}

// SetWindowTheme updates the native macOS window title bar appearance to match the app theme
func (a *App) SetWindowTheme(isDark bool) {
	if isDark {
		system.SetAppearanceDark()
	} else {
		system.SetAppearanceLight()
	}
}

// SetLanguage updates the current language and rebuilds the menu
func (a *App) SetLanguage(language string) {
	a.currentLanguage = language
	if a.i18nManager != nil {
		if err := a.i18nManager.LoadLanguage(language); err != nil {
			fmt.Fprintf(os.Stderr, "Warning: failed to load translations for %s: %v\n", language, err)
		}
	}
	// The frontend syncs the selected language on launch. Show the warning
	// only once, after translations and the native window are ready.
	if err := a.config.LoadError(); err != nil && a.wailsApp != nil {
		a.configWarningOnce.Do(func() {
			a.wailsApp.Dialog.Error().SetTitle("WailBrew").SetMessage(a.GetTranslation("menu.tools.configReadOnly", nil) + "\n\n" + err.Error()).Show()
		})
	}
	// Rebuild the menu with new language
	// Bound methods run off the main thread; AppKit menus must be built on it.
	if a.wailsApp != nil && runtime.GOOS != "linux" {
		application.InvokeSync(func() {
			a.wailsApp.Menu.Set(a.menu())
			a.translateTray()
		})
	}
}

// GetCurrentLanguage returns the current language
func (a *App) GetCurrentLanguage() string {
	return a.currentLanguage
}

// GetSessionLogs returns all session logs as a string
func (a *App) GetSessionLogs() string {
	if a.sessionLogManager != nil {
		return a.sessionLogManager.Get()
	}
	return ""
}

// GetSessionLogEntries returns the individual session log entries so the
// frontend can display and copy each logged command on its own.
func (a *App) GetSessionLogEntries() []string {
	if a.sessionLogManager != nil {
		return a.sessionLogManager.GetEntries()
	}
	return []string{}
}

// appendSessionLog appends an entry to the session log and, when it is an
// error, emits "sessionLogError" so the frontend can surface a discoverable
// indicator instead of the user having to already know that
// Tools -> View Session Logs exists.
func (a *App) appendSessionLog(entry string) {
	if a.sessionLogManager == nil {
		return
	}
	a.sessionLogManager.Append(entry)

	if a.eventEmitter != nil && strings.HasPrefix(entry, "ERROR:") {
		a.eventEmitter.Emit("sessionLogError", entry)
	}
}

// BREW OPERATIONS - Delegation to brew.Service

// StartupData is the type returned by GetStartupData
type StartupData = brew.StartupData

// GetStartupData returns all initial data needed for app startup in a single call
// This is optimized to minimize duplicate brew command executions
func (a *App) GetStartupData() *StartupData {
	return a.brewService.GetStartupData()
}

// GetStartupLocalData loads installed state without waiting for brew update.
func (a *App) GetStartupLocalData() *StartupData {
	return a.brewService.GetStartupLocalData()
}

// RetryFailedRefresh allows the next manual refresh to retry immediately.
func (a *App) RetryFailedRefresh() { a.brewService.RetryFailedRefresh() }

// GetStartupDataWithUpdate returns startup data after updating the database
func (a *App) GetStartupDataWithUpdate() *StartupData {
	if a.eventEmitter != nil {
		a.eventEmitter.Emit("brewUpdatePending", "")
	}
	data := a.brewService.GetStartupDataWithUpdate()
	a.emitUpdateWarning()
	return data
}

// emitUpdateWarning tells the UI whether the last `brew update` failed. The
// payload is a JSON UpdateWarning, or empty when the update succeeded, so the
// UI can drop an earlier warning.
func (a *App) emitUpdateWarning() {
	if a.eventEmitter == nil {
		return
	}
	payload := ""
	if warning := a.brewService.GetBrewUpdateWarning(); warning != nil {
		if data, err := json.Marshal(warning); err == nil {
			payload = string(data)
		}
	}
	a.eventEmitter.Emit("brewUpdateWarning", payload)
}

// ClearBrewCache clears the brew command cache (useful after install/remove operations)
func (a *App) ClearBrewCache() {
	a.brewService.ClearCache()
}

// GetInstalledStateFingerprint returns an opaque value that changes whenever
// installed packages change, including changes made with brew in a terminal.
// The frontend compares it when the window regains focus to decide whether the
// installed lists need reloading. An empty string means "unknown".
func (a *App) GetInstalledStateFingerprint() string {
	return a.brewService.GetInstalledStateFingerprint()
}

func (a *App) GetAllBrewPackages() [][]string {
	return a.brewService.GetAllBrewPackages()
}

func (a *App) GetAllBrewCasks() [][]string {
	return a.brewService.GetAllBrewCasks()
}

// GetUntrustedTaps lists the taps whose formulae and casks Homebrew hides
// until they are trusted.
func (a *App) GetUntrustedTaps() []string {
	return a.brewService.GetUntrustedTaps()
}

func (a *App) GetBrewPackages() [][]string {
	return a.brewService.GetBrewPackages()
}

func (a *App) GetBrewCasks() [][]string {
	return a.brewService.GetBrewCasks()
}

func (a *App) GetBrewLeaves() []string {
	return a.brewService.GetBrewLeaves()
}

func (a *App) GetBrewTaps() [][]string {
	return a.brewService.GetBrewTaps()
}

func (a *App) GetBrewTapInfo(repositoryName string) (string, error) {
	return a.brewService.GetBrewTapInfo(repositoryName)
}

func (a *App) GetBrewPackageSizes(packageNames []string) map[string]string {
	return a.brewService.GetBrewPackageSizes(packageNames)
}

func (a *App) GetBrewCaskSizes(caskNames []string) map[string]string {
	return a.brewService.GetBrewCaskSizes(caskNames)
}

func (a *App) UpdateBrewDatabase() error {
	return a.brewService.UpdateBrewDatabase()
}

func (a *App) UpdateBrewDatabaseWithOutput() (string, error) {
	return a.brewService.UpdateBrewDatabaseWithOutput()
}

func (a *App) ParseNewPackagesFromUpdateOutput(output string) *NewPackagesInfo {
	return a.brewService.ParseNewPackagesFromUpdateOutput(output)
}

func (a *App) CheckForNewPackages() (*NewPackagesInfo, error) {
	return a.brewService.CheckForNewPackages()
}

func (a *App) GetBrewUpdatablePackages() [][]string {
	// Note: Database update is now handled separately via GetStartupDataWithUpdate
	// or UpdateBrewDatabase to avoid redundant calls during startup
	return a.brewService.GetBrewUpdatablePackages()
}

func (a *App) GetOutdatedCounts() map[string]int {
	return a.brewService.GetOutdatedCounts()
}

// GetBrewUpdatablePackagesWithUpdate updates the database first, then gets updatable packages
// Use this for manual refresh when you want to ensure fresh data
func (a *App) GetBrewUpdatablePackagesWithUpdate() [][]string {
	if a.eventEmitter != nil {
		a.eventEmitter.Emit("brewUpdatePending", "")
	}
	// Update the formula database first to get latest information
	updateOutput, err := a.brewService.UpdateBrewDatabaseWithOutput()
	// DISABLED: New packages detection and toast notification disabled
	// Detection logic commented out to avoid unnecessary work
	/*
		var newPackages *NewPackagesInfo
		var shouldEmitEvent bool

		// Maximum number of "new" packages to consider as a legitimate update
		// If more than this, it's likely a fresh database sync (first run) rather than actual new packages
		const maxReasonableNewPackages = 100

		if err == nil && updateOutput != "" {
			// Try to detect new packages from update output
			newPackages = a.brewService.ParseNewPackagesFromUpdateOutput(updateOutput)
			totalNew := len(newPackages.NewFormulae) + len(newPackages.NewCasks)
			// Only emit event if there are new packages AND it's not an unreasonably large number
			// (which would indicate a fresh database sync rather than actual new packages)
			if totalNew > 0 && totalNew <= maxReasonableNewPackages {
				shouldEmitEvent = true
			}
		} else {
			// Fallback: try to detect new packages by comparing current list
			detectedPackages, err := a.brewService.CheckForNewPackages()
			if err == nil {
				totalNew := len(detectedPackages.NewFormulae) + len(detectedPackages.NewCasks)
				if totalNew > 0 && totalNew <= maxReasonableNewPackages {
					newPackages = detectedPackages
					shouldEmitEvent = true
				}
			}
		}

		// Emit event only once if new packages were discovered
		if shouldEmitEvent && newPackages != nil && a.wailsApp != nil {
			eventData := map[string]interface{}{
				"newFormulae": newPackages.NewFormulae,
				"newCasks":    newPackages.NewCasks,
			}
			jsonData, _ := json.Marshal(eventData)
			a.wailsApp.Event.Emit("newPackagesDiscovered", string(jsonData))
		}
	*/
	_ = updateOutput // Suppress unused variable warning
	_ = err          // Reported via the brewUpdateWarning event instead

	packages := a.brewService.GetBrewUpdatablePackages()
	a.emitUpdateWarning()
	return packages
}

func (a *App) InstallBrewPackage(packageName string, isCask bool) string {
	defer a.quitGuard.begin()()
	return a.brewService.InstallBrewPackage(a.ctx, packageName, isCask)
}

// GetAdoptableApps lists apps in the cask app directory that were installed
// outside Homebrew, each with the casks that could adopt it.
func (a *App) GetAdoptableApps() (*brew.AdoptScanResult, error) {
	return a.brewService.GetAdoptableApps(a.ctx, a.GetCaskAppDir())
}

// GetTrendingPackages lists the most installed formulae or casks ("formulae",
// "casks") over a period ("30d", "90d", "365d"). metric picks how formulae are
// counted ("install-on-request" or "install"); casks ignore it.
func (a *App) GetTrendingPackages(kind string, metric string, period string) (*brew.TrendingResult, error) {
	return a.brewService.GetTrendingPackages(a.ctx, brew.TrendingKind(kind), brew.TrendingMetric(metric), period)
}

// AdoptBrewCask brings an existing app under Homebrew management. replace
// overwrites the app with the cask's version when plain adoption refused.
func (a *App) AdoptBrewCask(token string, replace bool) string {
	defer a.quitGuard.begin()()
	return a.brewService.AdoptBrewCask(a.ctx, token, replace)
}

// RemoveBrewPackage uninstalls a package. isCask comes from the list the
// package was picked from, so a cask token that also matches a formula is
// still uninstalled as the cask. unpin removes the package's pin first, which
// Homebrew requires before it uninstalls a pinned package.
func (a *App) RemoveBrewPackage(packageName string, zap bool, isCask bool, unpin bool) string {
	defer a.quitGuard.begin()()
	return a.brewService.RemoveBrewPackage(a.ctx, packageName, zap, isCask, unpin)
}

// UpdateBrewPackage upgrades a single package. isCask comes from the outdated
// list, which separates formulae and casks reliably.
func (a *App) UpdateBrewPackage(packageName string, isCask bool) string {
	defer a.quitGuard.begin()()
	return a.brewService.UpdateBrewPackage(a.ctx, packageName, isCask)
}

// UpdateSelectedBrewPackages upgrades the selected formulae and casks. They are
// passed separately so the casks can be upgraded with --cask.
func (a *App) UpdateSelectedBrewPackages(formulae []string, casks []string) string {
	defer a.quitGuard.begin()()
	return a.brewService.UpdateSelectedBrewPackages(a.ctx, formulae, casks)
}

func (a *App) UpdateAllBrewPackages(packageType string) string {
	defer a.quitGuard.begin()()
	return a.brewService.UpdateAllBrewPackages(a.ctx, packageType)
}

func (a *App) PinBrewPackage(packageName string) string {
	defer a.quitGuard.begin()()
	return a.brewService.PinBrewPackage(packageName)
}

func (a *App) UnpinBrewPackage(packageName string) string {
	defer a.quitGuard.begin()()
	return a.brewService.UnpinBrewPackage(packageName)
}

func (a *App) TapBrewRepository(repositoryName, repositoryURL string) string {
	defer a.quitGuard.begin()()
	return a.brewService.TapBrewRepository(a.ctx, repositoryName, repositoryURL)
}

func (a *App) UntapBrewRepository(repositoryName string, force bool) string {
	defer a.quitGuard.begin()()
	return a.brewService.UntapBrewRepository(a.ctx, repositoryName, force)
}

// TrustBrewTap trusts a non-official tap so Homebrew 6 will load/install from it.
// A failed trust is returned as an error, which rejects the frontend promise.
func (a *App) TrustBrewTap(tapName string) (string, error) {
	defer a.quitGuard.begin()()
	return a.brewService.TrustBrewTap(a.ctx, tapName)
}

// UntrustBrewTap revokes trust in a tap. Homebrew then hides the tap's
// formulae and casks again.
func (a *App) UntrustBrewTap(tapName string) (string, error) {
	defer a.quitGuard.begin()()
	return a.brewService.UntrustBrewTap(a.ctx, tapName)
}

// PreviewBrewCommand returns the exact brew command an action will run, so the
// confirmation dialogs can show it. Supported actions: install, adopt,
// adopt-replace, uninstall, uninstall-pinned, upgrade, upgrade-selected,
// upgrade-all, tap, untap, trust. For tap, targets is [name] or [name, url]; all other single-target
// actions take [name]. For upgrade-selected, targets holds the formulae and
// caskTargets the casks, mirroring the two brew runs UpdateSelectedBrewPackages
// makes.
func (a *App) PreviewBrewCommand(action string, targets []string, isCask bool, zap bool, caskTargets []string) string {
	target := ""
	if len(targets) > 0 {
		target = targets[0]
	}

	switch action {
	case "install":
		if target == "" {
			return ""
		}
		return brew.FormatCommand(brew.BuildInstallArgs(target, isCask))
	case "adopt", "adopt-replace":
		if target == "" {
			return ""
		}
		return brew.FormatCommand(brew.BuildAdoptArgs(target, action == "adopt-replace"))
	case "uninstall":
		if target == "" {
			return ""
		}
		return brew.FormatCommand(brew.BuildUninstallArgs(target, zap, isCask, false))
	case "uninstall-pinned":
		if target == "" {
			return ""
		}
		return brew.FormatCommand(brew.BuildUnpinArgs(target)) + " && " +
			brew.FormatCommand(brew.BuildUninstallArgs(target, zap, isCask, false))
	case "upgrade":
		if target == "" {
			return ""
		}
		return brew.FormatCommand(brew.BuildUpgradeArgs(target, isCask, a.GetOutdatedFlag(), false))
	case "upgrade-selected":
		var commands []string
		if len(targets) > 0 {
			commands = append(commands, brew.FormatCommand(brew.BuildUpgradeSelectedArgs(targets, false)))
		}
		if len(caskTargets) > 0 {
			commands = append(commands, brew.FormatCommand(brew.BuildUpgradeSelectedArgs(caskTargets, true)))
		}
		// "; " rather than "&&": the casks are upgraded even if the formulae fail.
		return strings.Join(commands, "; ")
	case "upgrade-all":
		return brew.FormatCommand(brew.BuildUpgradeAllArgs(a.GetOutdatedFlag()))
	case "tap":
		if target == "" {
			return ""
		}
		repositoryURL := ""
		if len(targets) > 1 {
			repositoryURL = targets[1]
		}
		return brew.FormatCommand(brew.BuildTapArgs(target, repositoryURL))
	case "untap":
		if target == "" {
			return ""
		}
		return brew.FormatCommand(brew.BuildUntapArgs(target, false))
	case "untrust":
		if target == "" {
			return ""
		}
		return brew.FormatCommand(brew.BuildUntrustArgs(target))
	case "trust":
		if target == "" {
			return ""
		}
		return brew.FormatCommand(brew.BuildTrustArgs(target))
	default:
		return ""
	}
}

// GetBrewServices returns all Homebrew-managed services as rows of [name, status, user].
func (a *App) GetBrewServices() [][]string {
	return a.brewService.GetBrewServices()
}

// GetBrewServiceInfo returns the raw `brew services info <name>` output.
func (a *App) GetBrewServiceInfo(name string) (string, error) {
	return a.brewService.GetBrewServiceInfo(name)
}

// GetBrewServicePid returns the PID of a running service, or 0 if not running.
func (a *App) GetBrewServicePid(name string) int {
	return a.brewService.GetBrewServicePid(name)
}

// StartBrewService starts a service and registers it to launch at login.
func (a *App) StartBrewService(name string) string {
	defer a.quitGuard.begin()()
	return a.brewService.StartBrewService(a.ctx, name)
}

// StopBrewService stops a service and unregisters it.
func (a *App) StopBrewService(name string) string {
	defer a.quitGuard.begin()()
	return a.brewService.StopBrewService(a.ctx, name)
}

// RestartBrewService restarts a service.
func (a *App) RestartBrewService(name string) string {
	defer a.quitGuard.begin()()
	return a.brewService.RestartBrewService(a.ctx, name)
}

// RunBrewService runs a service without registering it to launch at login.
func (a *App) RunBrewService(name string) string {
	defer a.quitGuard.begin()()
	return a.brewService.RunBrewService(a.ctx, name)
}

func (a *App) GetBrewPackageInfoAsJson(packageName string) map[string]interface{} {
	return a.brewService.GetBrewPackageInfoAsJson(packageName)
}

func (a *App) GetBrewPackageInfo(packageName string) (string, error) {
	return a.brewService.GetBrewPackageInfo(packageName)
}

func (a *App) GetBrewPackageFiles(packageName string, isCask bool) (string, error) {
	return a.brewService.GetBrewPackageFiles(packageName, isCask)
}

func (a *App) GetInstalledDependencies(packageName string) ([]string, error) {
	return a.brewService.GetInstalledDependencies(packageName)
}

func (a *App) GetInstalledDependents(packageName string) ([]string, error) {
	return a.brewService.GetInstalledDependents(packageName)
}

// GetBrewVulnerabilities scans installed formulae for known vulnerabilities.
// The scan queries OSV.dev through `brew vulns` and can take a few minutes.
func (a *App) GetBrewVulnerabilities() (*brew.VulnerabilityReport, error) {
	return a.brewService.GetBrewVulnerabilities()
}

func (a *App) RunBrewDoctor() (string, error) {
	return a.brewService.RunBrewDoctor()
}

func (a *App) ExecuteBrewDoctorCommand(command string) string {
	defer a.quitGuard.begin()()
	return a.brewService.ExecuteBrewDoctorCommand(command)
}

func (a *App) GetDeprecatedFormulae(doctorOutput string) []string {
	return a.brewService.GetDeprecatedFormulae(doctorOutput)
}

func (a *App) GetBrewCleanupDryRun() (string, error) {
	return a.brewService.GetBrewCleanupDryRun()
}

func (a *App) RunBrewCleanupDryRun() string {
	return a.brewService.RunBrewCleanupDryRun(a.ctx)
}

func (a *App) RunBrewCleanup() string {
	defer a.quitGuard.begin()()
	return a.brewService.RunBrewCleanup(a.ctx)
}

func (a *App) RunBrewAutoremoveDryRun() string {
	return a.brewService.RunBrewAutoremoveDryRun(a.ctx)
}

func (a *App) RunBrewAutoremove() string {
	defer a.quitGuard.begin()()
	return a.brewService.RunBrewAutoremove(a.ctx)
}

func (a *App) GetHomebrewVersion() (string, error) {
	return a.brewService.GetHomebrewVersion()
}

func (a *App) CheckHomebrewUpdate() (map[string]interface{}, error) {
	return a.brewService.CheckHomebrewUpdate()
}

func (a *App) UpdateHomebrew() string {
	defer a.quitGuard.begin()()
	return a.brewService.UpdateHomebrew(a.ctx)
}

func (a *App) GetHomebrewCaskVersion() (string, error) {
	return a.brewService.GetHomebrewCaskVersion()
}

func (a *App) ExportBrewfile(filePath string) error {
	return a.brewService.ExportBrewfile(filePath)
}

// PromptExportBrewfile asks where to save the Brewfile and exports it there.
// It backs the Tools menu entry and the wailbrew://export link.
func (a *App) PromptExportBrewfile() {
	if a.wailsApp == nil {
		return
	}
	t := func(key string) string { return a.GetTranslation(key, nil) }
	path, err := a.wailsApp.Dialog.SaveFileWithOptions(&application.SaveFileDialogOptions{
		Title:                t("menu.tools.exportBrewfile"),
		Filename:             "Brewfile",
		CanCreateDirectories: true,
	}).PromptForSingleSelection()
	if err != nil || path == "" {
		return
	}
	if err := a.ExportBrewfile(path); err != nil {
		a.wailsApp.Dialog.Error().SetTitle(t("menu.tools.exportFailed")).SetMessage(err.Error()).Show()
		return
	}
	a.wailsApp.Dialog.Info().SetTitle(t("menu.tools.exportSuccess")).
		SetMessage(fmt.Sprintf(t("menu.tools.exportMessage"), path)).Show()
}

// SelectBrewfile asks for a Brewfile to import. It returns "" when the
// dialog is cancelled.
func (a *App) SelectBrewfile() (string, error) {
	if a.wailsApp == nil {
		return "", fmt.Errorf("application not ready")
	}
	return a.wailsApp.Dialog.OpenFileWithOptions(&application.OpenFileDialogOptions{
		Title:                a.GetTranslation("menu.tools.importBrewfile", nil),
		CanChooseFiles:       true,
		CanChooseDirectories: false,
	}).PromptForSingleSelection()
}

// BrewfilePreview is what importing a Brewfile would install.
type BrewfilePreview = brew.BrewfilePreview

// PreviewBrewfile lists the entries of the Brewfile at filePath and which of
// them are already installed.
func (a *App) PreviewBrewfile(filePath string) (*BrewfilePreview, error) {
	return a.brewService.PreviewBrewfile(filePath)
}

// ImportBrewfile installs the Brewfile at filePath, streaming
// brewfileImportProgress events and ending with brewfileImportComplete.
// cleanup also removes everything that is not listed in it.
func (a *App) ImportBrewfile(filePath string, cleanup bool) string {
	defer a.quitGuard.begin()()
	return a.brewService.ImportBrewfile(a.ctx, filePath, cleanup)
}

// SnapshotEntry describes one saved Brewfile snapshot, exposed to the
// frontend for the Snapshots view.
type SnapshotEntry = brew.SnapshotEntry

// CreateSnapshot saves a new Brewfile snapshot of the currently installed
// formulae, casks, and taps. label is optional.
func (a *App) CreateSnapshot(label string) (SnapshotEntry, error) {
	a.configFolderMu.RLock()
	defer a.configFolderMu.RUnlock()
	return a.brewService.CreateSnapshot(label)
}

// ListSnapshots returns all saved snapshots, newest first.
func (a *App) ListSnapshots() ([]SnapshotEntry, error) {
	a.configFolderMu.RLock()
	defer a.configFolderMu.RUnlock()
	return a.brewService.ListSnapshots()
}

// RestoreSnapshot installs everything listed in the given snapshot, with the
// same events as ImportBrewfile. cleanup additionally removes anything
// installed but not listed in it.
func (a *App) RestoreSnapshot(fileName string, cleanup bool) string {
	defer a.quitGuard.begin()()
	a.configFolderMu.RLock()
	defer a.configFolderMu.RUnlock()
	return a.brewService.RestoreSnapshot(a.ctx, fileName, cleanup)
}

// DeleteSnapshot removes a saved snapshot.
func (a *App) DeleteSnapshot(fileName string) error {
	a.configFolderMu.RLock()
	defer a.configFolderMu.RUnlock()
	return a.brewService.DeleteSnapshot(fileName)
}

// RevealSnapshot opens Finder (or the platform equivalent) with the given
// snapshot file selected.
func (a *App) RevealSnapshot(fileName string) error {
	a.configFolderMu.RLock()
	defer a.configFolderMu.RUnlock()
	return a.brewService.RevealSnapshot(fileName)
}

// GetConfigDirectory returns the active location, including any explicit override.
func (a *App) GetConfigDirectory() (string, error) {
	path, err := a.config.ResolvedPath()
	if err != nil {
		return "", err
	}
	return filepath.Dir(path), nil
}

func (a *App) IsConfigDirectoryOverridden() bool {
	return os.Getenv("WAILBREW_CONFIG_FILE") != ""
}

func (a *App) SelectConfigDirectory() (string, error) {
	if a.wailsApp == nil {
		return "", fmt.Errorf("application context not available")
	}
	dir, err := a.GetConfigDirectory()
	if err != nil {
		return "", err
	}
	if _, err := os.Stat(dir); err != nil {
		dir = ""
	}
	return a.wailsApp.Dialog.OpenFileWithOptions(&application.OpenFileDialogOptions{
		Title:                a.GetTranslation("settings.configDirectory.choose", nil),
		Directory:            dir,
		CanChooseDirectories: true,
		CanChooseFiles:       false,
		CanCreateDirectories: true,
		ShowHiddenFiles:      true,
		Window:               a.mainWindow,
	}).PromptForSingleSelection()
}

// MoveConfigDirectory returns a cleanup warning only after a successful move.
func (a *App) MoveConfigDirectory(directory string) (string, error) {
	a.configFolderMu.Lock()
	defer a.configFolderMu.Unlock()
	return a.config.MoveToDirectory(directory)
}

func (a *App) OpenConfigFile() error {
	a.configFolderMu.RLock()
	defer a.configFolderMu.RUnlock()
	configPath, err := a.config.ResolvedPath()
	if err != nil {
		return fmt.Errorf("failed to get config path: %w", err)
	}

	// Ensure config file exists
	if _, err := os.Stat(configPath); os.IsNotExist(err) {
		// Create config file if it doesn't exist
		if err := a.config.Save(); err != nil {
			return fmt.Errorf("failed to create config file: %w", err)
		}
	}

	// Open the file with the default text editor
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = system.RunHostCommand("open", "-t", configPath)
	case "linux":
		cmd = system.RunHostCommand("xdg-open", configPath)
	case "windows":
		cmd = system.RunHostCommand("notepad", configPath)
	default:
		return fmt.Errorf("unsupported operating system: %s", runtime.GOOS)
	}

	if err := system.StartDetached(cmd); err != nil {
		return fmt.Errorf("failed to open config file: %w", err)
	}

	return nil
}

func (a *App) ClearConfigFile() error {
	a.configFolderMu.Lock()
	defer a.configFolderMu.Unlock()
	return a.config.Reset()
}

// CONFIG OPERATIONS - Simple delegation to config

var validLandingTabs = map[string]bool{
	"dashboard":    true,
	"installed":    true,
	"casks":        true,
	"updatable":    true,
	"all":          true,
	"allCasks":     true,
	"leaves":       true,
	"repositories": true,
	"homebrew":     true,
	"doctor":       true,
	"cleanup":      true,
	"security":     true,
	"trending":     true,
	"adoptable":    true,
	"services":     true,
	"snapshots":    true,
}

func (a *App) GetLandingTab() string {
	cfg := a.config.Snapshot()
	if !validLandingTabs[cfg.LandingTab] {
		return "installed"
	}
	return cfg.LandingTab
}

func (a *App) SetLandingTab(tab string) error {
	tab = strings.TrimSpace(tab)
	if !validLandingTabs[tab] {
		return fmt.Errorf("invalid landing tab: %s", tab)
	}
	return a.config.Update(func(c *Config) { c.LandingTab = tab })
}

func (a *App) GetNoQuarantine() bool {
	return a.config.Snapshot().NoQuarantine
}

func (a *App) SetNoQuarantine(val bool) error {
	return a.config.Update(func(c *Config) { c.NoQuarantine = val })
}

// GetAutoRelaunch returns the current auto-relaunch setting.
// When true (the default), WailBrew will quit a running cask app before upgrading
// it and relaunch it after quarantine removal completes.
func (a *App) GetAutoRelaunch() bool {
	return a.config.Snapshot().AutoRelaunch
}

func (a *App) SetAutoRelaunch(val bool) error {
	return a.config.Update(func(c *Config) { c.AutoRelaunch = val })
}

// GetAutoCleanupAfterUpgrade returns whether `brew cleanup` should run
// automatically after an upgrade completes.
func (a *App) GetAutoCleanupAfterUpgrade() bool {
	return a.config.Snapshot().AutoCleanupAfterUpgrade
}

func (a *App) SetAutoCleanupAfterUpgrade(val bool) error {
	return a.config.Update(func(c *Config) { c.AutoCleanupAfterUpgrade = val })
}

// GetUninstallCaskWithZap returns whether cask uninstalls should pass --zap,
// which additionally removes preferences, caches and support files.
func (a *App) GetUninstallCaskWithZap() bool {
	return a.config.Snapshot().UninstallCaskWithZap
}

func (a *App) SetUninstallCaskWithZap(val bool) error {
	return a.config.Update(func(c *Config) { c.UninstallCaskWithZap = val })
}

// GetFavorites returns the names of formulae/casks marked as favorites.
func (a *App) GetFavorites() []string {
	favorites := a.config.Snapshot().Favorites
	if favorites == nil {
		return []string{}
	}
	return favorites
}

// ToggleFavorite adds name to the favorites list if absent, or removes it if present.
func (a *App) ToggleFavorite(name string) error {
	return a.config.Update(func(c *Config) {
		for i, fav := range c.Favorites {
			if fav == name {
				c.Favorites = append(c.Favorites[:i], c.Favorites[i+1:]...)
				return
			}
		}
		c.Favorites = append(c.Favorites, name)
	})
}

// GetSortFavoritesToTop returns whether favorited packages should be pinned to the top of package tables.
func (a *App) GetSortFavoritesToTop() bool {
	return a.config.Snapshot().SortFavoritesToTop
}

func (a *App) SetSortFavoritesToTop(val bool) error {
	return a.config.Update(func(c *Config) { c.SortFavoritesToTop = val })
}

func (a *App) GetProxy() string {
	return a.config.Snapshot().Proxy
}

func (a *App) SetProxy(proxy string) error {
	if err := a.config.Update(func(c *Config) {
		c.Proxy = strings.TrimSpace(proxy)
	}); err != nil {
		return fmt.Errorf("failed to save config: %v", err)
	}

	// Update brew executor with new environment
	if a.brewExecutor != nil {
		a.brewExecutor = brew.NewExecutor(a.brewPath, a.getBrewEnv(), a.appendSessionLog)
	}

	return nil
}

func (a *App) TestProxyConnection(proxyStr, targetUrl string) (string, error) {
	proxyStr = strings.TrimSpace(proxyStr)
	targetUrl = strings.TrimSpace(targetUrl)

	if proxyStr == "" {
		return "", errors.New(a.GetTranslation("settings.errors.emptyProxyForTest", nil))
	}
	if targetUrl == "" {
		return "", errors.New(a.GetTranslation("settings.errors.emptyTestUrl", nil))
	}

	proxyURL, err := url.Parse(proxyStr)
	if err != nil {
		return "", fmt.Errorf("%s %w", a.GetTranslation("settings.errors.proxyTestFailed", nil), err)
	}

	client := &http.Client{
		Transport: &http.Transport{
			Proxy: http.ProxyURL(proxyURL),
		},
		Timeout: 10 * time.Second,
	}

	resp, err := client.Get(targetUrl)
	if err != nil {
		return "", fmt.Errorf("%s %w", a.GetTranslation("settings.errors.proxyTestFailed", nil), err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return fmt.Sprintf("%s (HTTP %d)", a.GetTranslation("settings.messages.proxyTestSuccess", nil), resp.StatusCode), nil
	}
	message := fmt.Sprintf("%s (HTTP %d)", a.GetTranslation("settings.errors.proxyTestFailed", nil), resp.StatusCode)
	return message, errors.New(message)
}

func (a *App) GetMirrorSource() map[string]string {
	cfg := a.config.Snapshot()
	return map[string]string{

		"bottleDomain": cfg.BottleDomain,
	}
}

// A mirror is a base URL. Credentials, query strings and fragments do not
// belong in the download paths Homebrew constructs from this value.
func validateMirrorURL(raw string) error {
	if raw == "" {
		return nil
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Hostname() == "" || u.User != nil || strings.ContainsAny(raw, "?#\\ \t\n\r") {
		return errors.New("expected an HTTP or HTTPS mirror URL without credentials, query or fragment")
	}
	return nil
}

func (a *App) SetMirrorSource(bottleDomain string) error {
	bottleDomain = strings.TrimSpace(bottleDomain)
	if err := validateMirrorURL(bottleDomain); err != nil {
		return err
	}
	// The executor reads getBrewEnv for each command.
	return a.config.Update(func(c *Config) {
		c.BottleDomain = strings.TrimRight(bottleDomain, "/")
	})
}

func (a *App) GetOutdatedFlag() string {
	cfg := a.config.Snapshot()
	flag := cfg.OutdatedFlag
	if flag == "" {
		return "greedy-auto-updates"
	}
	return flag
}

func (a *App) SetOutdatedFlag(flag string) error {
	validFlags := map[string]bool{
		"none":                true,
		"greedy":              true,
		"greedy-auto-updates": true,
	}
	if !validFlags[flag] {
		return fmt.Errorf("invalid outdated flag: must be 'none', 'greedy', or 'greedy-auto-updates'")
	}

	if err := a.config.Update(func(c *Config) {
		c.OutdatedFlag = flag
	}); err != nil {
		return fmt.Errorf("failed to save config: %v", err)
	}

	return nil
}

// GetCaskAppDir returns the custom folder casks install apps into, or "" for
// the default. It comes from the setting, the custom cask options or the
// environment, whichever brew gets to see.
func (a *App) GetCaskAppDir() string {
	cfg := a.config.Snapshot()
	if cfg.CaskAppDir != "" {
		return cfg.CaskAppDir
	}

	caskOpts := a.buildCaskOpts()
	if caskOpts == "" {
		caskOpts = os.Getenv("HOMEBREW_CASK_OPTS")
	}
	words, err := system.SplitShellWords(caskOpts)
	if err != nil {
		return ""
	}
	appDir := ""
	for _, word := range words {
		if dir, ok := strings.CutPrefix(word, caskAppDirOption); ok {
			appDir = dir // the last one wins, as in Homebrew
		}
	}
	if rest, ok := strings.CutPrefix(appDir, "~/"); ok {
		if home, err := os.UserHomeDir(); err == nil {
			appDir = filepath.Join(home, rest)
		}
	}
	return appDir
}

// GetCaskIcon returns the installed macOS application's icon as a small PNG data URL.
// Casks installed via pkg, casks without an app artifact, and non-macOS systems
// return an empty string so the frontend can retain its generic package mark.
func (a *App) GetCaskIcon(caskName string) string {
	appPath, isPkg, err := system.ResolveCaskAppPath(a.brewPath, caskName, a.GetCaskAppDir())
	if err != nil || isPkg || appPath == "" {
		return ""
	}

	icon, err := system.CaskIconDataURL(appPath)
	if err != nil {
		return ""
	}
	return icon
}

// GetAppIcon returns the icon of an app bundle directly inside the cask app
// directory as a small PNG data URL, or "" when it cannot be read. Used by the
// adoptable apps view, whose apps are not managed by a cask yet.
func (a *App) GetAppIcon(appPath string) string {
	appPath, ok := a.bundleInAppDir(appPath)
	if !ok {
		return ""
	}
	icon, err := system.CaskIconDataURL(appPath)
	if err != nil {
		return ""
	}
	return icon
}

// bundleInAppDir cleans appPath and reports whether it is an .app bundle
// directly inside the cask app directory, the only place adoption looks.
func (a *App) bundleInAppDir(appPath string) (string, bool) {
	appDir := a.GetCaskAppDir()
	if appDir == "" {
		appDir = "/Applications"
	}
	appPath = filepath.Clean(appPath)
	return appPath, strings.HasSuffix(appPath, ".app") && filepath.Dir(appPath) == filepath.Clean(appDir)
}

// CanModifyApp reports whether macOS' App Management protection lets WailBrew
// (and the brew commands it runs) change an existing app in the app directory.
// Adoption fails without it, so the UI checks before starting a download.
func (a *App) CanModifyApp(appPath string) bool {
	appPath, ok := a.bundleInAppDir(appPath)
	if !ok {
		return true
	}
	return system.CanModifyAppBundle(appPath)
}

// OpenFullDiskAccessSettings opens the privacy pane without granting access.
func (a *App) OpenFullDiskAccessSettings() error {
	return system.Run(system.Command("/usr/bin/open", "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"))
}

// OpenAppManagementSettings opens System Settings › Privacy & Security ›
// App Management, where WailBrew can be allowed to update other apps.
func (a *App) OpenAppManagementSettings() error {
	return system.OpenAppManagementSettings()
}

func (a *App) SetCaskAppDir(appDir string) error {
	if appDir != "" {
		if !filepath.IsAbs(appDir) {
			return fmt.Errorf("cask app directory must be an absolute path")
		}
		appDir = strings.TrimSuffix(appDir, "/")
	}

	if err := a.config.Update(func(c *Config) {
		c.CaskAppDir = appDir
	}); err != nil {
		return fmt.Errorf("failed to save config: %v", err)
	}

	// Update brew executor with new environment
	if a.brewExecutor != nil {
		a.brewExecutor = brew.NewExecutor(a.brewPath, a.getBrewEnv(), a.appendSessionLog)
	}

	return nil
}

func (a *App) SelectCaskAppDir() (string, error) {
	if a.wailsApp == nil {
		return "", fmt.Errorf("application context not available")
	}

	defaultDir := a.GetCaskAppDir()
	if defaultDir == "" {
		defaultDir = "/Applications"
	}

	selectedDir, err := a.wailsApp.Dialog.OpenFileWithOptions(&application.OpenFileDialogOptions{
		Title:                a.GetTranslation("settings.caskAppDir.selectDirectory", nil),
		Directory:            defaultDir,
		CanChooseDirectories: true,
		CanChooseFiles:       false,
		CanCreateDirectories: true,
		Window:               a.mainWindow,
	}).PromptForSingleSelection()

	if err != nil {
		return "", fmt.Errorf("failed to open directory dialog: %w", err)
	}

	return selectedDir, nil
}

func (a *App) GetCustomCaskOpts() string {
	return a.config.Snapshot().CustomCaskOpts
}

func (a *App) SetCustomCaskOpts(opts string) error {
	// Homebrew refuses every command while the options cannot be parsed.
	if _, err := system.SplitShellWords(opts); err != nil {
		return fmt.Errorf("invalid cask options: %w", err)
	}

	if err := a.config.Update(func(c *Config) {
		c.CustomCaskOpts = strings.TrimSpace(opts)
	}); err != nil {
		return fmt.Errorf("failed to save config: %v", err)
	}

	// Update brew executor with new environment
	if a.brewExecutor != nil {
		a.brewExecutor = brew.NewExecutor(a.brewPath, a.getBrewEnv(), a.appendSessionLog)
	}

	return nil
}

func (a *App) GetCustomOutdatedArgs() string {
	return a.config.Snapshot().CustomOutdatedArgs
}

func (a *App) SetCustomOutdatedArgs(args string) error {
	if err := a.config.Update(func(c *Config) {
		c.CustomOutdatedArgs = strings.TrimSpace(args)
	}); err != nil {
		return fmt.Errorf("failed to save config: %v", err)
	}

	return nil
}

// CancelRunningOperations aborts the install, upgrade, uninstall and similar
// operations that are currently running and returns how many brew processes
// were signalled. Each operation reports itself as cancelled to the UI.
func (a *App) CancelRunningOperations() int {
	return system.CancelOperations()
}

// reconfigureBrew (re)creates the brew executor and service from the current
// a.brewPath. It must be called after a.eventEmitter is set. It is safe to call
// again at runtime (e.g. after SetBrewPath) so a path change fully propagates to
// the service layer without requiring an app restart.
func (a *App) reconfigureBrew() {
	a.brewExecutor = brew.NewExecutorWithEnvProvider(a.brewPath, a.getBrewEnv, a.appendSessionLog)

	a.brewService = brew.NewService(
		a.brewExecutor,
		a.brewPath,
		a.getBrewEnv,
		a.appendSessionLog,
		func() error { return a.brewExecutor.ValidateInstallation() },
		func(key string, params map[string]string) string {
			if a.i18nManager != nil {
				return a.i18nManager.GetTranslation(key, params)
			}
			return key
		},
		a.eventEmitter,
		func() string { return a.GetOutdatedFlag() },
		func() string { return a.GetCustomOutdatedArgs() },
		brew.ExtractJSONFromOutput,
		brew.ParseWarnings,
		func() bool { return a.GetNoQuarantine() },
		func() bool { return a.GetAutoRelaunch() },
		func() string { return a.GetCaskAppDir() },
		func() (string, error) {
			path, err := a.config.ResolvedPath()
			return filepath.Join(filepath.Dir(path), "snapshots"), err
		},
	)
}

// BrewLocationSuggestion describes whether a different, working Homebrew
// installation was found than the one WailBrew is currently using.
type BrewLocationSuggestion struct {
	CurrentPath   string `json:"currentPath"`
	SuggestedPath string `json:"suggestedPath"`
	HasSuggestion bool   `json:"hasSuggestion"`
	// NotInstalled: no working Homebrew at the current path nor anywhere else.
	NotInstalled bool `json:"notInstalled"`
}

// CheckBrewLocation looks for a working Homebrew installation (via the user's
// login shell and known locations) and reports it when it differs from the path
// WailBrew is currently using, or when the current path is not actually working.
// The frontend calls this when no packages show up so it can suggest a fix.
func (a *App) CheckBrewLocation() BrewLocationSuggestion {
	current := a.brewPath
	suggestion := BrewLocationSuggestion{CurrentPath: current}

	currentBroken := false
	if a.brewExecutor != nil {
		currentBroken = a.brewExecutor.ValidateInstallation() != nil
	}

	discovered := brew.DiscoverBrewPath()
	if discovered == "" {
		// Nothing to switch to: say that Homebrew is missing instead of
		// leaving only generic tips (#597).
		suggestion.NotInstalled = currentBroken
		return suggestion
	}

	if discovered != current || currentBroken {
		suggestion.SuggestedPath = discovered
		suggestion.HasSuggestion = true
	}

	return suggestion
}

// TakeMissingBrewPathNotice returns the configured Homebrew path that no
// longer existed at startup (WailBrew then used the detected one), once.
func (a *App) TakeMissingBrewPathNotice() string {
	notice := a.missingBrewPath
	a.missingBrewPath = ""
	return notice
}

func (a *App) GetBrewPath() string {
	cfg := a.config.Snapshot()
	// Return from config if set, otherwise return current brewPath
	if cfg.BrewPath != "" {
		return cfg.BrewPath
	}
	return a.brewPath
}

func (a *App) SetBrewPath(path string) error {
	if _, err := os.Stat(path); err != nil {
		return fmt.Errorf("brew path does not exist: %s", path)
	}

	if err := system.RunTimeout(30*time.Second, path, "--version"); err != nil {
		return fmt.Errorf("invalid brew executable: %s", path)
	}

	if err := a.config.Update(func(c *Config) { c.BrewPath = path }); err != nil {
		return fmt.Errorf("failed to save brew path to config: %w", err)
	}
	a.brewPath = path

	// Recreate the executor AND service so the new path fully propagates at
	// runtime (the service holds its own executor reference). Only do this once
	// the event emitter exists (i.e. after startup); before that, startup() will
	// build them itself.
	if a.eventEmitter != nil {
		a.reconfigureBrew()
	}

	return nil
}

func (a *App) GetAppVersion() string {
	return Version
}

// GetMacOSVersion returns the macOS version
func (a *App) GetMacOSVersion() (string, error) {
	return system.GetMacOSVersion()
}

// GetMacOSReleaseName returns the macOS release name (e.g., "Sonoma", "Sequoia")
func (a *App) GetMacOSReleaseName() (string, error) {
	return system.GetMacOSReleaseName()
}

// GetSystemArchitecture returns the system architecture
func (a *App) GetSystemArchitecture() string {
	return system.GetSystemArchitecture()
}

// UPDATE OPERATIONS - App-specific, not brew domain logic

func compareVersions(version1, version2 string) bool {
	v1 := strings.TrimPrefix(strings.TrimSpace(version1), "v")
	v2 := strings.TrimPrefix(strings.TrimSpace(version2), "v")

	parts1 := strings.Split(v1, ".")
	parts2 := strings.Split(v2, ".")

	maxLen := len(parts1)
	if len(parts2) > maxLen {
		maxLen = len(parts2)
	}

	for i := 0; i < maxLen; i++ {
		var part1, part2 int
		if i < len(parts1) {
			_, _ = fmt.Sscanf(parts1[i], "%d", &part1)
		}
		if i < len(parts2) {
			_, _ = fmt.Sscanf(parts2[i], "%d", &part2)
		}

		if part1 > part2 {
			return true
		}
		if part1 < part2 {
			return false
		}
	}

	return false
}

func (a *App) CheckForUpdates() (*UpdateInfo, error) {
	currentVersion := Version

	caskInfo, err := a.brewService.GetWailbrewCaskInfo()
	if err != nil {
		// Reported instead of "no update": offline or a broken tap must not
		// read as "you're on the latest version" (#597).
		return nil, fmt.Errorf("could not check for WailBrew updates: %w", err)
	}

	currentVersionClean := strings.TrimPrefix(currentVersion, "v")
	homebrewVersionClean := strings.TrimPrefix(caskInfo.Version, "v")

	return &UpdateInfo{
		Available:            compareVersions(homebrewVersionClean, currentVersionClean),
		CurrentVersion:       currentVersion,
		LatestVersion:        homebrewVersionClean,
		InstalledViaHomebrew: caskInfo.Installed,
		ReleaseURL:           releaseURL(homebrewVersionClean),
	}, nil
}

// releaseURL returns the GitHub release page for a WailBrew version.
func releaseURL(version string) string {
	return "https://github.com/wickenico/WailBrew/releases/tag/v" + strings.TrimPrefix(version, "v")
}

func (a *App) RestartApp() error {
	currentAppPath, err := os.Executable()
	if err != nil {
		return fmt.Errorf("failed to get current app path: %w", err)
	}

	for strings.Contains(currentAppPath, ".app/") {
		currentAppPath = strings.Split(currentAppPath, ".app/")[0] + ".app"
		break
	}

	restart := func() {
		// The new instance is about to start, so this one has to go.
		a.quitGuard.approve()

		cmd := system.RunHostCommand("open", "-n", currentAppPath)
		err := system.StartDetached(cmd)
		if err != nil {
			fmt.Fprintf(os.Stderr, "Failed to restart app: %v\n", err)
			cmd = system.RunHostCommand("open", currentAppPath)
			if err := system.StartDetached(cmd); err != nil {
				fmt.Fprintf(os.Stderr, "Failed to restart app (alternative method): %v\n", err)
			}
		}

		time.Sleep(1 * time.Second)
		a.quit()
	}

	go func() {
		time.Sleep(500 * time.Millisecond)
		// Ask before launching, or cancelling would leave two instances open.
		if a.requestQuit(restart) {
			restart()
		}
	}()

	return nil
}

// DOCK OPERATIONS - macOS-specific

// SetDockBadge sets the macOS dock badge with the given label
// Pass an empty string to clear the badge
func (a *App) SetDockBadge(label string) {
	system.SetDockBadge(label)
}

// SetDockBadgeCount sets the macOS dock badge with a numeric count and shows
// the same count in the menu bar
// Pass 0 to clear the badge
func (a *App) SetDockBadgeCount(count int) {
	system.SetDockBadgeCount(count)
	a.setTrayCount(count)
}

// SetDockBadgeSync sets the macOS dock badge synchronously (for testing)
// Pass an empty string to clear the badge
func (a *App) SetDockBadgeSync(label string) {
	system.SetDockBadgeSync(label)
}

// SetDockBadgeCountSync sets the macOS dock badge with a numeric count synchronously
// Pass 0 to clear the badge
func (a *App) SetDockBadgeCountSync(count int) {
	system.SetDockBadgeCountSync(count)
	a.setTrayCount(count)
}
