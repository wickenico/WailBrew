package brew

import (
	"os"
	"regexp"

	"WailBrew/backend/system"
)

// currentPackage matches the lines brew prints when it starts to work on a
// package, e.g. "==> Upgrading firefox" or "==> Running installer for zoom
// with `sudo` (which may request your password)...". Summaries such as
// "==> Upgrading 2 outdated packages:" do not match.
var currentPackage = regexp.MustCompile("^(?:==> )?(?:(?:Installing|Upgrading|Reinstalling|Uninstalling)(?: Cask)? (\\S+)|Running installer for (\\S+) with `sudo`.*)$")

// passwordPrompt is the text of the administrator password dialog of one
// operation. It names the package brew is working on, which changes during an
// upgrade of several packages. The askpass helper reads it from a file,
// because the environment of a running command cannot be changed.
type passwordPrompt struct {
	path          string
	getBackendMsg func(string, map[string]string) string
}

// newPasswordPrompt creates the prompt of an operation on packageName, or on
// packages that are only known once brew names them (""). close must be called
// after the command has finished. Without a file the dialog falls back to its
// general text, so failing to create one is not an error.
func newPasswordPrompt(getBackendMsg func(string, map[string]string) string, packageName string) *passwordPrompt {
	p := &passwordPrompt{getBackendMsg: getBackendMsg}
	file, err := os.CreateTemp("", "wailbrew-askpass-*.txt")
	if err != nil {
		return p
	}
	p.path = file.Name()
	_ = file.Close()
	p.setPackage(packageName)
	return p
}

func (p *passwordPrompt) setPackage(name string) {
	if p.path == "" || name == "" {
		return
	}
	text := p.getBackendMsg("backend.askpass.messageFor", map[string]string{"name": name})
	_ = os.WriteFile(p.path, []byte(text), 0o600)
}

// follow updates the prompt when a line of output names the next package.
func (p *passwordPrompt) follow(line string) {
	if match := currentPackage.FindStringSubmatch(line); match != nil {
		p.setPackage(match[1] + match[2])
	}
}

// env returns the environment that points the askpass helper to this prompt.
func (p *passwordPrompt) env() []string {
	if p.path == "" {
		return nil
	}
	return []string{system.AskpassFileEnv + "=" + p.path}
}

func (p *passwordPrompt) close() {
	if p.path != "" {
		_ = os.Remove(p.path)
	}
}
