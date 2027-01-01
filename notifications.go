package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"
	"unicode"

	"WailBrew/backend/config"
	"WailBrew/backend/system"
)

// updatesNotificationID is shared by all "new updates" notifications, so the
// latest one replaces the previous one in the notification center.
const updatesNotificationID = "updates"

// A notification shows only a few lines; the full output is in the app.
const maxNotificationLength = 300

// notifyingEvents are the operations that can take long enough for the user to
// do something else meanwhile. Quick ones (services, taps) are left out.
var notifyingEvents = map[string]bool{
	"packageInstallComplete":   true,
	"packageUninstallComplete": true,
	"packageUpdateComplete":    true,
	"homebrewUpdateComplete":   true,
	"brewfileImportComplete":   true, // also restoring a snapshot
}

// setupNotifications connects to the notification center. Without it (not on
// macOS, or not started from an app bundle) WailBrew never notifies.
func (a *App) setupNotifications() {
	notifier, err := system.NewNotifier(a.ctx, a.openNotification)
	if err != nil {
		return
	}
	a.notifier = notifier
}

// openNotification handles a click on a notification.
func (a *App) openNotification(id string) {
	if id == updatesNotificationID {
		a.openDeepLink(DeepLink{Action: DeepLinkCheck})
		return
	}
	a.showMainWindow() // it still shows the log of the operation
}

// notify shows a notification unless the user is looking at WailBrew anyway.
func (a *App) notify(id, title, body string) {
	if a.notifier == nil || (a.mainWindow != nil && a.mainWindow.IsFocused()) {
		return
	}
	if err := a.notifier.Send(id, title, body); err != nil {
		fmt.Fprintf(os.Stderr, "Warning: failed to send notification: %v\n", err)
	}
}

// operationOutcome is the payload of the events that end an operation.
type operationOutcome struct {
	Status  string `json:"status"`
	Message string `json:"message"`
}

func parseOutcome(data string) (result operationOutcome, ok bool) {
	return result, json.Unmarshal([]byte(data), &result) == nil
}

// notifyOperation tells the user how an operation ended. Cancelled ones are
// not news: the user stopped them.
func (a *App) notifyOperation(event, data string) {
	if !notifyingEvents[event] {
		return
	}
	result, ok := parseOutcome(data)
	if !ok {
		return
	}
	settings := a.GetNotificationSettings()
	var title string
	switch {
	case !settings.Enabled:
		return
	case result.Status == "completed" && settings.Finished:
		title = a.GetTranslation("backend.notification.finished", nil)
	case result.Status == "failed" && settings.Failed:
		title = a.GetTranslation("backend.notification.failed", nil)
	default:
		return
	}
	// Each operation keeps its own entry: a later success must not replace a failure.
	id := fmt.Sprintf("operation-%d", time.Now().UnixNano())
	go a.notify(id, title, notificationText(result.Message))
}

// notificationText shortens a log message and removes its leading emoji.
func notificationText(message string) string {
	text := strings.TrimSpace(strings.TrimLeftFunc(message, func(r rune) bool {
		return unicode.Is(unicode.So, r) || r == '\uFE0F' || unicode.IsSpace(r)
	}))
	if runes := []rune(text); len(runes) > maxNotificationLength {
		return string(runes[:maxNotificationLength]) + "…"
	}
	return text
}

// NotifyNewUpdates tells the user about updates a background check found.
// The frontend knows which ones are new and passes the translated texts.
func (a *App) NotifyNewUpdates(title, body string) {
	if settings := a.GetNotificationSettings(); settings.Enabled && settings.Updates {
		a.notify(updatesNotificationID, title, body)
	}
}

// GetNotificationSettings returns which notifications the user wants.
func (a *App) GetNotificationSettings() config.NotificationSettings {
	return a.config.Snapshot().Notifications
}

func (a *App) SetNotificationSettings(settings config.NotificationSettings) error {
	return a.config.Update(func(c *Config) { c.Notifications = settings })
}

// RequestNotificationPermission reports whether macOS lets WailBrew notify. It
// waits for the answer when macOS has not asked the user yet.
func (a *App) RequestNotificationPermission() bool {
	if a.notifier == nil {
		return false
	}
	allowed, err := a.notifier.RequestPermission()
	return err == nil && allowed
}

// OpenNotificationSettings opens WailBrew's notification settings of macOS.
func (a *App) OpenNotificationSettings() error {
	return system.OpenNotificationSettings()
}
