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

// IsUntrustedTapError reports whether brew output indicates the operation was
// blocked because a (non-official) tap is not trusted. Homebrew 6 requires
// explicit tap trust before loading/installing from third-party taps.
func IsUntrustedTapError(output string) bool {
	lower := strings.ToLower(output)
	return strings.Contains(lower, "not trusted") ||
		strings.Contains(lower, "untrusted tap") ||
		strings.Contains(lower, "untrusted formula") ||
		strings.Contains(lower, "untrusted cask") ||
		strings.Contains(lower, "brew trust") ||
		strings.Contains(lower, "require tap trust") ||
		strings.Contains(lower, "tap trust")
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
func ExtractUntrustedTap(output string) string {
	for _, line := range strings.Split(output, "\n") {
		lower := strings.ToLower(line)
		if !strings.Contains(lower, "trust") {
			continue
		}
		if match := untrustedTapRe.FindString(line); match != "" {
			// Ignore obvious false positives like file paths.
			if !strings.HasPrefix(match, "/") {
				return match
			}
		}
	}
	return ""
}

// TapService provides tap/untap repository functionality
type TapService struct {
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

	cmd := system.Command(s.brewPath, BuildTapArgs(repositoryName, repositoryURL)...)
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

	cmd := system.Command(s.brewPath, BuildUntapArgs(repositoryName)...)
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
	successMsg := s.getBackendMsg("backend.untap.success", map[string]string{"name": repositoryName})
	s.eventEmitter.Emit("repositoryUntapProgress", successMsg)
	s.eventEmitter.Emit("repositoryUntapComplete", successMsg)
	return successMsg
}

// TrustBrewTap trusts a (non-official) tap so Homebrew 6 will load and install
// from it. Streams progress via the "repositoryTrustProgress" event. The
// error is set when trusting failed, so callers do not retry blindly (#597).
func (s *TapService) TrustBrewTap(ctx context.Context, tapName string) (string, error) {
	return s.setTapTrust(tapName, true)
}

// UntrustBrewTap revokes trust in a tap, so Homebrew hides its packages again.
// Progress is streamed on the same events as TrustBrewTap.
func (s *TapService) UntrustBrewTap(ctx context.Context, tapName string) (string, error) {
	return s.setTapTrust(tapName, false)
}

func (s *TapService) setTapTrust(tapName string, trust bool) (string, error) {
	msgKey := "backend.trust"
	args := BuildTrustArgs(tapName)
	if !trust {
		msgKey = "backend.untrust"
		args = BuildUntrustArgs(tapName)
	}
	startMessage := s.getBackendMsg(msgKey+".start", map[string]string{"name": tapName})
	s.eventEmitter.Emit("repositoryTrustProgress", startMessage)

	cmd := system.Command(s.brewPath, args...)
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
