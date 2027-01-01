package brew

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"

	"WailBrew/backend/system"
)

// Brewfile entry kinds WailBrew understands. Other `brew bundle` kinds
// (vscode, go, cargo, …) are passed through to brew bundle untouched and only
// counted in the preview.
const (
	BrewfileTap     = "tap"
	BrewfileFormula = "brew"
	BrewfileCask    = "cask"
	BrewfileMas     = "mas"
)

// Brewfile entry states in the preview.
const (
	BrewfileInstalled = "installed"
	BrewfileMissing   = "missing"
	// BrewfileUnknown is used for Mac App Store apps: WailBrew does not ask
	// mas what is installed, brew bundle checks that itself.
	BrewfileUnknown = "unknown"
)

// maxBrewfileSize guards the preview against picking a huge unrelated file.
const maxBrewfileSize = 1 << 20

// BrewfileEntry is one tap, formula, cask or Mac App Store app in a Brewfile.
type BrewfileEntry struct {
	Kind   string `json:"kind"`
	Name   string `json:"name"`
	Status string `json:"status"`
	// MasID is the App Store id of a mas entry.
	MasID string `json:"masId,omitempty"`
}

// BrewfilePreview is what importing a Brewfile would do, shown before the
// user confirms.
type BrewfilePreview struct {
	Path    string          `json:"path"`
	Entries []BrewfileEntry `json:"entries"`
	// OtherLines are entries of kinds WailBrew does not list (vscode, go,
	// cargo, …). brew bundle still installs them.
	OtherLines []string `json:"otherLines"`
	// MasAvailable reports whether the mas CLI is installed. Without it,
	// brew bundle cannot install the Mac App Store entries.
	MasAvailable bool `json:"masAvailable"`
}

var (
	brewfileEntryPattern = regexp.MustCompile(`^([a-z_]+)\s*\(?\s*["']([^"']+)["']`)
	brewfileMasIDPattern = regexp.MustCompile(`\bid:\s*(\d+)`)
)

// ParseBrewfile reads the entries of a Brewfile. Brewfiles are Ruby, but the
// lines `brew bundle dump` writes (and nearly all hand-written ones) have the
// form `kind "name", options`; that is what is recognised here.
func ParseBrewfile(content string) (entries []BrewfileEntry, otherLines []string) {
	for _, raw := range strings.Split(content, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		match := brewfileEntryPattern.FindStringSubmatch(line)
		if match == nil {
			otherLines = append(otherLines, line)
			continue
		}
		kind, name := match[1], strings.TrimSpace(match[2])
		switch kind {
		case BrewfileTap, BrewfileFormula, BrewfileCask:
			entries = append(entries, BrewfileEntry{Kind: kind, Name: name})
		case BrewfileMas:
			entry := BrewfileEntry{Kind: kind, Name: name}
			if id := brewfileMasIDPattern.FindStringSubmatch(line); id != nil {
				entry.MasID = id[1]
			}
			entries = append(entries, entry)
		default:
			otherLines = append(otherLines, line)
		}
	}
	return entries, otherLines
}

// installedNames holds what is installed right now, by kind.
type installedNames struct {
	formulae, casks, taps map[string]bool
}

// shortName strips a tap prefix: "hashicorp/tap/terraform" → "terraform".
func shortName(name string) string {
	if i := strings.LastIndex(name, "/"); i >= 0 {
		return name[i+1:]
	}
	return name
}

// nameSet reads one name per line (brew list -1, brew tap). Lines with
// spaces are warnings or notes, not names.
func nameSet(output []byte) map[string]bool {
	set := map[string]bool{}
	for _, line := range strings.Split(string(output), "\n") {
		name := strings.TrimSpace(line)
		if name == "" || strings.ContainsAny(name, " \t") {
			continue
		}
		set[strings.ToLower(name)] = true
	}
	return set
}

// markInstalled fills in each entry's status.
func markInstalled(entries []BrewfileEntry, installed installedNames) {
	for i := range entries {
		entry := &entries[i]
		name := strings.ToLower(entry.Name)
		var found bool
		switch entry.Kind {
		case BrewfileTap:
			found = installed.taps[name]
		case BrewfileFormula:
			found = installed.formulae[name] || installed.formulae[shortName(name)]
		case BrewfileCask:
			found = installed.casks[name] || installed.casks[shortName(name)]
		default:
			entry.Status = BrewfileUnknown
			continue
		}
		if found {
			entry.Status = BrewfileInstalled
		} else {
			entry.Status = BrewfileMissing
		}
	}
}

// brewfileRunner is the part of Executor the preview needs.
type brewfileRunner interface {
	RunNoCacheStdoutOnly(args ...string) ([]byte, error)
}

// PreviewBrewfile parses the Brewfile at path and compares it with what is
// installed. Lists that fail to load leave their entries marked missing;
// brew bundle skips what is already there anyway.
func PreviewBrewfile(runner brewfileRunner, path string) (*BrewfilePreview, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, fmt.Errorf("cannot read Brewfile: %w", err)
	}
	if info.IsDir() {
		return nil, fmt.Errorf("%s is a folder, not a Brewfile", path)
	}
	if info.Size() > maxBrewfileSize {
		return nil, fmt.Errorf("%s is too large to be a Brewfile", path)
	}
	content, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("cannot read Brewfile: %w", err)
	}

	entries, otherLines := ParseBrewfile(string(content))
	if len(entries) == 0 && len(otherLines) == 0 {
		return nil, fmt.Errorf("%s contains no Brewfile entries", path)
	}

	installed := installedNames{formulae: map[string]bool{}, casks: map[string]bool{}, taps: map[string]bool{}}
	if out, err := runner.RunNoCacheStdoutOnly("list", "--formula", "-1"); err == nil {
		installed.formulae = nameSet(out)
	}
	if out, err := runner.RunNoCacheStdoutOnly("list", "--cask", "-1"); err == nil {
		installed.casks = nameSet(out)
	}
	if out, err := runner.RunNoCacheStdoutOnly("tap"); err == nil {
		installed.taps = nameSet(out)
	}
	markInstalled(entries, installed)

	return &BrewfilePreview{
		Path:         path,
		Entries:      entries,
		OtherLines:   otherLines,
		MasAvailable: installed.formulae["mas"] || masOnPath(),
	}, nil
}

// masOnPath finds a mas CLI that was not installed with Homebrew.
func masOnPath() bool {
	_, err := exec.LookPath("mas")
	return err == nil
}

// ImportBrewfile runs `brew bundle install` for the Brewfile at filePath and
// streams its output as brewfileImportProgress events, ending with
// brewfileImportComplete. cleanup also uninstalls anything that is not listed.
func (s *ActionsService) ImportBrewfile(ctx context.Context, filePath string, cleanup bool) string {
	return s.installBundle(ctx, filePath, filepath.Base(filePath), cleanup, brewfileMessages)
}

// RestoreSnapshot installs everything listed in the snapshot at filePath, with
// the same events as ImportBrewfile. cleanup also uninstalls anything that is
// not listed, matching the machine to the snapshot exactly.
func (s *ActionsService) RestoreSnapshot(ctx context.Context, filePath string, cleanup bool) string {
	return s.installBundle(ctx, filePath, snapshotName(filepath.Base(filePath)), cleanup, snapshotMessages)
}

var (
	brewfileMessages = installMessageKeys{"backend.brewfile.start", "backend.brewfile.success", "backend.brewfile.failed"}
	snapshotMessages = installMessageKeys{"snapshots.restoring", "snapshots.restoreSuccess", "snapshots.restoreFailed"}
)

// failBundle ends a bundle install that could not run or failed.
func (s *ActionsService) failBundle(name, detail string, messages installMessageKeys) string {
	msg := s.getBackendMsg(messages.failed, map[string]string{"name": name, "error": detail})
	s.eventEmitter.Emit("brewfileImportProgress", msg)
	s.eventEmitter.Emit("brewfileImportComplete", outcome(failed, msg))
	return outcome(failed, msg)
}

func (s *ActionsService) installBundle(ctx context.Context, filePath, name string, cleanup bool, messages installMessageKeys) string {
	start := s.getBackendMsg(messages.start, map[string]string{"name": name})
	s.eventEmitter.Emit("brewfileImportProgress", start)

	if err := s.validateFunc(); err != nil {
		return s.failBundle(name, err.Error(), messages)
	}

	// system.CommandContext puts brew in its own process group, so a timeout,
	// the cancel button and app quit also stop the children it spawns.
	ctx, cancel := context.WithTimeout(ctx, bundleInstallTimeout)
	defer cancel()
	cmd := system.CommandContext(ctx, s.brewPath, BuildBundleInstallArgs(filePath, cleanup)...)
	prompt := newPasswordPrompt(s.getBackendMsg, "")
	defer prompt.close()
	system.ApplyEnvironment(cmd, append(s.getBrewEnvFunc(), prompt.env()...))

	_, stderrText, err := runStreamingCommandLogged(s.logCallback, cmd,
		func(line string) {
			prompt.follow(line)
			s.eventEmitter.Emit("brewfileImportProgress", line)
		},
		func(line string) { s.eventEmitter.Emit("brewfileImportProgress", "⚠️ "+line) },
	)
	if errors.Is(err, ErrCancelled) {
		msg := s.cancelledMessage(name)
		s.eventEmitter.Emit("brewfileImportProgress", msg)
		s.eventEmitter.Emit("brewfileImportComplete", outcome(cancelled, msg))
		return outcome(cancelled, msg)
	}
	if err != nil {
		return s.failBundle(name, s.runErrorDetail(stderrText, err), messages)
	}

	msg := s.getBackendMsg(messages.success, map[string]string{"name": name})
	s.eventEmitter.Emit("brewfileImportProgress", msg)
	s.eventEmitter.Emit("brewfileImportComplete", outcome(completed, msg))
	return outcome(completed, msg)
}
