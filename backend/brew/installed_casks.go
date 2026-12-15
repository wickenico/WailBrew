package brew

import (
	"encoding/json"
	"strings"
)

type installedCask struct {
	Artifacts []struct {
		App    json.RawMessage `json:"app"`
		Target string          `json:"target"`
	} `json:"artifacts"`
	Desc        string          `json:"desc"`
	Token       string          `json:"token"`
	FullToken   string          `json:"full_token"`
	Installed   json.RawMessage `json:"installed"`
	Pinned      bool            `json:"pinned"`
	AutoUpdates bool            `json:"auto_updates"`
}

// Use the installed artifact target, which also handles renamed and non-English bundles.
func (c installedCask) appPath() string {
	for _, artifact := range c.Artifacts {
		if len(artifact.App) > 0 && strings.HasSuffix(artifact.Target, ".app") {
			return artifact.Target
		}
	}
	return ""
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
