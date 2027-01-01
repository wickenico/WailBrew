package main

import (
	"path/filepath"
	"testing"

	"WailBrew/backend/brew"
	"WailBrew/backend/history"
)

// versionsService only answers what the history asks for.
type versionsService struct {
	brew.Service
	formulae map[string]string
}

func (s *versionsService) GetInstalledVersions() (history.State, error) {
	formulae := map[string]string{}
	for name, version := range s.formulae {
		formulae[name] = version
	}
	return history.State{Root: "/brew", Formulae: formulae}, nil
}

func newHistoryApp(t *testing.T) (*App, *versionsService) {
	t.Helper()
	t.Setenv("WAILBREW_CONFIG_FILE", filepath.Join(t.TempDir(), "config.json"))
	app := NewApp()
	service := &versionsService{formulae: map[string]string{"git": "1"}}
	app.brewService = service
	app.recordOutsideChanges()
	return app, service
}

func getHistory(t *testing.T, app *App) []history.Entry {
	t.Helper()
	entries, err := app.GetHistory()
	if err != nil {
		t.Fatal(err)
	}
	return entries
}

func TestHistoryTellsWhoChangedWhat(t *testing.T) {
	app, service := newHistoryApp(t)
	service.formulae["jq"] = "1" // in a terminal, not noticed yet

	end := app.beginPackageChange()
	service.formulae["git"] = "2"
	end()

	entries := getHistory(t, app)
	if len(entries) != 2 {
		t.Fatalf("entries = %+v", entries)
	}
	if entries[0].Outside || entries[0].Changes[0].Name != "git" {
		t.Errorf("WailBrew's update = %+v", entries[0])
	}
	if !entries[1].Outside || entries[1].Changes[0].Name != "jq" {
		t.Errorf("change in the terminal = %+v", entries[1])
	}

	delete(service.formulae, "jq")
	if entries := getHistory(t, app); len(entries) != 3 || !entries[0].Outside {
		t.Fatalf("opening the history must look for changes: %+v", entries)
	}
	if err := app.ClearHistory(); err != nil {
		t.Fatal(err)
	}
	if entries := getHistory(t, app); len(entries) != 0 {
		t.Fatalf("entries after clearing = %+v", entries)
	}
}

func TestHistoryWaitsForAllOperations(t *testing.T) {
	app, service := newHistoryApp(t)
	first, second := app.beginPackageChange(), app.beginPackageChange()
	delete(service.formulae, "git") // the second one is replacing it
	first()
	if entries := getHistory(t, app); len(entries) != 0 {
		t.Fatalf("recorded an unfinished state: %+v", entries)
	}
	service.formulae["git"] = "2"
	second()
	entries := getHistory(t, app)
	if len(entries) != 1 || entries[0].Changes[0].Action != history.Updated {
		t.Fatalf("entries = %+v", entries)
	}
}

func TestHistoryRecordsFailures(t *testing.T) {
	app, _ := newHistoryApp(t)
	end := app.beginPackageChange()
	app.onEvent("packageInstallComplete", `{"status":"failed","message":"❌ 'x' failed"}`)
	app.onEvent("packageInstallComplete", `{"status":"cancelled","message":"stopped"}`)
	app.onEvent("repositoryTapComplete", `{"status":"failed","message":"no package"}`)
	end()
	entries := getHistory(t, app)
	if len(entries) != 1 || entries[0].Error != "'x' failed" || entries[0].Outside {
		t.Fatalf("entries = %+v", entries)
	}
}
