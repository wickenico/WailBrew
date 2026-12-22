package brew

import (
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
