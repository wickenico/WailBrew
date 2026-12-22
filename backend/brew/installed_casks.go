package brew

import (
	"encoding/json"
	"path/filepath"
	"strings"
)

type installedCask struct {
	Desc        string            `json:"desc"`
	Token       string            `json:"token"`
	FullToken   string            `json:"full_token"`
	Installed   json.RawMessage   `json:"installed"`
	Pinned      bool              `json:"pinned"`
	AutoUpdates bool              `json:"auto_updates"`
	Artifacts   []json.RawMessage `json:"artifacts"`
}

func loadInstalledCasks(executor commandRunner) ([]installedCask, error) {
	output, err := loadInstalledInfo(executor, "--cask")
	if err != nil && !isPartialResult(err) {
		return nil, err
	}
	var result struct {
		Casks []installedCask `json:"casks"`
	}
	if jsonErr := json.Unmarshal(output, &result); jsonErr != nil {
		return nil, jsonErr
	}
	// err is nil or a partialResultError: the casks brew could load, plus
	// the diagnostic for the rest.
	return result.Casks, err
}

func caskToken(name string) string {
	if i := strings.LastIndexByte(name, '/'); i >= 0 {
		return name[i+1:]
	}
	return name
}

// appBundle returns the first declared .app target, not a guessed application
// name. A relative filename is resolved against the configured app directory
// by the caller. Other artifact types deliberately have no app icon.
func (c installedCask) appBundle() string {
	for _, raw := range c.Artifacts {
		var artifact struct {
			App    []json.RawMessage `json:"app"`
			Target string            `json:"target"`
		}
		if json.Unmarshal(raw, &artifact) != nil || len(artifact.App) == 0 {
			continue
		}
		var name string
		if json.Unmarshal(artifact.App[0], &name) != nil {
			continue
		}
		target := artifact.Target
		// Some Homebrew versions include target options in the app array.
		if len(artifact.App) > 1 {
			var options struct {
				Target string `json:"target"`
			}
			if json.Unmarshal(artifact.App[1], &options) == nil && options.Target != "" {
				target = options.Target
			}
		}
		if target != "" {
			name = target
		}
		if filepath.Ext(name) == ".app" && (filepath.IsAbs(name) || filepath.Base(name) == name) {
			return name
		}
	}
	return ""
}
