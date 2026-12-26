package main

import (
	_ "embed"
	"runtime"
	"strconv"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed build/darwin/trayicon.png
var trayIcon []byte

// trayMenu is the macOS menu bar icon. It shows the number of outdated
// packages next to the icon and offers the most common actions.
type trayMenu struct {
	tray      *application.SystemTray
	open      *application.MenuItem
	check     *application.MenuItem
	updateAll *application.MenuItem
	quit      *application.MenuItem
}

// setupTray adds the menu bar icon. Call it on the main thread before app.Run.
func (a *App) setupTray() {
	if runtime.GOOS != "darwin" {
		return
	}

	menu := a.wailsApp.NewMenu()
	add := func(callback func()) *application.MenuItem {
		return menu.Add("").OnClick(func(*application.Context) { callback() })
	}
	t := &trayMenu{tray: a.wailsApp.SystemTray.New()}
	t.open = add(a.showMainWindow)
	menu.AddSeparator()
	// Like wailbrew:// links: they open the window and never update without
	// the usual confirmation.
	t.check = add(func() { a.openDeepLink(DeepLink{Action: DeepLinkCheck}) })
	t.updateAll = add(func() { a.openDeepLink(DeepLink{Action: DeepLinkUpdate}) }).SetEnabled(false)
	menu.AddSeparator()
	t.quit = add(a.wailsApp.Quit)

	t.tray.SetTemplateIcon(trayIcon)
	t.tray.SetMenu(menu)
	a.tray = t
	a.translateTray()
}

// translateTray applies the current language. Call it on the main thread.
func (a *App) translateTray() {
	if a.tray == nil {
		return
	}
	a.tray.open.SetLabel(a.GetTranslation("menu.tray.open", nil))
	a.tray.check.SetLabel(a.GetTranslation("menu.tray.checkPackages", nil))
	a.tray.updateAll.SetLabel(a.GetTranslation("menu.tray.updateAll", nil))
	a.tray.quit.SetLabel(a.GetTranslation("menu.app.quit", nil))
}

// setTrayCount shows the number of outdated packages.
func (a *App) setTrayCount(count int) {
	if a.tray == nil {
		return
	}
	a.tray.tray.SetLabel(trayLabel(count))
	application.InvokeSync(func() { a.tray.updateAll.SetEnabled(count > 0) })
}

func trayLabel(count int) string {
	if count <= 0 {
		return ""
	}
	return strconv.Itoa(count)
}

// showMainWindow brings the window to the front, also when it was closed to
// the menu bar.
func (a *App) showMainWindow() {
	if a.mainWindow == nil {
		return
	}
	a.hideAfterFullscreen.Store(false)
	a.mainWindow.UnMinimise()
	a.mainWindow.Show()
	a.mainWindow.Focus()
}

// keepsRunningInMenuBar reports whether closing the window only hides it.
func (a *App) keepsRunningInMenuBar() bool {
	return a.tray != nil && a.GetKeepInMenuBar()
}

// registerWindowClosing saves the geometry when the window closes and, if the
// user wants that, hides the window instead of quitting.
func (a *App) registerWindowClosing(window *application.WebviewWindow) {
	window.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		a.persistWindowGeometry()
		if runtime.GOOS != "darwin" {
			a.confirmWindowClosing(event) // the app quits with its last window
			return
		}
		event.Cancel()
		if !a.keepsRunningInMenuBar() {
			a.wailsApp.Quit()
			return
		}
		if window.IsFullscreen() {
			// Hiding a fullscreen window leaves an empty black Space behind.
			a.hideAfterFullscreen.Store(true)
			window.UnFullscreen()
			return
		}
		window.Hide()
	})
	window.OnWindowEvent(events.Common.WindowUnFullscreen, func(*application.WindowEvent) {
		if a.hideAfterFullscreen.CompareAndSwap(true, false) {
			window.Hide()
		}
	})
}

// GetKeepInMenuBar returns whether WailBrew keeps running in the macOS menu
// bar after its window was closed.
func (a *App) GetKeepInMenuBar() bool {
	return a.config.Snapshot().KeepInMenuBar
}

func (a *App) SetKeepInMenuBar(val bool) error {
	return a.config.Update(func(c *Config) { c.KeepInMenuBar = val })
}
