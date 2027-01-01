//go:build !darwin

package system

import (
	"context"
	"errors"
)

// NewNotifier always fails: notifications are only supported on macOS.
func NewNotifier(context.Context, func(id string)) (Notifier, error) {
	return nil, errors.New("notifications are only supported on macOS")
}

// OpenNotificationSettings is a no-op on non-macOS platforms.
func OpenNotificationSettings() error {
	return nil
}
