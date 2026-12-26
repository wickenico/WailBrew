package main

import (
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// quitDecision is what to do with a request to quit.
type quitDecision int

const (
	quitAllow quitDecision = iota // quit right away
	quitAsk                       // ask the user first
	quitWait                      // the user is already being asked
)

// quitGuard decides whether quitting needs a confirmation. It counts the
// operations that change the Homebrew installation instead of looking at the
// running processes, so background checks never cause a prompt and the steps
// between two brew runs of one operation still do.
type quitGuard struct {
	mu       sync.Mutex
	running  int
	asking   bool
	approved bool
}

// begin registers a mutating operation. The returned function must be called
// when it has finished: defer a.quitGuard.begin()().
func (g *quitGuard) begin() (end func()) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.running++
	return sync.OnceFunc(func() {
		g.mu.Lock()
		defer g.mu.Unlock()
		g.running--
	})
}

// check decides about a request to quit. After quitAsk the caller must ask the
// user and report the result with answer.
func (g *quitGuard) check() quitDecision {
	g.mu.Lock()
	defer g.mu.Unlock()
	switch {
	case g.approved || g.running == 0:
		return quitAllow
	case g.asking:
		return quitWait
	default:
		g.asking = true
		return quitAsk
	}
}

// answer records the user's reply to the confirmation.
func (g *quitGuard) answer(quit bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.asking = false
	g.approved = quit
}

// approve lets every later request to quit pass. Call it once there is no way
// back, such as when the last window is closing.
func (g *quitGuard) approve() {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.approved = true
}

// requestQuit reports whether the app may quit right away. If an operation is
// running it returns false without blocking, asks the user, and calls proceed
// once they confirm.
func (a *App) requestQuit(proceed func()) bool {
	switch a.quitGuard.check() {
	case quitAllow:
		return true
	case quitAsk:
		ask := a.askQuit
		if ask == nil {
			ask = a.showQuitDialog
		}
		// Off the main thread: ShouldQuit runs on it and has to return before
		// the dialog opens.
		go ask(func(quit bool) {
			a.quitGuard.answer(quit)
			if quit {
				go proceed()
			}
		})
	}
	return false
}

// shouldQuit is the ShouldQuit hook. Cmd+Q, the app and menu bar menus, the
// Dock, closing the window on macOS and logging out all end up here.
func (a *App) shouldQuit() bool {
	return a.requestQuit(a.quit)
}

func (a *App) quit() {
	if a.wailsApp != nil {
		a.wailsApp.Quit()
	}
}

// confirmWindowClosing asks before the window closes, on platforms where that
// quits the app. ShouldQuit would be too late there: it only runs after the
// last window is gone. macOS keeps the window and quits through ShouldQuit.
func (a *App) confirmWindowClosing(event *application.WindowEvent) {
	if !a.requestQuit(a.quit) {
		event.Cancel()
		return
	}
	a.quitGuard.approve()
}

func (a *App) showQuitDialog(answer func(quit bool)) {
	// Quitting from the menu bar icon or the Dock does not activate the app, and
	// the dialog would open behind other windows.
	a.showMainWindow()
	t := func(key string) string { return a.GetTranslation(key, nil) }
	dialog := a.wailsApp.Dialog.Question().
		SetTitle(t("menu.app.quitConfirmTitle")).
		SetMessage(t("menu.app.quitConfirmMessage"))
	dialog.AddButton(t("menu.app.quitConfirmButton")).OnClick(func() { answer(true) })
	cancel := dialog.AddButton(t("buttons.cancel")).OnClick(func() { answer(false) })
	dialog.SetDefaultButton(cancel)
	dialog.SetCancelButton(cancel)
	dialog.Show()
}
