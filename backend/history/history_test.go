package history

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func newStore(t *testing.T) (*Store, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "sub", "history.json")
	return NewStore(func() (string, error) { return path, nil }), path
}

func update(t *testing.T, s *Store, state State, outside bool, failures ...Entry) bool {
	t.Helper()
	added, err := s.Update(state, outside, failures)
	if err != nil {
		t.Fatal(err)
	}
	return added
}

func list(t *testing.T, s *Store) []Entry {
	t.Helper()
	entries, err := s.List()
	if err != nil {
		t.Fatal(err)
	}
	return entries
}

type versions = map[string]string

func TestUpdateRecordsDifferences(t *testing.T) {
	s, _ := newStore(t)
	if update(t, s, State{"/b", versions{"git": "1", "jq": "1", "wget": "1"}, versions{"firefox": "1"}}, true) {
		t.Fatal("what was installed before must not appear as new")
	}
	if update(t, s, State{"/b", versions{"git": "1", "jq": "1", "wget": "1"}, versions{"firefox": "1"}}, true) {
		t.Fatal("recorded an entry without any change")
	}
	if !update(t, s, State{"/b", versions{"git": "1", "jq": "2", "fd": "3"}, versions{}}, true) {
		t.Fatal("changes were not recorded")
	}
	entries := list(t, s)
	want := []Change{
		{"fd", false, Installed, "", "3"},
		{"firefox", true, Removed, "1", ""},
		{"jq", false, Updated, "1", "2"},
		{"wget", false, Removed, "1", ""},
	}
	if len(entries) != 1 || !entries[0].Outside || !reflect.DeepEqual(entries[0].Changes, want) {
		t.Fatalf("entries = %+v", entries)
	}
}

func TestFailuresAndOrder(t *testing.T) {
	s, _ := newStore(t)
	update(t, s, State{Root: "/b"}, true)
	update(t, s, State{Root: "/b"}, false, Entry{Error: "first"}, Entry{Error: "second"})
	update(t, s, State{Root: "/b", Formulae: versions{"jq": "1"}}, false)
	entries := list(t, s)
	if len(entries) != 3 || len(entries[0].Changes) != 1 || entries[1].Error != "second" || entries[2].Error != "first" {
		t.Fatalf("not newest first: %+v", entries)
	}
}

func TestOtherHomebrewIsNewBaseline(t *testing.T) {
	s, _ := newStore(t)
	update(t, s, State{Root: "/a", Formulae: versions{"jq": "1"}}, true)
	if update(t, s, State{Root: "/b", Formulae: versions{"git": "1"}}, true) {
		t.Fatal("compared two different Homebrew installations")
	}
	update(t, s, State{Root: "/b", Formulae: versions{"git": "2"}}, true)
	if entries := list(t, s); len(entries) != 1 || entries[0].Changes[0].Name != "git" {
		t.Fatalf("entries = %+v", entries)
	}
}

func TestClearKeepsBaseline(t *testing.T) {
	s, _ := newStore(t)
	update(t, s, State{Root: "/b"}, true)
	installed := State{Root: "/b", Formulae: versions{"jq": "1"}}
	update(t, s, installed, true)
	if err := s.Clear(); err != nil {
		t.Fatal(err)
	}
	if update(t, s, installed, true) || len(list(t, s)) != 0 {
		t.Fatal("cleared changes came back")
	}
}

func TestUnreadableFileIsNotOverwritten(t *testing.T) {
	s, path := newStore(t)
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("{broken"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Update(State{Root: "/b"}, true, nil); err == nil {
		t.Fatal("no error")
	}
	if s.Clear() == nil {
		t.Fatal("no error")
	}
	if data, _ := os.ReadFile(path); string(data) != "{broken" {
		t.Fatalf("file was overwritten: %s", data)
	}
}

func TestTrimDropsOldest(t *testing.T) {
	changes := func(n int) Entry { return Entry{Time: fmt.Sprint(n), Changes: make([]Change, n)} }
	got := trim([]Entry{changes(maxChanges - 1), {Error: "x"}, changes(1)})
	if len(got) != 2 {
		t.Fatalf("kept %d entries", len(got))
	}
	if got := trim([]Entry{changes(maxChanges + 1), changes(1)}); len(got) != 1 {
		t.Fatalf("kept %d entries", len(got))
	}
}
