package brew

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"WailBrew/backend/system"
)

// untrustedTapRe matches an "owner/repo" tap token in Homebrew trust error output.
var untrustedTapRe = regexp.MustCompile(`[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+`)

// untrustedTapNameRe matches the tap Homebrew names in its refusal, as in
// "Error: Refusing to load cask a/b/c from untrusted tap a/b."
var untrustedTapNameRe = regexp.MustCompile(`(?i)untrusted tap ([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)`)

// trustErrorLines returns the "Error:" lines of brew output that blame tap
// trust. Homebrew 6 prints a general "Warning: The following taps are not
// trusted" block on every command while any untrusted tap exists, so only an
// error line says the operation itself was blocked by trust.
func trustErrorLines(output string) []string {
	var lines []string
	for _, line := range strings.Split(output, "\n") {
		trimmed := strings.TrimSpace(line)
		lower := strings.ToLower(trimmed)
		// Diagnostics may carry a prefix such as "exit status 1: Error: …".
		if !strings.Contains(lower, "error:") {
			continue
		}
		if strings.Contains(lower, "untrusted") ||
			strings.Contains(lower, "not trusted") ||
			strings.Contains(lower, "brew trust") ||
			strings.Contains(lower, "tap trust") {
			lines = append(lines, trimmed)
		}
	}
	return lines
}

// IsUntrustedTapError reports whether brew output indicates the operation was
// blocked because a (non-official) tap is not trusted. Homebrew 6 requires
// explicit tap trust before loading/installing from third-party taps.
func IsUntrustedTapError(output string) bool {
	return len(trustErrorLines(output)) > 0
}

// IsBrokenRubyStateError reports whether brew output indicates Homebrew's own
// Ruby library is in an inconsistent state (e.g. a partial `brew update` left
// core and the homebrew-cask tap out of sync), rather than a WailBrew bug.
// These surface as Ruby NameErrors like "uninitialized constant Cask::CaskLoader".
func IsBrokenRubyStateError(output string) bool {
	lower := strings.ToLower(output)
	return strings.Contains(lower, "uninitialized constant") ||
		strings.Contains(lower, "please report this issue")
}

// BrokenRubyStateRemedy is the actionable hint to show alongside a broken-Ruby-state
// error, since the fix lives in the user's Homebrew installation, not in WailBrew.
const BrokenRubyStateRemedy = "This looks like a broken Homebrew installation rather than a WailBrew issue. " +
	"Try running `brew update-reset && brew update` in Terminal, then `brew doctor`."

// ExtractUntrustedTap makes a best-effort attempt to pull the "owner/repo" tap
// token out of a Homebrew trust error message. Returns "" if none is found.
// Taps listed only in the general untrusted-taps warning are ignored.
func ExtractUntrustedTap(output string) string {
	lines := trustErrorLines(output)
	for _, line := range lines {
		if m := untrustedTapNameRe.FindStringSubmatch(line); m != nil {
			return strings.TrimRight(m[1], ".")
		}
	}
	for _, line := range lines {
		if match := untrustedTapRe.FindString(line); match != "" {
			return strings.TrimRight(match, ".")
		}
	}
	return ""
}

// TapService provides tap/untap repository functionality
type TapService struct {
	onUntap        func(string)
	brewPath       string
	getBrewEnvFunc func() []string
	getBackendMsg  func(string, map[string]string) string
	eventEmitter   EventEmitter
	logCallback    func(string)
}

// NewTapService creates a new tap service
func NewTapService(
	brewPath string,
	getBrewEnvFunc func() []string,
	getBackendMsg func(string, map[string]string) string,
	eventEmitter EventEmitter,
	logCallback func(string),
) *TapService {
	return &TapService{
		brewPath:       brewPath,
		getBrewEnvFunc: getBrewEnvFunc,
		getBackendMsg:  getBackendMsg,
		eventEmitter:   eventEmitter,
		logCallback:    logCallback,
	}
}

// TapBrewRepository taps a repository with live progress updates.
// repositoryURL is optional; when provided it is passed as the second argument to brew tap.
func (s *TapService) TapBrewRepository(ctx context.Context, repositoryName, repositoryURL string) string {
	// Emit initial progress
	startMessage := s.getBackendMsg("backend.tap.start", map[string]string{"name": repositoryName})
	s.eventEmitter.Emit("repositoryTapProgress", startMessage)

	cmd, cancel := operationCommand(ctx, s.brewPath, BuildTapArgs(repositoryName, repositoryURL)...)
	defer cancel()
	system.ApplyEnvironment(cmd, s.getBrewEnvFunc())

	phase, stderrStr, err := runStreamingCommandLogged(s.logCallback, cmd,
		func(line string) { s.eventEmitter.Emit("repositoryTapProgress", fmt.Sprintf("📦 %s", line)) },
		func(line string) { s.eventEmitter.Emit("repositoryTapProgress", fmt.Sprintf("⚠️ %s", line)) },
	)

	switch phase {
	case phaseStdoutPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("repositoryTapProgress", errorMsg)
		s.eventEmitter.Emit("repositoryTapComplete", errorMsg)
		return errorMsg
	case phaseStderrPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingErrorPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("repositoryTapProgress", errorMsg)
		s.eventEmitter.Emit("repositoryTapComplete", errorMsg)
		return errorMsg
	case phaseStart:
		errorMsg := s.getBackendMsg("backend.errors.startingTap", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("repositoryTapProgress", errorMsg)
		s.eventEmitter.Emit("repositoryTapComplete", errorMsg)
		return errorMsg
	case phaseRun:
		if errors.Is(err, ErrCancelled) {
			msg := s.getBackendMsg("backend.cancelled", map[string]string{"name": repositoryName})
			s.eventEmitter.Emit("repositoryTapProgress", msg)
			s.eventEmitter.Emit("repositoryTapComplete", msg)
			return msg
		}
		// Homebrew 6: tap may be blocked because it is not trusted. Surface a
		// distinct event so the UI can ask the user to trust it and retry.
		if IsUntrustedTapError(stderrStr) {
			tapName := ExtractUntrustedTap(stderrStr)
			if tapName == "" {
				tapName = repositoryName
			}
			s.eventEmitter.Emit("repositoryTapTrustRequired", tapName)
		}
		errorMsg := s.getBackendMsg("backend.tap.failed", map[string]string{"name": repositoryName, "error": err.Error()})
		s.eventEmitter.Emit("repositoryTapProgress", errorMsg)
		s.eventEmitter.Emit("repositoryTapComplete", errorMsg)
		return errorMsg
	}

	// Success
	successMsg := s.getBackendMsg("backend.tap.success", map[string]string{"name": repositoryName})
	s.eventEmitter.Emit("repositoryTapProgress", successMsg)
	s.eventEmitter.Emit("repositoryTapComplete", successMsg)
	return successMsg
}

// UntapBrewRepository untaps a repository with live progress updates
func (s *TapService) UntapBrewRepository(ctx context.Context, repositoryName string) string {
	// Emit initial progress
	startMessage := s.getBackendMsg("backend.untap.start", map[string]string{"name": repositoryName})
	s.eventEmitter.Emit("repositoryUntapProgress", startMessage)

	cmd, cancel := operationCommand(ctx, s.brewPath, BuildUntapArgs(repositoryName)...)
	defer cancel()
	system.ApplyEnvironment(cmd, s.getBrewEnvFunc())

	phase, _, err := runStreamingCommandLogged(s.logCallback, cmd,
		func(line string) { s.eventEmitter.Emit("repositoryUntapProgress", fmt.Sprintf("🗑️ %s", line)) },
		func(line string) { s.eventEmitter.Emit("repositoryUntapProgress", fmt.Sprintf("⚠️ %s", line)) },
	)

	switch phase {
	case phaseStdoutPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("repositoryUntapProgress", errorMsg)
		s.eventEmitter.Emit("repositoryUntapComplete", errorMsg)
		return errorMsg
	case phaseStderrPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingErrorPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("repositoryUntapProgress", errorMsg)
		s.eventEmitter.Emit("repositoryUntapComplete", errorMsg)
		return errorMsg
	case phaseStart:
		errorMsg := s.getBackendMsg("backend.errors.startingUntap", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("repositoryUntapProgress", errorMsg)
		s.eventEmitter.Emit("repositoryUntapComplete", errorMsg)
		return errorMsg
	case phaseRun:
		errorMsg := s.getBackendMsg("backend.untap.failed", map[string]string{"name": repositoryName, "error": err.Error()})
		s.eventEmitter.Emit("repositoryUntapProgress", errorMsg)
		s.eventEmitter.Emit("repositoryUntapComplete", errorMsg)
		return errorMsg
	}

	// Success
	// The completion listener immediately refreshes the package lists.
	if s.onUntap != nil {
		s.onUntap(repositoryName)
	}
	successMsg := s.getBackendMsg("backend.untap.success", map[string]string{"name": repositoryName})
	s.eventEmitter.Emit("repositoryUntapProgress", successMsg)
	s.eventEmitter.Emit("repositoryUntapComplete", successMsg)
	return successMsg
}

// TrustBrewTap trusts a (non-official) tap so Homebrew 6 will load and install
// from it. Streams progress via the "repositoryTrustProgress" event. The
// error is set when trusting failed, so callers do not retry blindly (#597).
func (s *TapService) TrustBrewTap(ctx context.Context, tapName string) (string, error) {
	return s.setTapTrust(ctx, tapName, true)
}

// UntrustBrewTap revokes trust in a tap, so Homebrew hides its packages again.
// Progress is streamed on the same events as TrustBrewTap.
func (s *TapService) UntrustBrewTap(ctx context.Context, tapName string) (string, error) {
	return s.setTapTrust(ctx, tapName, false)
}

func (s *TapService) setTapTrust(ctx context.Context, tapName string, trust bool) (string, error) {
	msgKey := "backend.trust"
	args := BuildTrustArgs(tapName)
	if !trust {
		msgKey = "backend.untrust"
		args = BuildUntrustArgs(tapName)
	}
	startMessage := s.getBackendMsg(msgKey+".start", map[string]string{"name": tapName})
	s.eventEmitter.Emit("repositoryTrustProgress", startMessage)

	cmd, cancel := operationCommand(ctx, s.brewPath, args...)
	defer cancel()
	system.ApplyEnvironment(cmd, s.getBrewEnvFunc())

	phase, _, err := runStreamingCommandLogged(s.logCallback, cmd,
		func(line string) { s.eventEmitter.Emit("repositoryTrustProgress", fmt.Sprintf("🔐 %s", line)) },
		func(line string) { s.eventEmitter.Emit("repositoryTrustProgress", fmt.Sprintf("⚠️ %s", line)) },
	)

	switch phase {
	case phaseStdoutPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("repositoryTrustProgress", errorMsg)
		s.eventEmitter.Emit("repositoryTrustComplete", errorMsg)
		return errorMsg, errors.New(errorMsg)
	case phaseStderrPipe:
		errorMsg := s.getBackendMsg("backend.errors.creatingErrorPipe", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("repositoryTrustProgress", errorMsg)
		s.eventEmitter.Emit("repositoryTrustComplete", errorMsg)
		return errorMsg, errors.New(errorMsg)
	case phaseStart:
		errorMsg := s.getBackendMsg("backend.errors.startingTrust", map[string]string{"error": err.Error()})
		s.eventEmitter.Emit("repositoryTrustProgress", errorMsg)
		s.eventEmitter.Emit("repositoryTrustComplete", errorMsg)
		return errorMsg, errors.New(errorMsg)
	case phaseRun:
		errorMsg := s.getBackendMsg(msgKey+".failed", map[string]string{"name": tapName, "error": err.Error()})
		s.eventEmitter.Emit("repositoryTrustProgress", errorMsg)
		s.eventEmitter.Emit("repositoryTrustComplete", errorMsg)
		return errorMsg, errors.New(errorMsg)
	}

	successMsg := s.getBackendMsg(msgKey+".success", map[string]string{"name": tapName})
	s.eventEmitter.Emit("repositoryTrustProgress", successMsg)
	s.eventEmitter.Emit("repositoryTrustComplete", successMsg)
	return successMsg, nil
}
