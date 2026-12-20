package brew

import (
	"reflect"
	"testing"
)

func TestBuildUninstallArgs(t *testing.T) {
	tests := []struct {
		name     string
		pkg      string
		zap      bool
		isCask   bool
		force    bool
		expected []string
	}{
		{"formula", "wget", false, false, false, []string{"uninstall", "wget"}},
		{"formula with zap requested", "wget", true, false, false, []string{"uninstall", "wget"}},
		{"formula with force requested", "wget", false, false, true, []string{"uninstall", "wget"}},
		{"cask without zap", "firefox", false, true, false, []string{"uninstall", "--cask", "firefox"}},
		{"cask sharing a renamed formula token", "onedrive", false, true, false, []string{"uninstall", "--cask", "onedrive"}},
		{"cask with zap", "firefox", true, true, false, []string{"uninstall", "--zap", "--cask", "firefox"}},
		{"cask with zap and force", "openmtp", true, true, true, []string{"uninstall", "--zap", "--force", "--cask", "openmtp"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := BuildUninstallArgs(tt.pkg, tt.zap, tt.isCask, tt.force)
			if !reflect.DeepEqual(got, tt.expected) {
				t.Errorf("BuildUninstallArgs() = %v, want %v", got, tt.expected)
			}
		})
	}
}

func TestBuildUpgradeArgs(t *testing.T) {
	tests := []struct {
		name         string
		pkg          string
		isCask       bool
		outdatedFlag string
		force        bool
		expected     []string
	}{
		{"formula ignores greedy", "wget", false, OutdatedFlagGreedy, false, []string{"upgrade", "wget"}},
		{"cask standard mode", "firefox", true, OutdatedFlagNone, false, []string{"upgrade", "--cask", "firefox"}},
		{"cask sharing a renamed formula token", "onedrive", true, OutdatedFlagNone, false, []string{"upgrade", "--cask", "onedrive"}},
		{"cask greedy", "firefox", true, OutdatedFlagGreedy, false, []string{"upgrade", "--cask", "--greedy", "firefox"}},
		{"cask greedy auto updates", "firefox", true, OutdatedFlagGreedyAutoUpdate, false, []string{"upgrade", "--cask", "--greedy-auto-updates", "firefox"}},
		{"tap-qualified cask", "stablyai/orca/orca", true, OutdatedFlagGreedyAutoUpdate, false, []string{"upgrade", "--cask", "--greedy-auto-updates", "stablyai/orca/orca"}},
		{"cask retry with force", "firefox", true, OutdatedFlagGreedyAutoUpdate, true, []string{"upgrade", "--cask", "--greedy-auto-updates", "--force", "firefox"}},
		{"formula retry with force", "wget", false, OutdatedFlagNone, true, []string{"upgrade", "--force", "wget"}},
		{"unknown flag adds nothing", "firefox", true, "bogus", false, []string{"upgrade", "--cask", "firefox"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := BuildUpgradeArgs(tt.pkg, tt.isCask, tt.outdatedFlag, tt.force)
			if !reflect.DeepEqual(got, tt.expected) {
				t.Errorf("BuildUpgradeArgs() = %v, want %v", got, tt.expected)
			}
		})
	}
}

func TestBuildUpgradeSelectedArgs(t *testing.T) {
	tests := []struct {
		name     string
		pkgs     []string
		isCask   bool
		expected []string
	}{
		{"single formula", []string{"wget"}, false, []string{"upgrade", "wget"}},
		{"multiple formulae", []string{"wget", "jq"}, false, []string{"upgrade", "wget", "jq"}},
		{"casks", []string{"onedrive", "firefox"}, true, []string{"upgrade", "--cask", "onedrive", "firefox"}},
		{"empty", nil, false, []string{"upgrade"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := BuildUpgradeSelectedArgs(tt.pkgs, tt.isCask)
			if !reflect.DeepEqual(got, tt.expected) {
				t.Errorf("BuildUpgradeSelectedArgs() = %v, want %v", got, tt.expected)
			}
		})
	}
}

func TestBuildUpgradeAllArgs(t *testing.T) {
	tests := []struct {
		name         string
		outdatedFlag string
		expected     []string
	}{
		{"standard", OutdatedFlagNone, []string{"upgrade"}},
		{"greedy", OutdatedFlagGreedy, []string{"upgrade", "--greedy"}},
		{"greedy auto updates", OutdatedFlagGreedyAutoUpdate, []string{"upgrade", "--greedy-auto-updates"}},
		{"empty flag", "", []string{"upgrade"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := BuildUpgradeAllArgs(tt.outdatedFlag)
			if !reflect.DeepEqual(got, tt.expected) {
				t.Errorf("BuildUpgradeAllArgs() = %v, want %v", got, tt.expected)
			}
		})
	}
}

func TestBuildUpgradeAllArgsPackageType(t *testing.T) {
	tests := []struct {
		name         string
		outdatedFlag string
		packageType  string
		expected     []string
	}{
		{"formula omits greedy-auto-updates", OutdatedFlagGreedyAutoUpdate, "formula", []string{"upgrade", "--formula"}},
		{"formula omits greedy", OutdatedFlagGreedy, "formula", []string{"upgrade", "--formula"}},
		{"cask keeps greedy-auto-updates", OutdatedFlagGreedyAutoUpdate, "cask", []string{"upgrade", "--greedy-auto-updates", "--cask"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := BuildUpgradeAllArgs(tt.outdatedFlag, tt.packageType)
			if !reflect.DeepEqual(got, tt.expected) {
				t.Errorf("BuildUpgradeAllArgs() = %v, want %v", got, tt.expected)
			}
		})
	}
}

func TestBuildTapArgs(t *testing.T) {
	tests := []struct {
		name     string
		tap      string
		url      string
		expected []string
	}{
		{"without url", "homebrew/cask", "", []string{"tap", "homebrew/cask"}},
		{"with url", "user/repo", "https://github.com/user/repo", []string{"tap", "user/repo", "https://github.com/user/repo"}},
		{"whitespace url is dropped", "user/repo", "   ", []string{"tap", "user/repo"}},
		{"url is trimmed", "user/repo", " git@github.com:user/repo.git ", []string{"tap", "user/repo", "git@github.com:user/repo.git"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := BuildTapArgs(tt.tap, tt.url)
			if !reflect.DeepEqual(got, tt.expected) {
				t.Errorf("BuildTapArgs() = %v, want %v", got, tt.expected)
			}
		})
	}
}

func TestBuildUntapAndTrustArgs(t *testing.T) {
	if got, want := BuildUntapArgs("user/repo", false), []string{"untap", "user/repo"}; !reflect.DeepEqual(got, want) {
		t.Errorf("BuildUntapArgs() = %v, want %v", got, want)
	}
	if got, want := BuildTrustArgs("user/repo"), []string{"trust", "user/repo"}; !reflect.DeepEqual(got, want) {
		t.Errorf("BuildTrustArgs() = %v, want %v", got, want)
	}
	if got, want := BuildInstallArgs("wget", false), []string{"install", "wget"}; !reflect.DeepEqual(got, want) {
		t.Errorf("BuildInstallArgs() = %v, want %v", got, want)
	}
	if got, want := BuildInstallArgs("1password", true), []string{"install", "--cask", "1password"}; !reflect.DeepEqual(got, want) {
		t.Errorf("BuildInstallArgs() = %v, want %v", got, want)
	}
}

func TestBuildPinAndUnpinArgs(t *testing.T) {
	if got, want := BuildPinArgs("wget"), []string{"pin", "wget"}; !reflect.DeepEqual(got, want) {
		t.Errorf("BuildPinArgs() = %v, want %v", got, want)
	}
	if got, want := BuildUnpinArgs("wget"), []string{"unpin", "wget"}; !reflect.DeepEqual(got, want) {
		t.Errorf("BuildUnpinArgs() = %v, want %v", got, want)
	}
}

func TestFormatCommand(t *testing.T) {
	tests := []struct {
		name     string
		args     []string
		expected string
	}{
		{"simple", []string{"uninstall", "wget"}, "brew uninstall wget"},
		{"flags", []string{"uninstall", "--zap", "--cask", "firefox"}, "brew uninstall --zap --cask firefox"},
		{"tap with url", []string{"tap", "user/repo", "https://github.com/user/repo"}, "brew tap user/repo https://github.com/user/repo"},
		{"no args", nil, "brew"},
		{"quotes whitespace", []string{"install", "weird name"}, "brew install 'weird name'"},
		{"quotes shell metacharacters", []string{"install", "a;rm -rf /"}, "brew install 'a;rm -rf /'"},
		{"escapes single quote", []string{"install", "it's"}, `brew install 'it'\''s'`},
		{"empty arg", []string{"install", ""}, "brew install ''"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := FormatCommand(tt.args); got != tt.expected {
				t.Errorf("FormatCommand() = %q, want %q", got, tt.expected)
			}
		})
	}
}

func TestBuildBundleInstallArgs(t *testing.T) {
	tests := []struct {
		name     string
		filePath string
		cleanup  bool
		expected []string
	}{
		{"additive import", "/tmp/Brewfile", false, []string{"bundle", "install", "--file=/tmp/Brewfile"}},
		{"import with cleanup", "/tmp/Brewfile", true, []string{"bundle", "install", "--file=/tmp/Brewfile", "--force-cleanup"}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := BuildBundleInstallArgs(tt.filePath, tt.cleanup)
			if !reflect.DeepEqual(got, tt.expected) {
				t.Errorf("BuildBundleInstallArgs() = %v, want %v", got, tt.expected)
			}
		})
	}
}

func TestParseBrewCommand(t *testing.T) {
	tests := []struct {
		name      string
		command   string
		expected  []string
		wantError bool
	}{
		{"doctor suggestion", "brew install libassuan libgpg-error pinentry-mac", []string{"install", "libassuan", "libgpg-error", "pinentry-mac"}, false},
		{"quoted argument", `brew install "formula with spaces"`, []string{"install", "formula with spaces"}, false},
		{"escaped whitespace", `brew install formula\ with\ spaces`, []string{"install", "formula with spaces"}, false},
		{"shell syntax stays an argument", `brew install foo; rm`, []string{"install", "foo;", "rm"}, false},
		{"not brew", "sudo brew install wget", nil, true},
		{"no subcommand", "brew", nil, true},
		{"install without package", "brew install", nil, true},
		{"missing needs no target", "brew missing", []string{"missing"}, false},
		{"unterminated quote", `brew install "wget`, nil, true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := ParseBrewCommand(tt.command)
			if (err != nil) != tt.wantError {
				t.Fatalf("ParseBrewCommand() error = %v, wantError %v", err, tt.wantError)
			}
			if !reflect.DeepEqual(got, tt.expected) {
				t.Errorf("ParseBrewCommand() = %v, want %v", got, tt.expected)
			}
		})
	}
}
