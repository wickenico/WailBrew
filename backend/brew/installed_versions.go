package brew

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"WailBrew/backend/history"
)

// Versions reads the installed version of every package from the directories
// Homebrew installs to. Like Fingerprint it starts no brew process once the
// directories are known.
func (s *InstalledStateService) Versions() (history.State, error) {
	dirs, err := s.watchedDirs()
	if err != nil {
		return history.State{}, err
	}
	return installedVersions(dirs[0], dirs[1])
}

func installedVersions(cellar, caskroom string) (history.State, error) {
	state := history.State{Root: cellar}
	_, cellarErr := os.Stat(cellar)
	_, caskroomErr := os.Stat(caskroom)
	if cellarErr != nil && caskroomErr != nil {
		// For example on a volume that is not mounted: not the same as
		// everything having been removed.
		return state, fmt.Errorf("no Homebrew packages folder: %w", cellarErr)
	}

	opt := filepath.Join(filepath.Dir(cellar), "opt")
	var err error
	state.Formulae, err = versionsIn(cellar, func(name string) string {
		// Older versions stay until the next cleanup; this link points to the current one.
		target, err := os.Readlink(filepath.Join(opt, name))
		if err != nil || filepath.Base(filepath.Dir(target)) != name {
			return ""
		}
		return filepath.Base(target)
	})
	if err != nil {
		return state, err
	}
	state.Casks, err = versionsIn(caskroom, func(string) string { return "" })
	return state, err
}

// versionsIn maps each package directory in root to its current version: the
// preferred one if it is installed, otherwise the newest.
func versionsIn(root string, preferred func(name string) string) (map[string]string, error) {
	versions := map[string]string{}
	packages, err := os.ReadDir(root)
	if errors.Is(err, fs.ErrNotExist) {
		return versions, nil
	}
	if err != nil {
		return nil, err
	}
	for _, pkg := range packages {
		// Symlinks are the old names of renamed packages.
		if !pkg.IsDir() || strings.HasPrefix(pkg.Name(), ".") {
			continue
		}
		entries, err := os.ReadDir(filepath.Join(root, pkg.Name()))
		if errors.Is(err, fs.ErrNotExist) {
			continue // removed meanwhile
		}
		if err != nil {
			return nil, err
		}
		want := preferred(pkg.Name())
		current := ""
		var newest time.Time
		for _, entry := range entries {
			if !entry.IsDir() || strings.HasPrefix(entry.Name(), ".") {
				continue
			}
			if entry.Name() == want {
				current = want
				break
			}
			if info, err := entry.Info(); err == nil && (current == "" || info.ModTime().After(newest)) {
				current, newest = entry.Name(), info.ModTime()
			}
		}
		if current != "" {
			versions[pkg.Name()] = current
		}
	}
	return versions, nil
}
