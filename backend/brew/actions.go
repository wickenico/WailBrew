package brew

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"WailBrew/backend/system"
)

// EventEmitter handles event emission for real-time updates
type EventEmitter interface {
	Emit(event string, data string)
}

// ActionsService provides install/uninstall/update functionality
type ActionsService struct {
	brewPath         string
	getBrewEnvFunc   func() []string
	getBackendMsg    func(string, map[string]string) string
	eventEmitter     EventEmitter
	isPackageCask    func(string) bool
	isAppExistsError func(string) bool
	extractFailed    func(string) []string
	validateFunc     func() error
	getOutdatedFlag  func() string
	getNoQuarantine  func() bool
	getAutoRelaunch  func() bool
	getCaskAppDir    func() string
	logCallback      func(string)
}

// NewActionsService creates a new actions service
func NewActionsService(
	brewPath string,
	getBrewEnvFunc func() []string,
	getBackendMsg func(string, map[string]string) string,
	eventEmitter EventEmitter,
	isPackageCask func(string) bool,
	isAppExistsError func(string) bool,
	extractFailed func(string) []string,
	validateFunc func() error,
	getOutdatedFlag func() string,
	getNoQuarantine func() bool,
	getAutoRelaunch func() bool,
	getCaskAppDir func() string,
	logCallback func(string),
) *ActionsService {
	return &ActionsService{
		brewPath:         brewPath,
		getBrewEnvFunc:   getBrewEnvFunc,
		getBackendMsg:    getBackendMsg,
		eventEmitter:     eventEmitter,
		isPackageCask:    isPackageCask,
		isAppExistsError: isAppExistsError,
		extractFailed:    extractFailed,
		validateFunc:     validateFunc,
		getOutdatedFlag:  getOutdatedFlag,
		getNoQuarantine:  getNoQuarantine,
		getAutoRelaunch:  getAutoRelaunch,
		getCaskAppDir:    getCaskAppDir,
		logCallback:      logCallback,
	}
}

// postInstallCask runs quarantine removal (and optional quit/relaunch) for a
// successfully installed or upgraded cask. Errors are emitted as warnings but
// never fail the overall operation — the cask itself was already installed.
func (s *ActionsService) postInstallCask(packageName, progressEvent string) {
	if s.getNoQuarantine == nil || !s.getNoQuarantine() {
		return
	}

	appDir := ""
	if s.getCaskAppDir != nil {
		appDir = s.getCaskAppDir()
	}

	// Resolve the installed .app path from brew info
	appPath, isPkg, err := system.ResolveCaskAppPath(s.brewPath, packageName, appDir)
	if err != nil {
		warnMsg := s.getBackendMsg("backend.quarantine.resolveFailed", map[string]string{
			"name":  packageName,
			"error": err.Error(),
		})
		s.eventEmitter.Emit(progressEvent, warnMsg)
		return
	}

	// .pkg-based cask — skip with informational message
	if isPkg {
		infoMsg := s.getBackendMsg("backend.quarantine.skippedPkg", map[string]string{
			"name": packageName,
		})
		s.eventEmitter.Emit(progressEvent, infoMsg)
		return
	}

	appName := system.AppNameFromPath(appPath)
	wasRunning := false

	// Quit the app gracefully if it is running and auto-relaunch is enabled.
	// WailBrew must not quit itself in the middle of its own upgrade; the UI
	// offers a restart afterwards.
	isSelf := strings.EqualFold(caskToken(packageName), "wailbrew")
	if !isSelf && s.getAutoRelaunch != nil && s.getAutoRelaunch() && system.IsAppRunning(appName) {
		quitMsg := s.getBackendMsg("backend.quarantine.quitting", map[string]string{"name": appName})
		s.eventEmitter.Emit(progressEvent, quitMsg)

		if err := system.QuitAppGracefully(appName); err != nil {
			warnMsg := s.getBackendMsg("backend.quarantine.quitFailed", map[string]string{
				"name":  appName,
				"error": err.Error(),
			})
			s.eventEmitter.Emit(progressEvent, warnMsg)
			// Proceed with quarantine removal even if quit failed
		} else {
			wasRunning = true
		}
	}

	// Remove the quarantine attribute
	removeMsg := s.getBackendMsg("backend.quarantine.removing", map[string]string{"path": appPath})
	s.eventEmitter.Emit(progressEvent, removeMsg)

	if err := system.RemoveQuarantine(appPath); err != nil {
		warnMsg := s.getBackendMsg("backend.quarantine.removeFailed", map[string]string{
			"path":  appPath,
			"error": err.Error(),
		})
		s.eventEmitter.Emit(progressEvent, warnMsg)
		// Still try to relaunch even if xattr had issues (attribute may not have
		// been set at all, which xattr treats as a non-fatal error).
	} else {
		removedMsg := s.getBackendMsg("backend.quarantine.removed", map[string]string{"path": appPath})
		s.eventEmitter.Emit(progressEvent, removedMsg)
	}

	// Relaunch the app if it was running before the upgrade
	if wasRunning {
		relaunchMsg := s.getBackendMsg("backend.quarantine.relaunching", map[string]string{"name": appName})
		s.eventEmitter.Emit(progressEvent, relaunchMsg)

		if err := system.LaunchApp(appPath); err != nil {
			warnMsg := s.getBackendMsg("backend.quarantine.relaunchFailed", map[string]string{
				"name":  appName,
				"error": err.Error(),
			})
			s.eventEmitter.Emit(progressEvent, warnMsg)
		}
	}
}

// InstallBrewPackage installs a package with live progress updates. isCask
// should be true when the caller knows the target is a cask, so --cask is
// passed and Homebrew doesn't default to a same-named formula instead.
func (s *ActionsService) InstallBrewPackage(ctx context.Context, packageName string, isCask bool) string {
	return s.runInstall(ctx, packageName, BuildInstallArgs(packageName, isCask), installMessages, nil)
}

// installMessageKeys are the translation keys runInstall reports with.
type installMessageKeys struct {
	start, success, failed string
}

var (
	installMessages      = installMessageKeys{"backend.install.start", "backend.install.success", "backend.install.failed"}
	adoptMessages        = installMessageKeys{"backend.adopt.start", "backend.adopt.success", "backend.adopt.failed"}
	adoptReplaceMessages = installMessageKeys{"backend.adopt.replaceStart", "backend.adopt.success", "backend.adopt.failed"}
)

// AdoptBrewCask brings an app installed outside Homebrew under management of
// the given cask. It reuses the install events, so the UI shows the same live
// log. When --adopt refuses because the existing app differs from the cask,
// packageAdoptMismatch is emitted so the UI can offer to replace the app
// (replace=true, which runs --force instead).
func (s *ActionsService) AdoptBrewCask(ctx context.Context, token string, replace bool) string {
	messages := adoptMessages
	if replace {
		messages = adoptReplaceMessages
	}
	return s.runInstall(ctx, token, BuildAdoptArgs(token, replace), messages, func(stderr string) {
		// macOS refused to let brew touch the existing bundle. This is checked
		// first: a replace would fail the same way.
		if appPath, denied := AppManagementDeniedPath(stderr); denied {
			if payload, err := json.Marshal(map[string]string{"package": token, "app": appPath}); err == nil {
				s.eventEmitter.Emit("packageAppManagementRequired", string(payload))
			}
			return
		}
		if !replace && IsAdoptMismatchError(stderr) {
			if payload, err := json.Marshal(map[string]string{"package": token}); err == nil {
				s.eventEmitter.Emit("packageAdoptMismatch", string(payload))
			}
		}
	})
}

var appManagementDenied = regexp.MustCompile(`(?m): (/[^:\n]*?\.app)(?:/[^:\n]*)?: Operation not permitted$`)

// AppManagementDeniedPath reports whether brew failed because macOS' App
// Management protection blocked changes to an app bundle (e.g. `chgrp:
// /Applications/Keka.app/Contents/MacOS/Keka: Operation not permitted`), and
// returns that bundle's path.
func AppManagementDeniedPath(stderr string) (string, bool) {
	match := appManagementDenied.FindStringSubmatch(stderr)
	if match == nil {
		return "", false
	}
	return match[1], true
}

// diskAccessDeniedPaths extracts paths explicitly named in filesystem permission
// errors. Homebrew often emits only a generic Full Disk Access message; in that
// case leave the list empty rather than guessing which folder to authorize.
var diskAccessDeniedPath = regexp.MustCompile(`(?m)^[^:\r\n]+: (/[^\r\n]+): (?:Operation not permitted|Permission denied)\r?$`)

func diskAccessDeniedPaths(stderr string) []string {
	paths := []string{}
	seen := make(map[string]bool)
	for _, match := range diskAccessDeniedPath.FindAllStringSubmatch(stderr, -1) {
		path := match[1]
		if !seen[path] {
			paths = append(paths, path)
			seen[path] = true
		}
	}
	return paths
}

// IsAdoptMismatchError reports whether brew refused --adopt because the
// existing app bundle is not the version the cask would install.
func IsAdoptMismatchError(stderr string) bool {
	return strings.Contains(stderr, "is different from the one being installed")
}

// runInstall runs a brew install command with live progress events.
// onRunError is called with stderr when the command itself failed.
func (s *ActionsService) runInstall(ctx context.Context, packageName string, args []string, messages installMessageKeys, onRunError func(stderr string)) string {
	// Emit initial progress
	startMessage := s.getBackendMsg(messages.start, map[string]string{"name": packageName})
	s.eventEmitter.Emit("packageInstallProgress", startMessage)

	cmd, cancel := operationCommand(ctx, s.brewPath, args...)
	defer cancel()
	prompt := newPasswordPrompt(s.getBackendMsg, packageName)
	defer prompt.close()
	system.ApplyEnvironment(cmd, append(s.getBrewEnvFunc(), prompt.env()...))

	phase, stderrStr, err := runStreamingCommandLogged(s.logCallback, cmd,
		func(line string) {
			prompt.follow(line)
			s.eventEmitter.Emit("packageInstallProgress", fmt.Sprintf("📦 %s", line))
		},
		func(line string) { s.eventEmitter.Emit("packageInstallProgress", fmt.Sprintf("⚠️ %s", line)) },
	)

	switch phase {
	case phaseStdoutPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageInstallProgress", errorMsg)
		s.eventEmitter.Emit("packageInstallComplete", outcome(failed, errorMsg))
		return errorMsg
	case phaseStderrPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingErrorPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageInstallProgress", errorMsg)
		s.eventEmitter.Emit("packageInstallComplete", outcome(failed, errorMsg))
		return errorMsg
	case phaseStart:
		errorMsg := s.getBackendMsg("backend.errors.startingInstall", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageInstallProgress", errorMsg)
		s.eventEmitter.Emit("packageInstallComplete", outcome(failed, errorMsg))
		return errorMsg
	case phaseRun:
		if errors.Is(err, ErrCancelled) {
			return s.emitCancelled(packageName, "packageInstallProgress", "packageInstallComplete")
		}
		// Homebrew 6: install can be blocked because the package's tap is not
		// trusted. Surface a distinct event so the UI can offer to trust + retry.
		if IsUntrustedTapError(stderrStr) {
			tapName := ExtractUntrustedTap(stderrStr)
			if payload, jerr := json.Marshal(map[string]string{"package": packageName, "tap": tapName}); jerr == nil {
				s.eventEmitter.Emit("packageInstallTrustRequired", string(payload))
			}
		}
		if onRunError != nil {
			onRunError(stderrStr)
		}
		errorMsg := s.getBackendMsg(messages.failed, map[string]string{"name": packageName, "error": s.runErrorDetail(stderrStr, err)})
		s.eventEmitter.Emit("packageInstallProgress", errorMsg)
		s.eventEmitter.Emit("packageInstallComplete", outcome(failed, errorMsg))
		return errorMsg
	}

	// Success
	successMsg := s.getBackendMsg(messages.success, map[string]string{"name": packageName})
	s.eventEmitter.Emit("packageInstallProgress", successMsg)

	// Post-install: remove quarantine attribute for casks
	if s.isPackageCask(packageName) {
		s.postInstallCask(packageName, "packageInstallProgress")
	}

	s.eventEmitter.Emit("packageInstallComplete", outcome(completed, successMsg))
	return successMsg
}

// RemoveBrewPackage uninstalls a package with live progress updates. isCask
// comes from the caller, which knows the package type from the list it was
// picked from; casks get --cask so the token cannot resolve to a formula.
// When zap is true and the package is a cask, --zap is passed so Homebrew also
// removes leftover preferences, caches and support files.
// Homebrew refuses to uninstall a pinned package, so when unpin is true the pin
// is removed first and put back if the package then stays installed.
func (s *ActionsService) RemoveBrewPackage(ctx context.Context, packageName string, zap, isCask, unpin bool) string {
	// Emit initial progress
	startMessage := s.getBackendMsg("backend.uninstall.start", map[string]string{"name": packageName})
	s.eventEmitter.Emit("packageUninstallProgress", startMessage)

	run := func(args []string) (streamPhase, string, error) {
		cmd, cancel := operationCommand(ctx, s.brewPath, args...)
		defer cancel()
		prompt := newPasswordPrompt(s.getBackendMsg, packageName)
		defer prompt.close()
		system.ApplyEnvironment(cmd, append(s.getBrewEnvFunc(), prompt.env()...))

		return runStreamingCommandLogged(s.logCallback, cmd,
			func(line string) {
				prompt.follow(line)
				s.eventEmitter.Emit("packageUninstallProgress", fmt.Sprintf("🗑️ %s", line))
			},
			func(line string) { s.eventEmitter.Emit("packageUninstallProgress", fmt.Sprintf("⚠️ %s", line)) },
		)
	}

	force := false
	unpinned := false
	epoch := system.CancelEpoch()
	var (
		phase     streamPhase
		stderrStr string
		err       error
	)
	if unpin {
		s.eventEmitter.Emit("packageUninstallProgress", s.getBackendMsg("backend.uninstall.unpinning", map[string]string{"name": packageName}))
		phase, stderrStr, err = run(BuildUnpinArgs(packageName))
		// brew only warns when there was no pin; do not add one on failure then.
		unpinned = phase == phaseNone && !strings.Contains(stderrStr, " not pinned")
		if unpinned && system.CancelEpoch() != epoch {
			// Cancelled between the two steps: do not start the uninstall.
			phase, err = phaseRun, ErrCancelled
		}
	}
	for phase == phaseNone {
		phase, stderrStr, err = run(BuildUninstallArgs(packageName, zap, isCask, force))

		// Homebrew before 7.0.23 exits 0 although it skipped the pinned package.
		if phase == phaseNone && IsPinnedUninstallError(stderrStr) {
			phase, err = phaseRun, errPinned
		}

		// A leftover app in the Caskroom (from an earlier interrupted run) makes
		// Homebrew refuse to back the app up; retry once with --force.
		if phase == phaseRun && !force && isCask && !errors.Is(err, ErrCancelled) && s.isAppExistsError(stderrStr) {
			force = true
			s.eventEmitter.Emit("packageUninstallProgress", s.getBackendMsg("backend.uninstall.retryingWithForce", map[string]string{"name": packageName}))
			phase = phaseNone
			continue
		}
		break
	}

	// If brew still reports a pin, it was not the one removed above (a formula
	// and a cask can share a name), so there is nothing to restore.
	if unpinned && phase != phaseNone && !IsPinnedUninstallError(stderrStr) {
		s.restorePin(packageName)
	}

	switch phase {
	case phaseStdoutPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageUninstallProgress", errorMsg)
		s.eventEmitter.Emit("packageUninstallComplete", outcome(failed, errorMsg))
		return errorMsg
	case phaseStderrPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingErrorPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageUninstallProgress", errorMsg)
		s.eventEmitter.Emit("packageUninstallComplete", outcome(failed, errorMsg))
		return errorMsg
	case phaseStart:
		errorMsg := s.getBackendMsg("backend.errors.startingUninstall", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageUninstallProgress", errorMsg)
		s.eventEmitter.Emit("packageUninstallComplete", outcome(failed, errorMsg))
		return errorMsg
	case phaseRun:
		if errors.Is(err, ErrCancelled) {
			return s.emitCancelled(packageName, "packageUninstallProgress", "packageUninstallComplete")
		}
		errorMsg := s.getBackendMsg("backend.uninstall.failed", map[string]string{"name": packageName, "error": s.runErrorDetail(stderrStr, err)})
		s.eventEmitter.Emit("packageUninstallProgress", errorMsg)
		// Full Disk Access is a broader permission. Only mention it when
		// Homebrew explicitly requests it, never for a generic EPERM.
		if strings.Contains(stderrStr, "Unable to remove some files. Please enable Full Disk Access") {
			if payload, jsonErr := json.Marshal(struct {
				Package string   `json:"package"`
				Paths   []string `json:"paths"`
			}{packageName, diskAccessDeniedPaths(stderrStr)}); jsonErr == nil {
				s.eventEmitter.Emit("packageFullDiskAccessRequired", string(payload))
			}
		} else if appPath, denied := AppManagementDeniedPath(stderrStr); denied {
			if payload, jsonErr := json.Marshal(map[string]string{"package": packageName, "app": appPath}); jsonErr == nil {
				s.eventEmitter.Emit("packageAppManagementRequired", string(payload))
			}
		}
		s.eventEmitter.Emit("packageUninstallComplete", outcome(failed, errorMsg))
		return errorMsg
	}

	// Success
	successMsg := s.getBackendMsg("backend.uninstall.success", map[string]string{"name": packageName})
	s.eventEmitter.Emit("packageUninstallProgress", successMsg)
	s.eventEmitter.Emit("packageUninstallComplete", outcome(completed, successMsg))
	return successMsg
}

// restorePin pins a package again after its uninstall failed or was cancelled.
// It does not use the operation's context, which may already be done.
func (s *ActionsService) restorePin(packageName string) {
	ctx, cancel := context.WithTimeout(context.Background(), restorePinTimeout)
	defer cancel()
	cmd := system.CommandContext(ctx, s.brewPath, BuildPinArgs(packageName)...)
	system.ApplyEnvironment(cmd, s.getBrewEnvFunc())

	key, params := "backend.pin.success", map[string]string{"name": packageName}
	if output, err := system.CombinedOutput(cmd); err != nil {
		key = "backend.pin.failed"
		params["error"] = strings.TrimSpace(string(output))
		if params["error"] == "" {
			params["error"] = err.Error()
		}
	}
	s.eventEmitter.Emit("packageUninstallProgress", s.getBackendMsg(key, params))
}

// RunUpdateCommand executes the brew upgrade command and returns the result.
// isCask must come from the caller: probing brew by name is unreliable for
// tokens that also match a formula or a renamed formula.
func (s *ActionsService) RunUpdateCommand(ctx context.Context, packageName string, isCask, useForce bool) (finalMessage string, wailbrewUpdated bool, shouldRetry bool, status operationStatus) {
	args := BuildUpgradeArgs(packageName, isCask, s.getOutdatedFlag(), useForce)

	cmd, cancel := operationCommand(ctx, s.brewPath, args...)
	defer cancel()
	prompt := newPasswordPrompt(s.getBackendMsg, packageName)
	defer prompt.close()
	system.ApplyEnvironment(cmd, append(s.getBrewEnvFunc(), prompt.env()...))

	phase, stderrStr, err := runStreamingCommandLogged(s.logCallback, cmd,
		func(line string) {
			prompt.follow(line)
			s.eventEmitter.Emit("packageUpdateProgress", fmt.Sprintf("📦 %s", line))
		},
		func(line string) { s.eventEmitter.Emit("packageUpdateProgress", fmt.Sprintf("⚠️ %s", line)) },
	)

	switch phase {
	case phaseStdoutPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageUpdateProgress", errorMsg)
		return errorMsg, false, false, failed
	case phaseStderrPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingErrorPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageUpdateProgress", errorMsg)
		return errorMsg, false, false, failed
	case phaseStart:
		errorMsg := s.getBackendMsg("backend.errors.startingUpdate", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageUpdateProgress", errorMsg)
		return errorMsg, false, false, failed
	case phaseRun:
		if errors.Is(err, ErrCancelled) {
			finalMessage = s.cancelledMessage(packageName)
			s.eventEmitter.Emit("packageUpdateProgress", finalMessage)
			return finalMessage, false, false, cancelled
		}
		// Check if this is the "app already exists" error and we haven't tried --force yet
		if !useForce && isCask && s.isAppExistsError(stderrStr) {
			return "", false, true, failed
		}
		finalMessage = s.getBackendMsg("backend.update.failed", map[string]string{"name": packageName, "error": s.runErrorDetail(stderrStr, err)})
		s.eventEmitter.Emit("packageUpdateProgress", finalMessage)
		return finalMessage, false, false, failed
	}

	finalMessage = s.getBackendMsg("backend.update.success", map[string]string{"name": packageName})
	s.eventEmitter.Emit("packageUpdateProgress", finalMessage)

	// Post-upgrade: remove quarantine attribute for casks
	if isCask {
		s.postInstallCask(packageName, "packageUpdateProgress")
	}

	// Check if WailBrew itself was updated
	if strings.EqualFold(caskToken(packageName), "wailbrew") {
		wailbrewUpdated = true
	}

	return finalMessage, wailbrewUpdated, false, completed
}

// UpdateBrewPackage upgrades a package with live progress updates
func (s *ActionsService) UpdateBrewPackage(ctx context.Context, packageName string, isCask bool) string {
	// Emit initial progress
	startMessage := s.getBackendMsg("backend.update.start", map[string]string{"name": packageName})
	s.eventEmitter.Emit("packageUpdateProgress", startMessage)

	// Try normal upgrade first
	finalMessage, wailbrewUpdated, shouldRetry, status := s.RunUpdateCommand(ctx, packageName, isCask, false)

	// If update failed with "app already exists" error and it's a cask, retry with --force
	if shouldRetry && isCask {
		s.eventEmitter.Emit("packageUpdateProgress", s.getBackendMsg("backend.update.retryingWithForce", map[string]string{"name": packageName}))
		finalMessage, wailbrewUpdated, _, status = s.RunUpdateCommand(ctx, packageName, true, true)
	}

	// Signal completion
	s.eventEmitter.Emit("packageUpdateComplete", outcome(status, finalMessage))

	// If WailBrew was updated, emit event to show restart dialog
	if wailbrewUpdated {
		s.eventEmitter.Emit("wailbrewUpdated", "")
	}

	return finalMessage
}

// UpdateSelectedBrewPackages upgrades specific packages with live progress
// updates. Formulae and casks are upgraded in separate brew runs so casks can
// be passed with --cask; without it Homebrew resolves a token shared with a
// formula (or a renamed formula) to the formula.
func (s *ActionsService) UpdateSelectedBrewPackages(ctx context.Context, formulae, casks []string) string {
	// Validate brew installation first
	if err := s.validateFunc(); err != nil {
		msg := "❌ " + s.getBackendMsg("backend.errors.validation", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageUpdateProgress", msg)
		s.eventEmitter.Emit("packageUpdateComplete", outcome(failed, msg))
		return msg
	}

	total := len(formulae) + len(casks)
	if total == 0 {
		msg := s.getBackendMsg("backend.updateSelected.none", nil)
		s.eventEmitter.Emit("packageUpdateProgress", msg)
		s.eventEmitter.Emit("packageUpdateComplete", outcome(failed, msg))
		return msg
	}

	batches := []struct {
		names  []string
		isCask bool
	}{
		{formulae, false},
		{casks, true},
	}

	wailbrewUpdated := false
	var failures []string
	epoch := system.CancelEpoch()
	for _, batch := range batches {
		if len(batch.names) == 0 {
			continue
		}
		errMsg, aborted, updated, batchStatus := s.upgradeSelectedBatch(ctx, batch.names, batch.isCask)
		if system.CancelEpoch() != epoch {
			// The user cancelled: do not start the next batch.
			aborted = true
			batchStatus = cancelled
			if errMsg == "" {
				errMsg = s.getBackendMsg("backend.errors.cancelledOperation", nil)
			}
		}
		wailbrewUpdated = wailbrewUpdated || updated
		if aborted {
			s.eventEmitter.Emit("packageUpdateProgress", errMsg)
			s.eventEmitter.Emit("packageUpdateComplete", outcome(batchStatus, errMsg))
			return errMsg
		}
		if errMsg != "" {
			failures = append(failures, errMsg)
		}
	}

	var finalMessage string
	status := completed
	if len(failures) > 0 {
		status = failed
		finalMessage = strings.Join(failures, "\n")
	} else {
		finalMessage = s.getBackendMsg("backend.updateSelected.success", map[string]string{"count": strconv.Itoa(total)})
	}
	s.eventEmitter.Emit("packageUpdateProgress", finalMessage)

	// Signal completion
	s.eventEmitter.Emit("packageUpdateComplete", outcome(status, finalMessage))

	// If WailBrew was updated, emit event to show restart dialog
	if wailbrewUpdated {
		s.eventEmitter.Emit("wailbrewUpdated", "")
	}

	return finalMessage
}

// upgradeSelectedBatch runs a single brew upgrade for packages of one type.
// errMsg is empty on success. aborted reports that brew could not be started
// at all, so no further batch should run. Casks that fail because the app
// already exists are retried individually with --force.
func (s *ActionsService) upgradeSelectedBatch(ctx context.Context, names []string, isCask bool) (errMsg string, aborted bool, wailbrewUpdated bool, status operationStatus) {
	cmd, cancel := operationCommand(ctx, s.brewPath, BuildUpgradeSelectedArgs(names, isCask)...)
	defer cancel()
	prompt := newPasswordPrompt(s.getBackendMsg, "")
	defer prompt.close()
	system.ApplyEnvironment(cmd, append(s.getBrewEnvFunc(), prompt.env()...))

	var upgraded []string
	phase, stderrStr, err := runStreamingCommandLogged(s.logCallback, cmd,
		func(line string) {
			prompt.follow(line)
			s.eventEmitter.Emit("packageUpdateProgress", fmt.Sprintf("📦 %s", line))
			if detectWailbrewSelfUpdate(line) {
				wailbrewUpdated = true
			}
			if token := upgradedCask(line); token != "" {
				upgraded = append(upgraded, token)
			}
		},
		func(line string) { s.eventEmitter.Emit("packageUpdateProgress", fmt.Sprintf("⚠️ %s", line)) },
	)

	switch phase {
	case phaseStdoutPipe:
		return s.getBackendMsg("backend.errors.creatingPipe", map[string]string{"error": err.Error()}), true, wailbrewUpdated, failed
	case phaseStderrPipe:
		return s.getBackendMsg("backend.errors.creatingErrorPipe", map[string]string{"error": err.Error()}), true, wailbrewUpdated, failed
	case phaseStart:
		return s.getBackendMsg("backend.errors.startingUpdate", map[string]string{"error": err.Error()}), true, wailbrewUpdated, failed
	}
	if errors.Is(err, ErrCancelled) {
		return s.getBackendMsg("backend.errors.cancelledOperation", nil), true, wailbrewUpdated, cancelled
	}

	if isCask {
		// brew prints bare tokens; use the selected, possibly tap-qualified names.
		for _, name := range names {
			if slices.Contains(upgraded, caskToken(name)) {
				s.postInstallCask(name, "packageUpdateProgress")
			}
		}
	}
	if phase == phaseNone {
		return "", false, wailbrewUpdated, completed
	}

	detail, updated, status := s.recoverBulkUpgrade(ctx, stderrStr, err)
	wailbrewUpdated = wailbrewUpdated || updated
	switch status {
	case cancelled:
		return s.getBackendMsg("backend.errors.cancelledOperation", nil), true, wailbrewUpdated, cancelled
	case failed:
		return s.getBackendMsg("backend.updateSelected.failed", map[string]string{"error": detail}), false, wailbrewUpdated, failed
	}
	return "", false, wailbrewUpdated, completed
}

// caskUpgraded matches the line brew prints for every cask it has upgraded.
// Older versions end it with an exclamation mark.
var caskUpgraded = regexp.MustCompile(`(?:^|\s)(\S+) was successfully upgraded[.!]$`)

// upgradedCask returns the token of the cask a line of `brew upgrade` output
// reports as upgraded, or "". Formulae have no such line.
func upgradedCask(line string) string {
	if match := caskUpgraded.FindStringSubmatch(line); match != nil {
		return match[1]
	}
	return ""
}

// recoverBulkUpgrade handles a failed `brew upgrade` of several packages. Casks
// that failed because their app already exists are retried one by one with
// --force. The status is completed only if that resolved every failure (#597);
// otherwise detail explains what is left.
func (s *ActionsService) recoverBulkUpgrade(ctx context.Context, stderr string, err error) (detail string, wailbrewUpdated bool, status operationStatus) {
	var conflicts []string
	if s.isAppExistsError(stderr) {
		conflicts = s.extractFailed(stderr)
	}
	if len(conflicts) == 0 {
		return s.runErrorDetail(stderr, err), false, failed
	}

	s.eventEmitter.Emit("packageUpdateProgress", s.getBackendMsg("backend.update.retryingFailedCasks", map[string]string{"count": fmt.Sprintf("%d", len(conflicts))}))
	var stillFailed []string
	epoch := system.CancelEpoch()
	for _, pkg := range conflicts {
		if system.CancelEpoch() != epoch {
			return "", wailbrewUpdated, cancelled
		}
		s.eventEmitter.Emit("packageUpdateProgress", s.getBackendMsg("backend.update.retryingWithForce", map[string]string{"name": pkg}))
		_, updated, _, retryStatus := s.RunUpdateCommand(ctx, pkg, true, true)
		wailbrewUpdated = wailbrewUpdated || updated
		switch retryStatus {
		case cancelled:
			return "", wailbrewUpdated, cancelled
		case failed:
			stillFailed = append(stillFailed, pkg)
		}
	}

	var details []string
	if s.hasOtherErrors(stderr) {
		details = append(details, s.runErrorDetail(stderr, err))
	}
	if len(stillFailed) > 0 {
		details = append(details, strings.Join(stillFailed, ", "))
	}
	if len(details) > 0 {
		return strings.Join(details, "; "), wailbrewUpdated, failed
	}
	return "", wailbrewUpdated, completed
}

// hasOtherErrors reports whether brew failed for more than existing apps, which
// a retry with --force cannot resolve.
func (s *ActionsService) hasOtherErrors(stderr string) bool {
	for line := range strings.Lines(stderr) {
		// Older Homebrew versions put this heading above the individual errors.
		if strings.HasPrefix(line, "Error: ") && !strings.HasPrefix(line, "Error: Problems with multiple casks") && !s.isAppExistsError(line) {
			return true
		}
	}
	return false
}

// UpdateAllBrewPackages upgrades all outdated packages with live progress updates
func (s *ActionsService) UpdateAllBrewPackages(ctx context.Context, packageType string) string {
	// Emit initial progress
	startMessage := s.getBackendMsg("backend.updateAll.start", map[string]string{})
	s.eventEmitter.Emit("packageUpdateProgress", startMessage)

	// Build upgrade command respecting the user's Outdated Detection Mode setting
	upgradeArgs := BuildUpgradeAllArgs(s.getOutdatedFlag(), packageType)
	cmd, cancel := operationCommand(ctx, s.brewPath, upgradeArgs...)
	defer cancel()
	prompt := newPasswordPrompt(s.getBackendMsg, "")
	defer prompt.close()
	system.ApplyEnvironment(cmd, append(s.getBrewEnvFunc(), prompt.env()...))

	wailbrewUpdated := false
	var upgradedCasks []string

	phase, stderrStr, err := runStreamingCommandLogged(s.logCallback, cmd,
		func(line string) {
			prompt.follow(line)
			s.eventEmitter.Emit("packageUpdateProgress", fmt.Sprintf("📦 %s", line))
			if detectWailbrewSelfUpdate(line) {
				wailbrewUpdated = true
			}
			if token := upgradedCask(line); token != "" {
				upgradedCasks = append(upgradedCasks, token)
			}
		},
		func(line string) { s.eventEmitter.Emit("packageUpdateProgress", fmt.Sprintf("⚠️ %s", line)) },
	)

	switch phase {
	case phaseStdoutPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageUpdateProgress", errorMsg)
		s.eventEmitter.Emit("packageUpdateComplete", outcome(failed, errorMsg))
		return errorMsg
	case phaseStderrPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingErrorPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageUpdateProgress", errorMsg)
		s.eventEmitter.Emit("packageUpdateComplete", outcome(failed, errorMsg))
		return errorMsg
	case phaseStart:
		errorMsg := s.getBackendMsg("backend.errors.startingUpdateAll", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("packageUpdateProgress", errorMsg)
		s.eventEmitter.Emit("packageUpdateComplete", outcome(failed, errorMsg))
		return errorMsg
	}

	status, detail := statusFor(err), ""
	if status != cancelled {
		for _, token := range upgradedCasks {
			s.postInstallCask(token, "packageUpdateProgress")
		}
	}
	if status == failed {
		var updated bool
		detail, updated, status = s.recoverBulkUpgrade(ctx, stderrStr, err)
		wailbrewUpdated = wailbrewUpdated || updated
	}

	var finalMessage string
	switch status {
	case cancelled:
		finalMessage = s.getBackendMsg("backend.errors.cancelledOperation", map[string]string{})
	case failed:
		finalMessage = s.getBackendMsg("backend.updateAll.failed", map[string]string{"error": detail})
	default:
		finalMessage = s.getBackendMsg("backend.updateAll.success", map[string]string{})
	}
	s.eventEmitter.Emit("packageUpdateProgress", finalMessage)

	// Signal completion
	s.eventEmitter.Emit("packageUpdateComplete", outcome(status, finalMessage))

	// If WailBrew was updated, emit event to show restart dialog
	if wailbrewUpdated {
		s.eventEmitter.Emit("wailbrewUpdated", "")
	}

	return finalMessage
}

// cancelledMessage is the result of an operation the user aborted. It is not
// a failure, so it carries no error detail and does not start with ❌.
func (s *ActionsService) cancelledMessage(name string) string {
	return s.getBackendMsg("backend.cancelled", map[string]string{"name": name})
}

// emitCancelled reports an aborted operation on its progress and complete
// events and returns the message.
func (s *ActionsService) emitCancelled(name, progressEvent, completeEvent string) string {
	msg := s.cancelledMessage(name)
	s.eventEmitter.Emit(progressEvent, msg)
	s.eventEmitter.Emit(completeEvent, outcome(cancelled, msg))
	return msg
}

// runErrorDetail explains a failed brew run. Known causes, such as a cancelled
// or refused admin password prompt, otherwise only show up as "exit status 1"
// (#597).
func (s *ActionsService) runErrorDetail(stderr string, err error) string {
	if errors.Is(err, ErrCancelled) {
		return s.getBackendMsg("backend.errors.cancelled", nil)
	}
	if IsAdminPasswordError(stderr) {
		return s.getBackendMsg("backend.errors.adminPasswordMissing", nil)
	}
	if IsPinnedUninstallError(stderr) {
		return s.getBackendMsg("backend.errors.pinned", nil)
	}
	if attestationRejected.MatchString(stderr) {
		return s.getBackendMsg("backend.errors.attestationRejected", nil)
	}
	// Without a mirror this is an ordinary network failure.
	if manifestDownloadFailed.MatchString(stderr) && envValue(s.getBrewEnvFunc(), "HOMEBREW_BOTTLE_DOMAIN") != "" {
		return s.getBackendMsg("backend.errors.mirrorManifestMissing", nil)
	}
	return err.Error()
}

// restorePinTimeout bounds `brew pin`, which only writes a symlink.
const restorePinTimeout = 30 * time.Second

var errPinned = errors.New("package is pinned")

var pinnedUninstall = regexp.MustCompile(`(?m)^Error: \S+ is pinned\. You must unpin it to uninstall\.`)

// IsPinnedUninstallError reports whether brew refused to uninstall a package
// because it is pinned.
func IsPinnedUninstallError(stderr string) bool {
	return pinnedUninstall.MatchString(stderr)
}

// Homebrew 7.0.23 and later verify the build provenance of every homebrew/core
// bottle, using the bottle's manifest. 7.0.24 also verifies bottles of other
// taps, which must have an attestation only if the tap's attestations.json
// says so.
var (
	// attestationRejected matches a bottle whose provenance is missing or invalid.
	attestationRejected = regexp.MustCompile(`(?m)The bottle for \S+ has (?:no|an invalid) build provenance attestation\.`)
	// manifestDownloadFailed matches a manifest that neither the configured
	// mirror nor GitHub Packages, Homebrew's fallback, could deliver.
	manifestDownloadFailed = regexp.MustCompile(`(?m)^Download failed: \S+/manifests/\S+`)
)

// IsAdminPasswordError reports whether sudo gave up because no (correct)
// password was entered in the askpass dialog.
func IsAdminPasswordError(stderr string) bool {
	lower := strings.ToLower(stderr)
	return strings.Contains(lower, "no password was provided") ||
		strings.Contains(lower, "incorrect password attempt") ||
		strings.Contains(lower, "a password is required") ||
		strings.Contains(lower, "a terminal is required to read the password")
}
