package brew

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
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
			result := service.RemoveBrewPackage(t.Context(), "example", true, true, false)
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
	service.RemoveBrewPackage(t.Context(), "example", true, true, false)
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

// pinnedBrew is a brew stub that records its arguments. uninstallBody is the
// shell code run for `brew uninstall`.
func pinnedBrew(uninstallBody string) string {
	return "#!/bin/sh\necho \"$*\" >> \"$(dirname \"$0\")/calls\"\nif [ \"$1\" = uninstall ]; then\n" + uninstallBody + "\nfi\n"
}

func TestUninstallPinnedPackage(t *testing.T) {
	const refusal = `echo "Error: example is pinned. You must unpin it to uninstall." >&2; exit `
	for _, tc := range []struct {
		name, uninstall string
		unpin           bool
		status          operationStatus
		detail          string
		calls           []string
	}{
		{"unpins first", "exit 0", true, completed, "", []string{"unpin example", "uninstall example"}},
		{"restores the pin on failure", "exit 1", true, failed, "exit status 1", []string{"unpin example", "uninstall example", "pin example"}},
		{"leaves pins alone", "exit 1", false, failed, "exit status 1", []string{"uninstall example"}},
		{"refusal", refusal + "1", false, failed, "backend.errors.pinned", []string{"uninstall example"}},
		{"refusal with exit 0", refusal + "0", false, failed, "backend.errors.pinned", []string{"uninstall example"}},
		{"other package still pinned", refusal + "1", true, failed, "backend.errors.pinned", []string{"unpin example", "uninstall example"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			service, events, dir := newImportTestService(t, pinnedBrew(tc.uninstall))
			result := service.RemoveBrewPackage(t.Context(), "example", false, false, tc.unpin)
			if got := events.data("packageUninstallComplete"); len(got) != 1 || got[0] != outcome(tc.status, result) {
				t.Errorf("wrong outcome %v", got)
			}
			if !strings.Contains(result, tc.detail) {
				t.Errorf("result %q does not contain %q", result, tc.detail)
			}
			calls, err := os.ReadFile(filepath.Join(dir, "calls"))
			if err != nil {
				t.Fatal(err)
			}
			if got := strings.Split(strings.TrimSpace(string(calls)), "\n"); !slices.Equal(got, tc.calls) {
				t.Errorf("calls = %q, want %q", got, tc.calls)
			}
		})
	}
}

func TestUninstallDoesNotAddPin(t *testing.T) {
	service, _, dir := newImportTestService(t, "#!/bin/sh\necho \"$*\" >> \"$(dirname \"$0\")/calls\"\n"+
		"[ \"$1\" = unpin ] && echo 'Warning: example not pinned' >&2 && exit 0\nexit 1\n")
	service.RemoveBrewPackage(t.Context(), "example", false, false, true)
	calls, err := os.ReadFile(filepath.Join(dir, "calls"))
	if err != nil {
		t.Fatal(err)
	}
	if string(calls) != "unpin example\nuninstall example\n" {
		t.Errorf("unexpected calls: %q", calls)
	}
}

func TestUninstallStopsWhenUnpinFails(t *testing.T) {
	service, events, _ := newImportTestService(t, "#!/bin/sh\n[ \"$1\" = unpin ] && exit 1\necho \"ran $1\"\n")
	result := service.RemoveBrewPackage(t.Context(), "example", false, false, true)
	if got := events.data("packageUninstallComplete"); len(got) != 1 || got[0] != outcome(failed, result) {
		t.Errorf("wrong outcome %v", got)
	}
	if progress := strings.Join(events.data("packageUninstallProgress"), "\n"); strings.Contains(progress, "ran ") {
		t.Errorf("continued after a failed unpin:\n%s", progress)
	}
}

func TestRunErrorDetailAttestations(t *testing.T) {
	const (
		manifest = "Error: Failed to download resource \"hello (2.12.3)\"\n" +
			"Download failed: https://ghcr.io/v2/homebrew/core/hello/manifests/sha256:253aac\n" +
			"curl: (7) Failed to connect"
		bottle = "Error: Failed to download resource \"hello (2.12.3)\"\n" +
			"Download failed: https://ghcr.io/v2/homebrew/core/hello/blobs/sha256:253aac"
		mirror = "HOMEBREW_BOTTLE_DOMAIN=https://mirror.example.com"
	)
	t.Setenv("HOMEBREW_BOTTLE_DOMAIN", "")
	for _, tc := range []struct{ name, stderr, env, want string }{
		{"manifest with mirror", manifest, mirror, "backend.errors.mirrorManifestMissing"},
		{"manifest without mirror", manifest, "", "exit status 1"},
		{"bottle with mirror", bottle, mirror, "exit status 1"},
		{"missing", "Error: The bottle for hello has no build provenance attestation.", mirror, "backend.errors.attestationRejected"},
		{"invalid", "Error: The bottle for python@3.14 has an invalid build provenance attestation.", "", "backend.errors.attestationRejected"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			service, _, _ := newImportTestService(t, "")
			service.getBrewEnvFunc = func() []string { return []string{tc.env} }
			if got := strings.TrimSpace(service.runErrorDetail(tc.stderr, errors.New("exit status 1"))); got != tc.want {
				t.Errorf("runErrorDetail() = %q, want %q", got, tc.want)
			}
		})
	}
}

// bulkUpgradeBrew is a brew stub. The bulk upgrade upgrades firefox and prints
// stderr; a retry with --force succeeds unless the cask is called "stuck".
// `brew info` describes a .pkg cask, so no installed app is ever touched.
func bulkUpgradeBrew(stderr string) string {
	return `#!/bin/sh
echo "$*" >> "$(dirname "$0")/calls"
case "$*" in
info*) echo '{"casks":[{"artifacts":[{"pkg":["Example.pkg"]}]}]}' ;;
upgrade*--force*stuck*|upgrade*stuck*--force*) echo "Error: still broken" >&2; exit 1 ;;
upgrade*--force*) echo "🍺  retried was successfully upgraded." ;;
upgrade*)
	echo "==> Upgrading firefox"
	echo "🍺  firefox was successfully upgraded."
	cat >&2 <<'EOF'
` + stderr + `
EOF
	[ -z '` + strings.ReplaceAll(stderr, "'", "") + `' ] || exit 1 ;;
esac
`
}

func TestBulkUpgrades(t *testing.T) {
	const (
		conflict = "Error: slack: It seems there is already an App at '/Applications/Slack.app'."
		stuck    = "Error: stuck: It seems there is already an App at '/Applications/Stuck.app'."
		rejected = "Error: The bottle for hello has no build provenance attestation."
	)
	for _, tc := range []struct {
		name, stderr string
		status       operationStatus
		detail       string
		processed    []string // casks that got the post-upgrade step
	}{
		{"success", "", completed, "", []string{"firefox"}},
		{"unrelated failure", "Error: boom", failed, "exit status 1", []string{"firefox"}},
		{"explained failure", rejected, failed, "backend.errors.attestationRejected", []string{"firefox"}},
		{"existing app", conflict, completed, "", []string{"firefox", "slack"}},
		{"existing app, older heading", "Error: Problems with multiple casks:\n" + conflict, completed, "", []string{"firefox", "slack"}},
		{"existing app, retry fails", conflict + "\n" + stuck, failed, " stuck", []string{"firefox", "slack"}},
		{"existing app and another failure", conflict + "\n" + rejected, failed, "backend.errors.attestationRejected", []string{"firefox", "slack"}},
	} {
		for _, bulk := range []struct {
			name, failedKey string
			run             func(*ActionsService) string
		}{
			{"all", "backend.updateAll.failed", func(s *ActionsService) string {
				return s.UpdateAllBrewPackages(t.Context(), "")
			}},
			{"selected", "backend.updateSelected.failed", func(s *ActionsService) string {
				return s.UpdateSelectedBrewPackages(t.Context(), nil, []string{"mozilla/tap/firefox", "slack", "stuck"})
			}},
		} {
			t.Run(tc.name+"/"+bulk.name, func(t *testing.T) {
				service, events, _ := newImportTestService(t, bulkUpgradeBrew(tc.stderr))
				outdated := &OutdatedService{}
				service.isAppExistsError = outdated.IsAppAlreadyExistsError
				service.extractFailed = outdated.ExtractFailedPackagesFromError
				service.getNoQuarantine = func() bool { return true }

				result := bulk.run(service)

				if got := events.data("packageUpdateComplete"); len(got) != 1 || got[0] != outcome(tc.status, result) {
					t.Errorf("wrong outcome %v, want status %s", got, tc.status)
				}
				if !strings.Contains(result, tc.detail) || strings.Contains(result, bulk.failedKey) != (tc.status == failed) {
					t.Errorf("unexpected result %q", result)
				}
				var processed []string
				for _, line := range events.data("packageUpdateProgress") {
					if name, ok := strings.CutPrefix(line, "backend.quarantine.skippedPkg "); ok {
						processed = append(processed, caskToken(strings.TrimSpace(name)))
					}
				}
				if !slices.Equal(processed, tc.processed) {
					t.Errorf("post-upgrade step ran for %v, want %v", processed, tc.processed)
				}
			})
		}
	}
}

func TestUpgradedCask(t *testing.T) {
	for line, want := range map[string]string{
		"🍺  firefox was successfully upgraded.":                "firefox",
		"🍺  firefox was successfully upgraded!":                "firefox",
		"font-fira-code was successfully upgraded.":            "font-fira-code",
		"🍺  firefox was successfully installed.":               "",
		"==> Upgrading firefox":                                "",
		"🍺  /opt/homebrew/Cellar/wget/1.25.0: 92 files, 4.5MB": "",
	} {
		if got := upgradedCask(line); got != want {
			t.Errorf("upgradedCask(%q) = %q, want %q", line, got, want)
		}
	}
}
