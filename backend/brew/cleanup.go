package brew

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"WailBrew/backend/system"
)

// cleanupEstimateTimeout bounds the dry run behind the "can be freed" figure.
const cleanupEstimateTimeout = 2 * time.Minute

var cleanupEstimate = regexp.MustCompile(`would free approximately ([\d.]+\s*(?:MB|GB|KB|B))`)

// GetBrewCleanupDryRun returns how much disk space `brew cleanup` would free.
func (s *serviceImpl) GetBrewCleanupDryRun() (string, error) {
	output, err := s.executor.RunNoCacheWithTimeout(cleanupEstimateTimeout, "cleanup", "--dry-run")
	// Don't discard output on error — brew cleanup --dry-run often exits non-zero
	// due to warnings but still produces valid output with the summary line.
	if err != nil && len(output) == 0 {
		return "", fmt.Errorf("failed to run brew cleanup --dry-run: %w", err)
	}
	if match := cleanupEstimate.FindStringSubmatch(string(output)); match != nil {
		return match[1], nil
	}
	return "0B", nil
}

// RunBrewCleanupDryRun lists what `brew cleanup` would delete.
func (s *serviceImpl) RunBrewCleanupDryRun(ctx context.Context) string {
	return s.runCleanupCommand(ctx, "cleanup", "--dry-run")
}

// RunBrewCleanup deletes old versions and stale downloads.
func (s *serviceImpl) RunBrewCleanup(ctx context.Context) string {
	// Cleanup can change installed versions and cached files, even on failure.
	defer s.executor.ClearCache()
	return s.runCleanupCommand(ctx, "cleanup")
}

// RunBrewAutoremoveDryRun lists the formulae `brew autoremove` would uninstall
// (dependencies that nothing requires anymore) without removing anything.
func (s *serviceImpl) RunBrewAutoremoveDryRun(ctx context.Context) string {
	return s.runCleanupCommand(ctx, "autoremove", "--dry-run")
}

// RunBrewAutoremove uninstalls formulae that were only installed as
// dependencies and are no longer needed.
func (s *serviceImpl) RunBrewAutoremove(ctx context.Context) string {
	// Autoremove changes the installed set, even when it fails part-way.
	defer s.executor.ClearCache()
	return s.runCleanupCommand(ctx, "autoremove")
}

// runCleanupCommand runs one brew command and streams its output as
// cleanupProgress events. It returns the outcome with the closing message.
func (s *serviceImpl) runCleanupCommand(ctx context.Context, args ...string) string {
	cmd, cancel := operationCommand(ctx, s.brewPath, args...)
	defer cancel()
	system.ApplyEnvironment(cmd, s.getBrewEnvFunc())

	printed := false
	emit := func(line string) {
		printed = true
		s.eventEmitter.Emit("cleanupProgress", line)
	}
	_, stderr, err := runStreamingCommandLogged(s.logFunc, cmd,
		emit,
		func(line string) { s.eventEmitter.Emit("cleanupProgress", "⚠️ "+line) },
	)

	status := statusFor(err)
	params := map[string]string{"command": "brew " + strings.Join(args, " ")}
	var msg string
	switch {
	case errors.Is(err, ErrCancelled):
		msg = s.getBackendMsg("backend.errors.cancelledOperation", nil)
	case err != nil:
		params["error"] = s.actionsService.runErrorDetail(stderr, err)
		msg = s.getBackendMsg("backend.cleanup.failed", params)
	case !printed:
		msg = s.getBackendMsg("backend.cleanup.nothing", params)
	default:
		msg = s.getBackendMsg("backend.cleanup.success", params)
	}
	return outcome(status, msg)
}
