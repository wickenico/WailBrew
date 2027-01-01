package system

import (
	"fmt"
	"os"
)

// Environment variables that carry the dialog texts to the askpass helper.
// Homebrew filters its environment, but keeps variables named HOMEBREW_*.
const (
	// AskpassTitleEnv is the title of the dialog.
	AskpassTitleEnv = "HOMEBREW_WAILBREW_ASKPASS_TITLE"
	// AskpassTextEnv is the general text, used when AskpassFileEnv has none.
	AskpassTextEnv = "HOMEBREW_WAILBREW_ASKPASS_TEXT"
	// AskpassFileEnv is the path of a file with the text for one operation.
	AskpassFileEnv = "HOMEBREW_WAILBREW_ASKPASS_FILE"
)

// AskpassScript is the SUDO_ASKPASS helper that shows one native password
// dialog. sudo -A always authenticates the user running WailBrew, so no user
// name is asked for. The dialog gives up after two minutes so a prompt that is
// hidden behind other windows cannot block an install forever. A cancelled,
// timed-out or empty prompt exits 1, which sudo reports as "no password was
// provided" (see brew.IsAdminPasswordError). The texts are passed as arguments,
// never as AppleScript code, because they contain package names.
const AskpassScript = `#!/bin/bash
# Askpass helper for GUI sudo password prompts.
# Must print the password to stdout and exit 0, or exit 1 on failure.

title="${` + AskpassTitleEnv + `:-Administrator Password Required}"
text=""
if [ -r "$` + AskpassFileEnv + `" ]; then
    text=$(cat "$` + AskpassFileEnv + `")
fi
if [ -z "$text" ]; then
    text="${` + AskpassTextEnv + `:-Homebrew needs administrator privileges to continue. Please enter your password:}"
fi

password=$(osascript - "$text" "$title" <<'EOF'
on run argv
    try
        set answer to display dialog (item 1 of argv) default answer "" with icon caution with title (item 2 of argv) with hidden answer giving up after 120
        if gave up of answer then return ""
        return text returned of answer
    on error
        return ""
    end try
end run
EOF
)

if [ -z "$password" ]; then
    exit 1
fi

echo -n "$password"
`

// Manager handles askpass helper script creation and cleanup
type Manager struct {
	askpassPath string
}

// NewManager creates a new askpass manager
func NewManager() *Manager {
	return &Manager{}
}

// Setup creates the askpass helper script for GUI sudo prompts
func (m *Manager) Setup() error {
	askpassPath := fmt.Sprintf("%s/wailbrew-askpass-%d.sh", os.TempDir(), os.Getpid())

	if err := os.WriteFile(askpassPath, []byte(AskpassScript), 0700); err != nil {
		return fmt.Errorf("failed to create askpass helper: %w", err)
	}

	m.askpassPath = askpassPath
	return nil
}

// Cleanup removes the askpass helper script
func (m *Manager) Cleanup() {
	if m.askpassPath != "" {
		_ = os.Remove(m.askpassPath)
		m.askpassPath = ""
	}
}

// GetPath returns the path to the askpass helper script
func (m *Manager) GetPath() string {
	return m.askpassPath
}
