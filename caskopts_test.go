package main

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"WailBrew/backend/config"
	"WailBrew/backend/system"
)

func TestBuildCaskOptsKeepsSpaces(t *testing.T) {
	tests := []struct {
		name string
		cfg  config.Config
		want []string
	}{
		{"app folder with a space", config.Config{CaskAppDir: "/Users/me/My Apps"}, []string{"--appdir=/Users/me/My Apps"}},
		{
			"the setting wins over a quoted custom option",
			config.Config{CaskAppDir: "/Apps", CustomCaskOpts: `--appdir="/Other Apps" --fontdir="/My Fonts"`},
			[]string{"--appdir=/Apps", "--fontdir=/My Fonts"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			app := &App{config: &tt.cfg}
			got, err := system.SplitShellWords(app.buildCaskOpts())
			if err != nil || !slices.Equal(got, tt.want) {
				t.Errorf("brew reads %q, %v; want %q", got, err, tt.want)
			}
		})
	}
}

func TestBuildCaskOptsLeavesPlainOptionsUnquoted(t *testing.T) {
	app := &App{config: &config.Config{CaskAppDir: "/Applications/Other", CustomCaskOpts: "--fontdir=~/Library/Fonts"}}
	if got, want := app.buildCaskOpts(), "--appdir=/Applications/Other --fontdir=~/Library/Fonts"; got != want {
		t.Errorf("buildCaskOpts() = %q, want %q", got, want)
	}
}

func TestGetCaskAppDir(t *testing.T) {
	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOMEBREW_CASK_OPTS", `--appdir="/Env Apps"`)
	tests := []struct {
		name string
		cfg  config.Config
		want string
	}{
		{"setting", config.Config{CaskAppDir: "/My Apps", CustomCaskOpts: "--appdir=/Other"}, "/My Apps"},
		{"custom options", config.Config{CustomCaskOpts: `--appdir="~/My Apps"`}, filepath.Join(home, "My Apps")},
		{"environment", config.Config{}, "/Env Apps"},
		// The custom options replace the environment variable.
		{"custom options without a folder", config.Config{CustomCaskOpts: "--no-binaries"}, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := (&App{config: &tt.cfg}).GetCaskAppDir(); got != tt.want {
				t.Errorf("GetCaskAppDir() = %q, want %q", got, tt.want)
			}
		})
	}
}

func TestSetCustomCaskOptsRejectsUnmatchedQuote(t *testing.T) {
	app := &App{config: &config.Config{CustomCaskOpts: "--no-binaries"}}
	if err := app.SetCustomCaskOpts(`--fontdir="/My Fonts`); err == nil {
		t.Error("an option Homebrew cannot parse was accepted")
	}
	if got := app.GetCustomCaskOpts(); got != "--no-binaries" {
		t.Errorf("options changed to %q", got)
	}
}
