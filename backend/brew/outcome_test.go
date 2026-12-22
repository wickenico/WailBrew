package brew

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

func TestUninstallPermissionOutcomes(t *testing.T) {
	for _, tc := range []struct{ description, stderr, event string }{
		{"disk", "Error: Unable to remove some files. Please enable Full Disk Access for your terminal under System Settings", "packageFullDiskAccessRequired"},
		{"app", "rm: /Applications/Example.app/Contents/foo: Operation not permitted", "packageAppManagementRequired"},
		{"generic", "Error: permission denied", ""},
	} {
		t.Run(tc.description, func(t *testing.T) {
			service, events, _ := newImportTestService(t, "#!/bin/sh\necho '"+tc.stderr+"' >&2\nexit 1\n")
			result := service.RemoveBrewPackage(t.Context(), "example", true, true)
			for _, name := range []string{"packageAppManagementRequired", "packageFullDiskAccessRequired"} {
				if (len(events.data(name)) == 1) != (tc.event == name) {
					t.Errorf("unexpected event %s: %v", name, events.data(name))
				}
			}
			if got := events.data("packageUninstallComplete"); len(got) != 1 || got[0] != outcome(failed, result) {
				t.Errorf("wrong outcome %v", got)
			}
		})
	}
}

func TestUninstallDiskAccessPaths(t *testing.T) {
	// Only explicit path-bearing permission errors are included, once per path.
	path := "/Users/example/Library/Application Support/Example"
	stderr := "rm: " + path + ": Operation not permitted\n" +
		"rm: " + path + ": Operation not permitted\n" +
		"rm: /Users/example/Library/Caches/Example: Permission denied\n" +
		"rm: /tmp/missing: No such file or directory\n" +
		"Error: Unable to remove some files. Please enable Full Disk Access for your terminal under System Settings"
	service, events, _ := newImportTestService(t, "#!/bin/sh\necho '"+stderr+"' >&2\nexit 1\n")
	service.RemoveBrewPackage(t.Context(), "example", true, true)
	payloads := events.data("packageFullDiskAccessRequired")
	if len(payloads) != 1 {
		t.Fatalf("unexpected payloads: %v", payloads)
	}
	var payload struct {
		Package string   `json:"package"`
		Paths   []string `json:"paths"`
	}
	if err := json.Unmarshal([]byte(payloads[0]), &payload); err != nil {
		t.Fatal(err)
	}
	if payload.Package != "example" || !slices.Equal(payload.Paths, []string{path, "/Users/example/Library/Caches/Example"}) {
		t.Fatalf("unexpected payload: %+v", payload)
	}
	if paths := diskAccessDeniedPaths("Error: Unable to remove some files. Please enable Full Disk Access"); len(paths) != 0 {
		t.Fatalf("invented paths: %v", paths)
	}
}

func TestUpdateOutcomesIndependentOfTranslation(t *testing.T) {
	for _, exit := range []string{"0", "1"} {
		svc, events, _ := newImportTestService(t, "#!/bin/sh\nexit "+exit+"\n")
		svc.getBackendMsg = func(string, map[string]string) string { return "message" }
		svc.UpdateBrewPackage(t.Context(), "git", false)
		svc.UpdateAllBrewPackages(t.Context(), "")
		svc.UpdateSelectedBrewPackages(t.Context(), []string{"git"}, nil)
		results := events.data("packageUpdateComplete")
		if len(results) != 3 {
			t.Fatal(results)
		}
		want := "completed"
		if exit == "1" {
			want = "failed"
		}
		for _, result := range results {
			if !strings.Contains(result, `"status":"`+want+`"`) {
				t.Errorf("unexpected status: %s", result)
			}
		}
	}
}
