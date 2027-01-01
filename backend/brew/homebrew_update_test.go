package brew

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

// newHomebrewCheckout creates a Homebrew repository on main with a release
// 7.0.2, a release 7.0.10 after it, and one unreleased commit on origin/main.
func newHomebrewCheckout(t *testing.T) (service *serviceImpl, git func(args ...string)) {
	t.Helper()
	dir := t.TempDir()
	repo := filepath.Join(dir, "homebrew")
	git = func(args ...string) {
		t.Helper()
		args = append([]string{"-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"}, args...)
		if out, err := exec.Command("git", args...).CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}
	if err := os.Mkdir(repo, 0o755); err != nil {
		t.Fatal(err)
	}
	git("init", "-q", "-b", "main")
	for _, tag := range []string{"7.0.2", "7.0.10"} {
		git("commit", "-q", "--allow-empty", "-m", tag)
		git("tag", "-a", tag, "-m", tag)
	}
	git("commit", "-q", "--allow-empty", "-m", "unreleased")
	git("tag", "8.0.0-beta") // not a release
	git("update-ref", "refs/remotes/origin/main", "main")
	git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main")

	brew := filepath.Join(dir, "brew")
	script := "#!/bin/sh\ncase $1 in --repository) echo '" + repo + "';; --version) echo 'Homebrew 7.0.x';; esac\n"
	if err := os.WriteFile(brew, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	return &serviceImpl{executor: NewExecutor(brew, nil, nil), getBrewEnvFunc: func() []string { return nil }}, git
}

func TestCheckHomebrewUpdate(t *testing.T) {
	tests := []struct {
		name       string
		checkout   []string
		upToDate   bool
		wantLatest string
	}{
		{"newest release", []string{"checkout", "-q", "-B", "stable", "7.0.10"}, true, ""},
		{"older release", []string{"checkout", "-q", "-B", "stable", "7.0.2"}, false, "7.0.10"},
		{"newest release without a branch", []string{"checkout", "-q", "--detach", "7.0.10"}, true, ""},
		{"current development version", []string{"checkout", "-q", "main"}, true, ""},
		{"outdated development version", []string{"reset", "-q", "--hard", "7.0.10"}, false, "8.0.0-beta"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			service, git := newHomebrewCheckout(t)
			git(tt.checkout...)

			result, err := service.CheckHomebrewUpdate()
			if err != nil {
				t.Fatal(err)
			}
			if result["isUpToDate"] != tt.upToDate {
				t.Errorf("isUpToDate = %v, want %v (%v)", result["isUpToDate"], tt.upToDate, result)
			}
			if !tt.upToDate && result["latestVersion"] != tt.wantLatest {
				t.Errorf("latestVersion = %v, want %v", result["latestVersion"], tt.wantLatest)
			}
		})
	}
}
