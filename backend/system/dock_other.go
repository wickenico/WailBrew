//go:build !darwin

package system

// SetDockBadgeCount is a no-op on non-macOS platforms
func SetDockBadgeCount(_ int) {}
