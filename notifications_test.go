package main

import (
	"path/filepath"
	"strings"
	"testing"
	"time"

	"WailBrew/backend/config"
)

type sentNotification struct{ id, title, body string }

type fakeNotifier struct {
	sent    chan sentNotification
	allowed bool
}

func (f *fakeNotifier) RequestPermission() (bool, error) { return f.allowed, nil }

func (f *fakeNotifier) Send(id, title, body string) error {
	f.sent <- sentNotification{id, title, body}
	return nil
}

func newNotifyingApp(t *testing.T, settings config.NotificationSettings) (*App, *fakeNotifier) {
	t.Helper()
	t.Setenv("WAILBREW_CONFIG_FILE", filepath.Join(t.TempDir(), "config.json"))
	app := NewApp()
	notifier := &fakeNotifier{sent: make(chan sentNotification, 10)}
	app.notifier = notifier
	if err := app.SetNotificationSettings(settings); err != nil {
		t.Fatal(err)
	}
	return app, notifier
}

func TestNotificationSettingsDefaultsAndPersistence(t *testing.T) {
	t.Setenv("WAILBREW_CONFIG_FILE", filepath.Join(t.TempDir(), "config.json"))
	app := NewApp()
	want := config.NotificationSettings{Updates: true, Finished: true, Failed: true}
	if got := app.GetNotificationSettings(); got != want {
		t.Fatalf("defaults = %+v, want %+v", got, want)
	}
	want.Enabled, want.Finished = true, false
	if err := app.SetNotificationSettings(want); err != nil {
		t.Fatal(err)
	}
	if got := NewApp().GetNotificationSettings(); got != want {
		t.Fatalf("saved settings = %+v, want %+v", got, want)
	}
}

func TestOperationNotifications(t *testing.T) {
	all := config.NotificationSettings{Enabled: true, Updates: true, Finished: true, Failed: true}
	done := `{"status":"completed","message":"✅ 'wget' installed"}`
	failed := `{"status":"failed","message":"⚠️ it broke"}`
	for name, tt := range map[string]struct {
		settings    config.NotificationSettings
		event, data string
		title, body string // empty title: no notification
	}{
		"finished":         {all, "packageInstallComplete", done, "Finished", "'wget' installed"},
		"failed":           {all, "packageUpdateComplete", failed, "Failed", "it broke"},
		"cancelled":        {all, "packageUpdateComplete", `{"status":"cancelled","message":"x"}`, "", ""},
		"progress":         {all, "packageUpdateProgress", done, "", ""},
		"quick operation":  {all, "serviceActionComplete", done, "", ""},
		"switched off":     {config.NotificationSettings{Finished: true, Failed: true}, "packageInstallComplete", done, "", ""},
		"finished not set": {config.NotificationSettings{Enabled: true, Failed: true}, "packageInstallComplete", done, "", ""},
		"failed not set":   {config.NotificationSettings{Enabled: true, Finished: true}, "packageInstallComplete", failed, "", ""},
	} {
		t.Run(name, func(t *testing.T) {
			app, notifier := newNotifyingApp(t, tt.settings)
			(&wailsEventEmitter{onEmit: app.notifyOperation}).Emit(tt.event, tt.data)
			select {
			case got := <-notifier.sent:
				if got.title != tt.title || got.body != tt.body {
					t.Fatalf("sent %+v, want %q / %q", got, tt.title, tt.body)
				}
			case <-time.After(waitFor(tt.title)):
				if tt.title != "" {
					t.Fatal("no notification was sent")
				}
			}
		})
	}
}

// waitFor keeps the cases that expect nothing short.
func waitFor(title string) time.Duration {
	if title == "" {
		return 50 * time.Millisecond
	}
	return 5 * time.Second
}

func TestNotifyNewUpdates(t *testing.T) {
	app, notifier := newNotifyingApp(t, config.NotificationSettings{Enabled: true, Updates: true})
	app.NotifyNewUpdates("2 new", "git, wget")
	if got := <-notifier.sent; got != (sentNotification{updatesNotificationID, "2 new", "git, wget"}) {
		t.Fatalf("sent %+v", got)
	}

	if err := app.SetNotificationSettings(config.NotificationSettings{Enabled: true}); err != nil {
		t.Fatal(err)
	}
	app.NotifyNewUpdates("2 new", "git, wget")
	if len(notifier.sent) != 0 {
		t.Fatal("notified although updates are switched off")
	}
}

func TestOpenNotification(t *testing.T) {
	app := &App{}
	app.openNotification("operation-1")
	if link := app.TakePendingDeepLink(); link != nil {
		t.Fatalf("an operation must only show the window, got %+v", link)
	}
	app.openNotification(updatesNotificationID)
	if link := app.TakePendingDeepLink(); link == nil || link.Action != DeepLinkCheck {
		t.Fatalf("link = %+v, want the outdated packages", link)
	}
}

func TestNotificationsUnavailable(t *testing.T) {
	app, notifier := newNotifyingApp(t, config.NotificationSettings{Enabled: true, Updates: true})
	if app.RequestNotificationPermission() {
		t.Fatal("permission was denied")
	}
	notifier.allowed = true
	if !app.RequestNotificationPermission() {
		t.Fatal("permission was granted")
	}
	app.notifier = nil
	if app.RequestNotificationPermission() {
		t.Fatal("nothing can be allowed without a notification center")
	}
	app.NotifyNewUpdates("2 new", "")
}

func TestNotificationText(t *testing.T) {
	if got := notificationText("❌ 'café' fehlgeschlagen: x\n"); got != "'café' fehlgeschlagen: x" {
		t.Errorf("got %q", got)
	}
	if got := []rune(notificationText(strings.Repeat("é", 500))); len(got) != maxNotificationLength+1 {
		t.Errorf("got %d characters", len(got))
	}
}
