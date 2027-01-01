package system

// Notifier shows system notifications.
type Notifier interface {
	// RequestPermission reports whether notifications may be shown. macOS asks
	// the user only the first time; later calls return that decision.
	RequestPermission() (bool, error)
	// Send shows a notification. One with the ID of an earlier notification
	// replaces it.
	Send(id, title, body string) error
}
