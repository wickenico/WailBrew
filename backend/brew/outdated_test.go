package brew

import (
	"errors"
	"reflect"
	"testing"
)

func TestGetBrewUpdatablePackages_casks(t *testing.T) {
	runner := &fakeRunner{stdout: map[string]string{
		"outdated --json=v2 --greedy-auto-updates": `{"formulae":[],"casks":[{"name":"orca","installed_versions":["1.4.224"],"current_version":"1.4.226"},{"name":"firefox","installed_versions":["120.0"],"current_version":"121.0"}]}`,
		"info --json=v2 --installed":               `{"casks":[{"token":"orca","full_token":"stablyai/orca/orca","auto_updates":true},{"token":"firefox","full_token":"firefox","auto_updates":false}]}`,
	}}
	service := NewOutdatedService(
		runner, func() error { return nil }, nil,
		ExtractJSONFromOutput, func(string) map[string]string { return nil },
		func(_ []string, isCask bool) map[string]string {
			if !isCask {
				return nil
			}
			return map[string]string{"orca": "794M", "firefox": "300M"}
		},
		func() string { return OutdatedFlagGreedyAutoUpdate },
		func() string { return "" },
		func(string, map[string]string) string { return "auto updates" },
	)
	want := []OutdatedPackage{
		{Name: "orca", FullName: "stablyai/orca/orca", IsCask: true, InstalledVersion: "1.4.224", LatestVersion: "1.4.226", Size: "794M", Warning: "auto updates"},
		{Name: "firefox", FullName: "firefox", IsCask: true, InstalledVersion: "120.0", LatestVersion: "121.0", Size: "300M"},
	}
	if got, err := service.GetBrewUpdatablePackages(); err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, %v, want %+v", got, err, want)
	}
}

func TestGetBrewUpdatablePackages_missingCask(t *testing.T) {
	// A cask brew reports as outdated but whose details could not be loaded
	// is still listed, under its plain name, instead of failing the list (#597).
	runner := &fakeRunner{stdout: map[string]string{
		"outdated --json=v2":         `{"casks":[{"name":"firefox","installed_versions":["120.0"],"current_version":"121.0"}]}`,
		"info --json=v2 --installed": `{"casks":[]}`,
	}}
	service := newTestOutdatedService(runner)
	want := []OutdatedPackage{{Name: "firefox", FullName: "firefox", IsCask: true, InstalledVersion: "120.0", LatestVersion: "121.0", Size: "Unknown"}}
	if got, err := service.GetBrewUpdatablePackages(); err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, %v, want %+v", got, err, want)
	}
}

func TestGetBrewUpdatablePackages_reportDespiteNonZeroExit(t *testing.T) {
	// brew outdated exits 1 when it cannot load one formula, but still
	// reports the rest on stdout.
	runner := &fakeRunner{
		stdout: map[string]string{
			"outdated --json=v2": `{"formulae":[{"name":"wget","installed_versions":["1.21"],"current_version":"1.25"}],"casks":[]}`,
		},
		stderr: map[string]string{"outdated --json=v2": "Error: No available formula with the name \"gone\".\n"},
		errs:   map[string]error{"outdated --json=v2": errors.New("exit status 1")},
	}
	service := newTestOutdatedService(runner)
	want := []OutdatedPackage{{Name: "wget", InstalledVersion: "1.21", LatestVersion: "1.25", Size: "Unknown"}}
	if got, err := service.GetBrewUpdatablePackages(); err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, %v, want %+v", got, err, want)
	}
}

func TestGetBrewUpdatablePackages_failureWithoutReport(t *testing.T) {
	runner := &fakeRunner{errs: map[string]error{"outdated --json=v2": errors.New("exit status 1")}}
	if got, err := newTestOutdatedService(runner).GetBrewUpdatablePackages(); err == nil {
		t.Fatalf("expected an error, got %v", got)
	}
}

func newTestOutdatedService(runner commandRunner) *OutdatedService {
	return NewOutdatedService(
		runner, func() error { return nil }, nil,
		ExtractJSONFromOutput, func(string) map[string]string { return nil },
		func([]string, bool) map[string]string { return nil },
		func() string { return OutdatedFlagNone }, func() string { return "" }, nil,
	)
}
