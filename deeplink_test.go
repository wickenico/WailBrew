package main

import "testing"

func TestParseDeepLink(t *testing.T) {
	valid := []struct {
		url  string
		want DeepLink
	}{
		{"wailbrew://info/wget", DeepLink{Action: DeepLinkInfo, Name: "wget"}},
		{"wailbrew://install/wget", DeepLink{Action: DeepLinkInstall, Name: "wget"}},
		{"wailbrew://install/wget/", DeepLink{Action: DeepLinkInstall, Name: "wget"}},
		{"WailBrew://INSTALL/node@22", DeepLink{Action: DeepLinkInstall, Name: "node@22"}},
		{"wailbrew://install/iterm2?cask", DeepLink{Action: DeepLinkInstall, Name: "iterm2", Cask: true}},
		{"wailbrew://install/iterm2?cask=true", DeepLink{Action: DeepLinkInstall, Name: "iterm2", Cask: true}},
		{"wailbrew://install/iterm2?cask=false", DeepLink{Action: DeepLinkInstall, Name: "iterm2"}},
		{"wailbrew://info/hashicorp/tap/terraform", DeepLink{Action: DeepLinkInfo, Name: "hashicorp/tap/terraform"}},
		{"wailbrew://info/libc++", DeepLink{Action: DeepLinkInfo, Name: "libc++"}},
		{"wailbrew://update", DeepLink{Action: DeepLinkUpdate}},
		{"wailbrew://update/", DeepLink{Action: DeepLinkUpdate}},
		{"wailbrew://check", DeepLink{Action: DeepLinkCheck}},
		{"wailbrew://export", DeepLink{Action: DeepLinkExport}},
		{"wailbrew://import/", DeepLink{Action: DeepLinkImport}},
		{"wailbrew:install/wget", DeepLink{Action: DeepLinkInstall, Name: "wget"}},
		{"  wailbrew://info/gh  ", DeepLink{Action: DeepLinkInfo, Name: "gh"}},
	}
	for _, tc := range valid {
		got, err := parseDeepLink(tc.url)
		if err != nil {
			t.Errorf("parseDeepLink(%q): %v", tc.url, err)
			continue
		}
		if got != tc.want {
			t.Errorf("parseDeepLink(%q) = %+v, want %+v", tc.url, got, tc.want)
		}
	}

	invalid := []string{
		"https://install/wget",
		"wailbrew://uninstall/wget",
		"wailbrew://install",
		"wailbrew://install/",
		"wailbrew://install/--force",
		"wailbrew://install/-v",
		"wailbrew://install/wget%20--force",
		"wailbrew://install/wget;rm",
		"wailbrew://install/a/b/c/d",
		"wailbrew://info/../etc",
		"wailbrew://update/wget",
		"wailbrew://check/wget",
		"wailbrew://export/etc",
		"wailbrew://import/Brewfile",
		"wailbrew://",
		"",
	}
	for _, raw := range invalid {
		if got, err := parseDeepLink(raw); err == nil {
			t.Errorf("parseDeepLink(%q) = %+v, want an error", raw, got)
		}
	}
}

func TestDeepLinkQueueTakesOnce(t *testing.T) {
	var queue deepLinkQueue
	if queue.take() != nil {
		t.Fatal("empty queue returned a link")
	}
	queue.put(DeepLink{Action: DeepLinkInfo, Name: "gh"})
	queue.put(DeepLink{Action: DeepLinkUpdate})
	if got := queue.take(); got == nil || got.Action != DeepLinkUpdate {
		t.Fatalf("take = %+v, want the latest link", got)
	}
	if queue.take() != nil {
		t.Fatal("link was returned twice")
	}
}

func TestHandleOpenURLIgnoresInvalidLinks(t *testing.T) {
	app := &App{}
	app.handleOpenURL("wailbrew://install/--force")
	if app.TakePendingDeepLink() != nil {
		t.Fatal("invalid link was queued")
	}
	app.handleOpenURL("wailbrew://info/gh")
	if got := app.TakePendingDeepLink(); got == nil || got.Name != "gh" {
		t.Fatalf("pending link = %+v", got)
	}
}

func TestColdStartActionLinksAreQueued(t *testing.T) {
	for _, action := range []string{DeepLinkCheck, DeepLinkImport, DeepLinkExport} {
		t.Run(action, func(t *testing.T) {
			app := &App{}
			app.handleOpenURL("wailbrew://" + action)
			if got := app.TakePendingDeepLink(); got == nil || got.Action != action {
				t.Fatalf("pending link = %+v, want %s", got, action)
			}
			if app.TakePendingDeepLink() != nil {
				t.Fatal("link was handled more than once")
			}
		})
	}
}
