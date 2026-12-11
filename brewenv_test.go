package main

import (
	"strings"
	"testing"
)

func TestBrewEnvPathFor(t *testing.T) {
	if got := brewEnvPathFor("/opt/homebrew/bin/brew"); got != brewEnvPath {
		t.Errorf("standard prefix changed PATH: %q", got)
	}
	if got := brewEnvPathFor(""); got != brewEnvPath {
		t.Errorf("empty path changed PATH: %q", got)
	}
	got := brewEnvPathFor("/Users/me/homebrew/bin/brew")
	if !strings.HasPrefix(got, "PATH=/Users/me/homebrew/sbin:/Users/me/homebrew/bin:") {
		t.Errorf("custom prefix not in front of PATH: %q", got)
	}
	if !strings.HasSuffix(got, strings.TrimPrefix(brewEnvPath, "PATH=")) {
		t.Errorf("standard PATH lost: %q", got)
	}
}
