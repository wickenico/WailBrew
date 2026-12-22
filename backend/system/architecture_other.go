//go:build !darwin

package system

import "runtime"

func GetSystemArchitecture() string {
	return runtime.GOARCH
}
