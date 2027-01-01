// Package history keeps a persistent record of installed, updated and removed
// packages. It compares the installed versions with the ones it saw last, so
// it also notices changes made outside WailBrew.
package history

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"WailBrew/backend/config"
)

// maxChanges limits the size of the file. The oldest entries are dropped.
const maxChanges = 5000

// Action is what happened to a package.
type Action string

const (
	Installed Action = "installed"
	Updated   Action = "updated"
	Removed   Action = "removed"
)

// Change is one package that is different from before.
type Change struct {
	Name   string `json:"name"`
	IsCask bool   `json:"isCask"`
	Action Action `json:"action"`
	From   string `json:"from,omitempty"` // empty when installed
	To     string `json:"to,omitempty"`   // empty when removed
}

// Entry is everything one operation changed, or why it failed.
type Entry struct {
	// Time is when the operation ended, or when WailBrew noticed a change that
	// was made outside of it (RFC 3339).
	Time    string   `json:"time"`
	Outside bool     `json:"outside"`
	Changes []Change `json:"changes"`
	Error   string   `json:"error,omitempty"`
}

// State is what is installed: the version of each formula and cask.
type State struct {
	// Root identifies the Homebrew installation. States of different ones
	// cannot be compared.
	Root     string            `json:"root"`
	Formulae map[string]string `json:"formulae"`
	Casks    map[string]string `json:"casks"`
}

// file is the content of history.json.
type file struct {
	Installed *State  `json:"installed"`
	Entries   []Entry `json:"entries"` // newest first
}

// Store reads and writes history.json. It does not lock: callers must not use
// it concurrently.
type Store struct {
	path func() (string, error) // looked up each time, because the folder can be moved
}

// NewStore creates a store for the file that path returns.
func NewStore(path func() (string, error)) *Store {
	return &Store{path: path}
}

// List returns all entries, newest first.
func (s *Store) List() ([]Entry, error) {
	f, err := s.load()
	if err != nil {
		return nil, err
	}
	return f.Entries, nil
}

// Update records how state differs from the last one, and the failures that
// happened meanwhile (newest last). The first state only becomes the baseline.
// It reports whether entries were added.
func (s *Store) Update(state State, outside bool, failures []Entry) (bool, error) {
	f, err := s.load()
	if err != nil {
		return false, err
	}
	comparable := f.Installed != nil && f.Installed.Root == state.Root
	var changes []Change
	if comparable {
		changes = compare(*f.Installed, state)
	}
	if comparable && len(changes) == 0 && len(failures) == 0 {
		return false, nil
	}
	var added []Entry
	if len(changes) > 0 {
		added = append(added, Entry{Time: time.Now().Format(time.RFC3339), Outside: outside, Changes: changes})
	}
	for _, failure := range slices.Backward(failures) {
		added = append(added, failure)
	}
	f.Installed = &state
	f.Entries = trim(append(added, f.Entries...))
	return len(added) > 0, s.save(f)
}

// Clear deletes all entries. The baseline stays, so nothing that is installed
// now appears as new afterwards.
func (s *Store) Clear() error {
	f, err := s.load()
	if err != nil {
		return err
	}
	f.Entries = nil
	return s.save(f)
}

// load never returns an empty history for an unreadable file: saving would
// then overwrite it.
func (s *Store) load() (*file, error) {
	path, err := s.path()
	if err != nil {
		return nil, err
	}
	f := &file{}
	data, err := os.ReadFile(path)
	if err == nil {
		if err = json.Unmarshal(data, f); err != nil {
			err = fmt.Errorf("cannot read %s: %w", path, err)
		}
	} else if errors.Is(err, fs.ErrNotExist) {
		err = nil
	}
	if err != nil {
		return nil, err
	}
	if f.Entries == nil {
		f.Entries = []Entry{}
	}
	return f, nil
}

func (s *Store) save(f *file) error {
	path, err := s.path()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	data, err := json.Marshal(f)
	if err != nil {
		return err
	}
	return config.WriteFileAtomic(path, data)
}

func compare(before, after State) []Change {
	changes := append(compareKind(before.Formulae, after.Formulae, false), compareKind(before.Casks, after.Casks, true)...)
	slices.SortFunc(changes, func(a, b Change) int {
		return cmp.Or(strings.Compare(a.Name, b.Name), strings.Compare(string(a.Action), string(b.Action)))
	})
	return changes
}

func compareKind(before, after map[string]string, isCask bool) []Change {
	var changes []Change
	for name, to := range after {
		from, known := before[name]
		switch {
		case !known:
			changes = append(changes, Change{Name: name, IsCask: isCask, Action: Installed, To: to})
		case from != to:
			changes = append(changes, Change{Name: name, IsCask: isCask, Action: Updated, From: from, To: to})
		}
	}
	for name, from := range before {
		if _, still := after[name]; !still {
			changes = append(changes, Change{Name: name, IsCask: isCask, Action: Removed, From: from})
		}
	}
	return changes
}

// trim keeps the newest entries with at most maxChanges changes in total, and
// always the newest one.
func trim(entries []Entry) []Entry {
	total := 0
	for i, entry := range entries {
		total += max(1, len(entry.Changes))
		if total > maxChanges && i > 0 {
			return entries[:i]
		}
	}
	return entries
}
