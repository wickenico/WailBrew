package system

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// runAskpass runs the real helper with an osascript that returns the dialog's
// text and title instead of showing it.
func runAskpass(t *testing.T, osascript string, env ...string) (string, error) {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "osascript"), []byte("#!/bin/sh\n"+osascript+"\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	m := NewManager()
	if err := m.Setup(); err != nil {
		t.Fatal(err)
	}
	defer m.Cleanup()
	cmd := exec.Command(m.GetPath())
	cmd.Env = append([]string{"PATH=" + dir + ":/usr/bin:/bin"}, env...)
	output, err := cmd.Output()
	return string(output), err
}

func TestAskpassTexts(t *testing.T) {
	const echo = `printf '%s|%s' "$3" "$2"`
	file := filepath.Join(t.TempDir(), "prompt.txt")
	if err := os.WriteFile(file, []byte(`Passwort für „zoom" & $(touch x)`), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name string
		env  []string
		want string
	}{
		{"operation", []string{AskpassTitleEnv + "=Titel", AskpassTextEnv + "=Allgemein", AskpassFileEnv + "=" + file}, `Titel|Passwort für „zoom" & $(touch x)`},
		{"no file", []string{AskpassTitleEnv + "=Titel", AskpassTextEnv + "=Allgemein", AskpassFileEnv + "=" + file + ".gone"}, "Titel|Allgemein"},
		{"no texts", nil, "Administrator Password Required|Homebrew needs administrator privileges"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, err := runAskpass(t, echo, tc.env...)
			if err != nil || !strings.HasPrefix(got, tc.want) {
				t.Errorf("dialog = %q, %v, want %q", got, err, tc.want)
			}
		})
	}
}

func TestAskpassCancelled(t *testing.T) {
	if got, err := runAskpass(t, "exit 0"); err == nil {
		t.Errorf("an empty answer must fail, got %q", got)
	}
}
