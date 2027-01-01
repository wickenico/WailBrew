package brew

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"WailBrew/backend/system"
)

func TestPasswordPromptFollowsThePackage(t *testing.T) {
	p := newPasswordPrompt(func(_ string, params map[string]string) string { return params["name"] }, "")
	read := func() string {
		content, err := os.ReadFile(p.path)
		if err != nil {
			t.Fatal(err)
		}
		return string(content)
	}
	for _, tc := range []struct{ line, want string }{
		{"==> Upgrading 2 outdated packages:", ""},
		{"==> Upgrading firefox", "firefox"},
		{"==> Downloading https://example.com/zoom.pkg", "firefox"},
		{"==> Running installer for zoom with `sudo` (which may request your password)...", "zoom"},
		{"==> Uninstalling Cask user/tap/tool", "user/tap/tool"},
		{"Installing jq", "jq"},
	} {
		p.follow(tc.line)
		if got := read(); got != tc.want {
			t.Errorf("after %q the prompt names %q, want %q", tc.line, got, tc.want)
		}
	}
	p.close()
	if _, err := os.Stat(p.path); !os.IsNotExist(err) {
		t.Errorf("the prompt file was not removed: %v", err)
	}
}

// The dialog appears while brew runs, so the file must name the package then.
func TestInstallNamesThePackageInThePasswordPrompt(t *testing.T) {
	dir := t.TempDir()
	brewPath := filepath.Join(dir, "brew")
	script := "#!/bin/sh\necho \"prompt: $(cat \"$" + system.AskpassFileEnv + "\")\"\n"
	if err := os.WriteFile(brewPath, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	s, emitter := newCleanupTestService(brewPath)
	actions := s.actionsService
	actions.brewPath, actions.eventEmitter = brewPath, emitter
	actions.isPackageCask = func(string) bool { return false }
	actions.getBackendMsg = func(key string, params map[string]string) string { return key + " " + params["name"] }
	actions.runInstall(t.Context(), "zoom", []string{"install", "zoom"}, installMessageKeys{}, func(string) {})
	if log := strings.Join(emitter.data("packageInstallProgress"), "\n"); !strings.Contains(log, "prompt: backend.askpass.messageFor zoom") {
		t.Errorf("progress = %q", log)
	}
}
