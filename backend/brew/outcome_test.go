package brew

import (
	"strings"
	"testing"
)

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
