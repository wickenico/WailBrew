//go:build darwin

package system

import (
	"context"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/services/notifications"
)

// The bundle identifier in build/darwin/Info.plist selects WailBrew's own page.
const notificationSettingsURL = "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=io.github.wickenico.wailbrew"

type macNotifier struct {
	service *notifications.NotificationService
}

// NewNotifier connects to the macOS notification center. It fails outside an
// app bundle. onClick receives the ID of a clicked notification, including the
// one that launched the app.
//
// The Wails service is started here instead of being registered with the app,
// because an error of a registered service would prevent WailBrew from starting.
func NewNotifier(ctx context.Context, onClick func(id string)) (Notifier, error) {
	service := notifications.New()
	service.OnNotificationResponse(func(result notifications.NotificationResult) {
		if result.Error == nil && result.Response.ActionIdentifier == notifications.DefaultActionIdentifier {
			// macOS waits for this callback on the main thread.
			go onClick(result.Response.ID)
		}
	})
	if err := service.ServiceStartup(ctx, application.ServiceOptions{}); err != nil {
		return nil, err
	}
	return &macNotifier{service: service}, nil
}

func (n *macNotifier) RequestPermission() (bool, error) {
	return n.service.RequestNotificationAuthorization()
}

func (n *macNotifier) Send(id, title, body string) error {
	return n.service.SendNotification(notifications.NotificationOptions{ID: id, Title: title, Body: body})
}

// OpenNotificationSettings opens System Settings › Notifications › WailBrew.
func OpenNotificationSettings() error {
	return Run(Command("/usr/bin/open", notificationSettingsURL))
}
