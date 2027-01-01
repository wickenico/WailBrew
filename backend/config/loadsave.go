package config

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sync"
)

// historyFile is stored next to the configuration and moves with it.
const historyFile = "history.json"

// Serializes configuration I/O and relocation within this process.
var storageMu sync.Mutex

// Config holds application configuration
type Config struct {
	BrewPath           string `json:"brewPath"`            // Homebrew binary path (e.g., "/opt/homebrew/bin/brew")
	GitRemote          string `json:"gitRemote,omitempty"` // Preserve legacy settings without applying them.
	BottleDomain       string `json:"bottleDomain"`
	OutdatedFlag       string `json:"outdatedFlag"`       // "none", "greedy", or "greedy-auto-updates"
	CaskAppDir         string `json:"caskAppDir"`         // Custom directory for cask applications (e.g., "/Applications/3rd-party")
	CustomCaskOpts     string `json:"customCaskOpts"`     // Additional cask options (e.g., "--fontdir=/Library/Fonts --qlplugindir=~/Library/QuickLook")
	CustomOutdatedArgs string `json:"customOutdatedArgs"` // Additional outdated command arguments (e.g., "--verbose --formula")
	Proxy              string `json:"proxy"`              // Global proxy setting (e.g., "http://127.0.0.1:7890" or "http://user:pass@127.0.0.1:7890")
	LandingTab         string `json:"landingTab"`         // Tab to focus on startup (default: "installed")
	NoQuarantine       bool   `json:"noQuarantine"`       // Remove com.apple.quarantine xattr after cask install/upgrade via xattr(1).
	// Note: does NOT use the deprecated --no-quarantine Homebrew flag (deprecated Sep 2025,
	// see https://github.com/orgs/Homebrew/discussions/6537).
	AutoRelaunch bool `json:"autoRelaunch"` // Quit the running app before upgrade and relaunch after quarantine removal

	AutoCleanupAfterUpgrade bool `json:"autoCleanupAfterUpgrade"` // Run `brew cleanup` automatically after an upgrade

	UninstallCaskWithZap bool `json:"uninstallCaskWithZap"` // Pass --zap when uninstalling a cask, removing leftover preferences/caches

	KeepInMenuBar bool `json:"keepInMenuBar,omitempty"` // Closing the window keeps WailBrew running in the macOS menu bar

	Notifications NotificationSettings `json:"notifications"`

	Favorites          []string `json:"favorites,omitempty"`          // Names of formulae/casks marked as favorites
	SortFavoritesToTop bool     `json:"sortFavoritesToTop,omitempty"` // Pin favorited packages to the top of package tables

	// Window geometry — persisted across launches so the window opens where it
	// was last left. Zero values mean "not yet captured" and the app falls back
	// to its built-in defaults.
	WindowWidth     int  `json:"windowWidth,omitempty"`
	WindowHeight    int  `json:"windowHeight,omitempty"`
	WindowX         int  `json:"windowX,omitempty"`
	WindowY         int  `json:"windowY,omitempty"`
	WindowMaximized bool `json:"windowMaximized,omitempty"`

	loadErr      error
	resolvedPath string // internal: remembers which file was loaded so Save() writes back to the same location
}

// NotificationSettings selects the macOS notifications WailBrew sends while
// its window is not in front.
type NotificationSettings struct {
	Enabled  bool `json:"enabled"`  // Off until the user turns it on, because macOS then asks for permission
	Updates  bool `json:"updates"`  // A background check found new package updates
	Finished bool `json:"finished"` // An install, update or removal has finished
	Failed   bool `json:"failed"`   // An install, update or removal has failed
}

// New returns the configuration of a fresh install.
func New() *Config {
	return &Config{
		AutoRelaunch:  true,
		Notifications: NotificationSettings{Updates: true, Finished: true, Failed: true},
	}
}

// GetConfigPath resolves the config file path using a cascading lookup:
//  1. $WAILBREW_CONFIG_FILE          — explicit override
//  2. The location selected in Settings (stored separately in the OS config directory)
//  3. $XDG_CONFIG_HOME/wailbrew/config.json  — XDG-compliant (defaults to ~/.config)
//  4. ~/.wailbrew/config.json        — legacy path, backward-compatible
//
// Explicit overrides and the saved selection win even before the file exists.
// Otherwise the first existing XDG or legacy config wins.
// When no config exists yet, the XDG path is returned as the default for new installs.
func GetConfigPath() (string, error) {
	if p := os.Getenv("WAILBREW_CONFIG_FILE"); p != "" {
		return p, nil
	}
	if p, err := savedConfigPath(); err != nil || p != "" {
		return p, err
	}

	xdgHome := os.Getenv("XDG_CONFIG_HOME")
	if xdgHome == "" {
		homeDir, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		xdgHome = filepath.Join(homeDir, ".config")
	}
	xdgPath := filepath.Join(xdgHome, "wailbrew", "config.json")

	homeDir, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	legacyPath := filepath.Join(homeDir, ".wailbrew", "config.json")

	// Return whichever existing file is found first
	for _, p := range []string{xdgPath, legacyPath} {
		if _, err := os.Lstat(p); err == nil {
			return p, nil
		} else if !os.IsNotExist(err) {
			return "", err
		}
	}

	// No config found — default to XDG for new installs
	return xdgPath, nil
}

// GetSnapshotsDir resolves the directory where WailBrew stores Brewfile
// snapshots, alongside the resolved config file (e.g.
// ~/.config/wailbrew/snapshots).
func GetSnapshotsDir() (string, error) {
	configPath, err := GetConfigPath()
	if err != nil {
		return "", err
	}
	return filepath.Join(filepath.Dir(configPath), "snapshots"), nil
}

// GetHistoryPath resolves the file with the history of installed packages,
// alongside the resolved config file.
func GetHistoryPath() (string, error) {
	configPath, err := GetConfigPath()
	if err != nil {
		return "", err
	}
	return filepath.Join(filepath.Dir(configPath), historyFile), nil
}

// ResolvedPath returns the config file path that was determined during Load.
// Falls back to GetConfigPath if Load has not been called yet.
func (c *Config) ResolvedPath() (string, error) {
	storageMu.Lock()
	defer storageMu.Unlock()
	return c.resolvedConfigPath()
}

func (c *Config) resolvedConfigPath() (string, error) {
	if c.resolvedPath != "" {
		return c.resolvedPath, nil
	}
	return GetConfigPath()
}

// Load publishes only a complete configuration. A failed read blocks every
// writer, including window geometry persistence, until a successful load or reset.
func (c *Config) Load() error {
	storageMu.Lock()
	defer storageMu.Unlock()
	path, err := GetConfigPath()
	if err != nil {
		c.loadErr = err
		return err
	}
	next := New()
	next.resolvedPath = path
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		// A dangling symlink is not a fresh install.
		if _, statErr := os.Lstat(path); os.IsNotExist(statErr) {
			err = nil
		}
	} else if err == nil {
		if err = json.Unmarshal(data, &next); err == nil && next == nil {
			err = fmt.Errorf("expected a configuration object")
		}
	}
	if err != nil {
		c.loadErr = fmt.Errorf("cannot load %s: %w", path, err)
		return c.loadErr
	}
	*c = *next
	return nil
}

func (c *Config) LoadError() error {
	storageMu.Lock()
	defer storageMu.Unlock()
	return c.loadErr
}

func (c *Config) snapshot() Config {
	next := *c
	next.Favorites = slices.Clone(c.Favorites)
	return next
}

func (c *Config) Snapshot() Config {
	storageMu.Lock()
	defer storageMu.Unlock()
	return c.snapshot()
}

// Update commits a private copy only after persistence succeeds. The callback
// runs under storageMu and must not call other configuration methods.
func (c *Config) Update(change func(*Config)) error {
	storageMu.Lock()
	defer storageMu.Unlock()
	if c.loadErr != nil {
		return c.loadErr
	}
	next := c.snapshot()
	change(&next)
	if err := next.save(); err != nil {
		return err
	}
	*c = next
	return nil
}

// Reset is only called after the user confirms clearing the configuration.
func (c *Config) Reset() error {
	storageMu.Lock()
	defer storageMu.Unlock()
	path, err := c.resolvedConfigPath()
	if err != nil {
		return err
	}
	if info, statErr := os.Lstat(path); statErr == nil && info.IsDir() {
		return fmt.Errorf("configuration path is a directory: %s", path)
	}
	if err = os.Remove(path); err != nil && !os.IsNotExist(err) {
		return err
	}
	*c = *New()
	c.resolvedPath = path
	return nil
}

// Save writes the configuration back to the path that was resolved during Load.
// If Load was not called, it falls back to GetConfigPath.
func (c *Config) Save() error {
	storageMu.Lock()
	defer storageMu.Unlock()
	return c.save()
}

func (c *Config) save() error {
	if c.loadErr != nil {
		return c.loadErr
	}
	configPath := c.resolvedPath
	if configPath == "" {
		var err error
		configPath, err = GetConfigPath()
		if err != nil {
			return err
		}
		c.resolvedPath = configPath
	}

	configDir := filepath.Dir(configPath)
	if err := os.MkdirAll(configDir, 0755); err != nil {
		return err
	}

	data, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}

	// Rename the target, not a user-provided symlink to it.
	if info, err := os.Lstat(configPath); err == nil {
		if info.Mode()&os.ModeSymlink != 0 {
			configPath, err = filepath.EvalSymlinks(configPath)
			if err != nil {
				return err
			}
			info, err = os.Stat(configPath)
			if err != nil {
				return err
			}
		}
		if !info.Mode().IsRegular() {
			return fmt.Errorf("not a regular configuration file: %s", configPath)
		}
	} else if !os.IsNotExist(err) {
		return err
	}
	return writeJSONAtomic(configPath, data)
}

// Stage beside the destination so the final rename stays on one filesystem.
// CreateTemp gives the new settings file owner-only permissions.
// WriteFileAtomic replaces the file at path, so that it is never half written.
func WriteFileAtomic(path string, data []byte) error {
	return writeJSONAtomic(path, data)
}

func writeJSONAtomic(path string, data []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".wailbrew-*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(f.Name()) }()
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}
