package system

import "testing"

func TestMacOSReleaseNameForVersion(t *testing.T) {
	for _, test := range []struct{ version, want string }{
		{"27.3", "Golden Gate"},
		{"26.7.4", "Tahoe"},
		{"15.8.4", "Sequoia"},
		{"99.0", ""},
	} {
		got, err := macOSReleaseNameForVersion(test.version)
		if err != nil || got != test.want {
			t.Errorf("release for %s = %q, %v; want %q", test.version, got, err, test.want)
		}
	}
}
