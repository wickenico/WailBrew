//go:build darwin
// +build darwin

package system

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// CaskIconDataURL loads the icon declared by an installed .app bundle and
// converts it to a browser-friendly, compact PNG data URL.
func CaskIconDataURL(appPath string) (string, error) {
	resourcesDir := filepath.Join(appPath, "Contents", "Resources")
	iconName := ""
	infoPath := filepath.Join(appPath, "Contents", "Info")
	if out, err := OutputTimeout(shortCmdTimeout, "/usr/bin/defaults", "read", infoPath, "CFBundleIconFile"); err == nil {
		iconName = strings.TrimSpace(string(out))
	}

	var iconPath string
	if iconName != "" {
		if filepath.Ext(iconName) == "" {
			iconName += ".icns"
		}
		iconPath = filepath.Join(resourcesDir, filepath.Base(iconName))
		if _, err := os.Stat(iconPath); err != nil {
			iconPath = ""
		}
	}
	if iconPath == "" {
		matches, err := filepath.Glob(filepath.Join(resourcesDir, "*.icns"))
		if err != nil || len(matches) == 0 {
			return "", fmt.Errorf("no app icon found in %s", resourcesDir)
		}
		iconPath = matches[0]
	}

	tmp, err := os.CreateTemp("", "wailbrew-cask-icon-*.png")
	if err != nil {
		return "", fmt.Errorf("create icon temp file: %w", err)
	}
	tmpPath := tmp.Name()
	_ = tmp.Close()
	defer func() {
		_ = os.Remove(tmpPath)
	}()

	if output, err := CombinedOutputTimeout(shortCmdTimeout, "/usr/bin/sips", "-s", "format", "png", "-Z", "128", iconPath, "--out", tmpPath); err != nil {
		return "", fmt.Errorf("convert app icon: %w (%s)", err, strings.TrimSpace(string(output)))
	}
	png, err := os.ReadFile(tmpPath)
	if err != nil {
		return "", fmt.Errorf("read converted app icon: %w", err)
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(png), nil
}

// caskInfoV2 is the minimal shape of `brew info --cask --json=v2` output that we
// care about: the top-level "casks" array, and within each cask its "token" and
// "artifacts" list.
type caskInfoV2 struct {
	Casks []struct {
		Token     string        `json:"token"`
		Artifacts []interface{} `json:"artifacts"`
	} `json:"casks"`
}

// ResolveCaskAppPath runs `brew info --cask --json=v2 <caskName>` and inspects
// the artifacts field to find the installed .app path.
//
//   - If an "app" artifact is found, appPath is the full path (e.g.
//     /Applications/Firefox.app) and isPkg is false.
//   - If only "pkg" artifacts are found, appPath is "" and isPkg is true; the
//     caller should skip quarantine removal and emit an informational message.
//   - On any other failure, err is non-nil.
//
// Homebrew reports the full path as the artifact's target, including a custom
// app directory or a renamed bundle. The appDir argument is only the directory
// to prepend when there is just a bare filename; pass "" to default to
// /Applications.
func ResolveCaskAppPath(brewPath, caskName, appDir string) (appPath string, isPkg bool, err error) {
	if appDir == "" {
		appDir = "/Applications"
	}

	out, err := OutputTimeout(brewInfoTimeout, brewPath, "info", "--cask", "--json=v2", caskName)
	if err != nil {
		return "", false, fmt.Errorf("brew info failed for %s: %w", caskName, err)
	}

	return parseCaskArtifacts(out, appDir)
}

// parseCaskArtifacts parses the raw JSON from `brew info --cask --json=v2` and
// extracts the first .app path (or detects pkg-only installs).
// Separated from ResolveCaskAppPath to allow unit testing without shelling out.
func parseCaskArtifacts(jsonBytes []byte, appDir string) (appPath string, isPkg bool, err error) {
	// Trim any leading non-JSON warnings Homebrew may emit
	start := bytes.IndexByte(jsonBytes, '{')
	if start == -1 {
		return "", false, fmt.Errorf("no JSON found in brew info output")
	}
	jsonBytes = jsonBytes[start:]

	var info caskInfoV2
	if err := json.Unmarshal(jsonBytes, &info); err != nil {
		return "", false, fmt.Errorf("failed to parse brew info JSON: %w", err)
	}

	if len(info.Casks) == 0 {
		return "", false, fmt.Errorf("no cask data in brew info output")
	}

	cask := info.Casks[0]
	hasPkg := false

	// Artifacts is a heterogeneous array. Each element is either:
	//   - a string (name of an artifact type with no targets)
	//   - an object like {"app": ["Name.app"]} or {"pkg": ["installer.pkg"]}
	for _, raw := range cask.Artifacts {
		obj, ok := raw.(map[string]interface{})
		if !ok {
			continue
		}

		// Check for "app" key
		if appList, ok := obj["app"]; ok {
			if arr, ok := appList.([]interface{}); ok && len(arr) > 0 {
				name, _ := arr[0].(string)
				if target := appArtifactTarget(obj, arr); target != "" {
					name = target
				}
				if name != "" {
					// The artifact may be a bare filename or an absolute path
					if filepath.IsAbs(name) {
						return name, false, nil
					}
					return filepath.Join(appDir, name), false, nil
				}
			}
		}

		// Check for "pkg" key
		if _, ok := obj["pkg"]; ok {
			hasPkg = true
		}
	}

	if hasPkg {
		return "", true, nil
	}

	return "", false, fmt.Errorf("no app or pkg artifact found for cask %s", cask.Token)
}

// appArtifactTarget returns where an app artifact is installed, if the cask
// info says so. Some Homebrew versions put the target inside the app array.
func appArtifactTarget(artifact map[string]interface{}, app []interface{}) string {
	if target, _ := artifact["target"].(string); target != "" {
		return target
	}
	if len(app) > 1 {
		if options, ok := app[1].(map[string]interface{}); ok {
			target, _ := options["target"].(string)
			return target
		}
	}
	return ""
}

// AppNameFromPath returns the process name to use with pgrep / AppleScript
// given a full .app bundle path like /Applications/Firefox.app → "Firefox".
func AppNameFromPath(appPath string) string {
	base := appPath
	if idx := strings.LastIndex(base, "/"); idx != -1 {
		base = base[idx+1:]
	}
	base = strings.TrimSuffix(base, ".app")
	return base
}

// IsAppRunning returns true if a process named exactly appName is currently
// running. Uses pgrep -x which matches the full process name exactly.
func IsAppRunning(appName string) bool {
	err := RunTimeout(shortCmdTimeout, "pgrep", "-x", appName)
	return err == nil
}

// QuitAppGracefully asks the named application to quit via AppleScript, then
// polls until the process exits or quitWait expires. An app that is still open
// then is left alone and reported as an error: it may be asking whether to save
// unsaved changes, and killing it would lose them.
func QuitAppGracefully(appName string) error {
	script := fmt.Sprintf(`tell application "%s" to quit`, appName)
	// Ignore osascript errors — the app may not support AppleScript quit but
	// pgrep will tell us the truth about whether it exited.
	_ = RunTimeout(quitScriptTimeout, "osascript", "-e", script)

	deadline := time.Now().Add(quitWait)
	for time.Now().Before(deadline) {
		if !IsAppRunning(appName) {
			return nil
		}
		time.Sleep(min(500*time.Millisecond, quitWait))
	}

	return errAppStillOpen
}

// errAppStillOpen is returned when an app did not quit in time.
var errAppStillOpen = errors.New("the app is still open; quit and reopen it to use the new version")

// quitWait is how long QuitAppGracefully waits for the app to exit. A variable
// so tests need not wait.
var quitWait = 10 * time.Second

// RemoveQuarantine removes the com.apple.quarantine extended attribute
// recursively from appPath using xattr(1).
func RemoveQuarantine(appPath string) error {
	out, err := CombinedOutputTimeout(xattrTimeout, "xattr", "-r", "-d", "com.apple.quarantine", appPath)
	if err != nil {
		// xattr exits non-zero if the attribute wasn't set — treat that as success
		if strings.Contains(string(out), "No such xattr") ||
			strings.Contains(string(out), "attribute not found") {
			return nil
		}
		return fmt.Errorf("xattr failed for %s: %w (output: %s)", appPath, err, string(out))
	}
	return nil
}

// LaunchApp opens the .app bundle at appPath using the open(1) command.
func LaunchApp(appPath string) error {
	if err := StartDetached(Command("open", appPath)); err != nil {
		return fmt.Errorf("open %s failed: %w", appPath, err)
	}
	return nil
}

// Upper bounds for the helper commands used around cask installs, so a wedged
// tool can never leave a process behind.
const (
	shortCmdTimeout   = 10 * time.Second
	quitScriptTimeout = 15 * time.Second
	xattrTimeout      = 2 * time.Minute
	brewInfoTimeout   = 2 * time.Minute
)
