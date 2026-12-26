package main

import (
	"bytes"
	"image/png"
	"path/filepath"
	"testing"
)

func TestTrayLabel(t *testing.T) {
	for count, want := range map[int]string{-1: "", 0: "", 1: "1", 42: "42"} {
		if got := trayLabel(count); got != want {
			t.Errorf("trayLabel(%d) = %q, want %q", count, got, want)
		}
	}
}

func TestTrayIconIsTransparentPNG(t *testing.T) {
	img, err := png.Decode(bytes.NewReader(trayIcon))
	if err != nil {
		t.Fatal(err)
	}
	// A template icon only uses the alpha channel: opaque corners would show a box.
	if _, _, _, alpha := img.At(0, 0).RGBA(); alpha != 0 {
		t.Fatal("tray icon has no transparent background")
	}
}

func TestKeepInMenuBarSetting(t *testing.T) {
	t.Setenv("WAILBREW_CONFIG_FILE", filepath.Join(t.TempDir(), "config.json"))
	app := NewApp()
	app.tray = &trayMenu{}
	if app.keepsRunningInMenuBar() {
		t.Fatal("closing the window must quit by default")
	}
	if err := app.SetKeepInMenuBar(true); err != nil {
		t.Fatal(err)
	}
	if !app.keepsRunningInMenuBar() {
		t.Fatal("setting was not applied")
	}

	reloaded := NewApp()
	if !reloaded.GetKeepInMenuBar() {
		t.Fatal("setting was not saved")
	}
	if reloaded.keepsRunningInMenuBar() {
		t.Fatal("without a menu bar icon the window must not be hidden")
	}
}

func TestTrayUpdatesWithoutIcon(t *testing.T) {
	app := &App{}
	app.setTrayCount(3)
	app.translateTray()
	app.showMainWindow()
}
