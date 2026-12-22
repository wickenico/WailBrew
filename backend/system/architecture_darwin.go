package system

import (
	"runtime"
	"syscall"
)

// GetSystemArchitecture returns the hardware architecture, not just the
// architecture of the running WailBrew process (which may run under Rosetta).
func GetSystemArchitecture() string {
	if arm64, err := syscall.SysctlUint32("hw.optional.arm64"); err == nil && arm64 == 1 {
		return "arm64"
	}
	if translated, err := syscall.SysctlUint32("sysctl.proc_translated"); err == nil && translated == 1 {
		return "arm64"
	}
	return runtime.GOARCH
}
