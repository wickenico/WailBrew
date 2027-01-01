package main

import (
	"context"
	"testing"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"WailBrew/backend/brew"
	"WailBrew/i18n"
)

func TestQuitGuardCheck(t *testing.T) {
	var g quitGuard
	expect := func(step string, want quitDecision) {
		t.Helper()
		if got := g.check(); got != want {
			t.Fatalf("%s: check() = %v, want %v", step, got, want)
		}
	}

	expect("idle", quitAllow)

	endFirst := g.begin()
	endSecond := g.begin()
	expect("running", quitAsk)
	expect("already asking", quitWait)

	g.answer(false)
	expect("asks again after cancel", quitAsk)
	g.answer(false)

	endFirst()
	endFirst() // must not count twice
	expect("one of two still running", quitAsk)
	g.answer(false)

	endSecond()
	expect("all finished", quitAllow)

	g.begin()
	expect("running again", quitAsk)
	g.answer(true)
	expect("confirmed", quitAllow)
	expect("stays confirmed", quitAllow)
}

func TestQuitGuardFinishedWhileAsking(t *testing.T) {
	var g quitGuard
	end := g.begin()
	g.check()
	end()
	if got := g.check(); got != quitAllow {
		t.Errorf("check() = %v, want quitAllow", got)
	}
}

// newQuitTestApp returns an App whose quit dialog hands its answer function to
// the test instead of opening.
func newQuitTestApp() (*App, chan func(bool)) {
	asked := make(chan func(bool), 10)
	return &App{askQuit: func(answer func(bool)) { asked <- answer }}, asked
}

func receive[T any](t *testing.T, ch <-chan T, what string) T {
	t.Helper()
	select {
	case v := <-ch:
		return v
	case <-time.After(5 * time.Second):
		t.Fatalf("timed out waiting for %s", what)
		panic("unreachable")
	}
}

func TestRequestQuitIdle(t *testing.T) {
	app, asked := newQuitTestApp()
	if !app.requestQuit(func() { t.Error("proceed called although quitting was allowed") }) {
		t.Error("requestQuit() = false while idle")
	}
	if len(asked) != 0 {
		t.Error("asked while idle")
	}
}

func TestRequestQuitAsksOnce(t *testing.T) {
	app, asked := newQuitTestApp()
	defer app.quitGuard.begin()()
	proceeded := make(chan struct{}, 10)
	proceed := func() { proceeded <- struct{}{} }

	for range 2 {
		if app.requestQuit(proceed) {
			t.Fatal("requestQuit() = true during an operation")
		}
	}
	receive(t, asked, "the question")(false)
	if app.requestQuit(proceed) {
		t.Fatal("requestQuit() = true after cancelling")
	}
	// Had the second request asked too, its answer function would come first
	// and leave one more in the channel.
	answer := receive(t, asked, "the question after cancelling")
	if len(asked) != 0 || len(proceeded) != 0 {
		t.Fatalf("asked %d times too often, proceeded %d times", len(asked), len(proceeded))
	}

	answer(true)
	receive(t, proceeded, "proceed")
	if !app.shouldQuit() {
		t.Error("shouldQuit() = false after confirming")
	}
}

func TestConfirmWindowClosing(t *testing.T) {
	app, asked := newQuitTestApp()
	end := app.quitGuard.begin()

	event := application.NewWindowEvent()
	app.confirmWindowClosing(event)
	if !event.IsCancelled() {
		t.Error("window closes during an operation")
	}
	receive(t, asked, "the question")(false)
	end()

	event = application.NewWindowEvent()
	app.confirmWindowClosing(event)
	if event.IsCancelled() {
		t.Error("window does not close while idle")
	}
	// The window is gone, so nothing may hold the app back any more.
	app.quitGuard.begin()
	if !app.shouldQuit() {
		t.Error("shouldQuit() = false after the window closed")
	}
}

// quitProbeService reports whether quitting would need a confirmation while
// one of its methods runs.
type quitProbeService struct {
	brew.Service
	probe func()
}

func (s quitProbeService) InstallBrewPackage(context.Context, string, bool) string {
	s.probe()
	return ""
}

func (s quitProbeService) RemoveBrewPackage(context.Context, string, bool, bool, bool) string {
	s.probe()
	return ""
}

func (s quitProbeService) UpdateAllBrewPackages(context.Context, string) string {
	s.probe()
	return ""
}

func (s quitProbeService) RestoreSnapshot(context.Context, string, bool) string {
	s.probe()
	return ""
}

func (s quitProbeService) UpdateBrewDatabase() error {
	s.probe()
	return nil
}

func (quitProbeService) GetBrewUpdatablePackages() ([]brew.OutdatedPackage, error) {
	return nil, nil
}

func (s quitProbeService) GetBrewPackages() ([]brew.InstalledPackage, error) {
	s.probe()
	return nil, nil
}

func TestOnlyMutatingOperationsNeedConfirmation(t *testing.T) {
	tests := []struct {
		name string
		call func(*App)
		want quitDecision
	}{
		{"install", func(a *App) { a.InstallBrewPackage("wget", false) }, quitAsk},
		{"uninstall", func(a *App) { a.RemoveBrewPackage("wget", false, false, false) }, quitAsk},
		{"upgrade all", func(a *App) { a.UpdateAllBrewPackages("") }, quitAsk},
		{"restore snapshot", func(a *App) { a.RestoreSnapshot("x", false) }, quitAsk},
		{"database refresh", func(a *App) { _, _ = a.GetBrewUpdatablePackagesWithUpdate() }, quitAllow},
		{"list packages", func(a *App) { _, _ = a.GetBrewPackages() }, quitAllow},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			app := &App{}
			var got []quitDecision
			app.brewService = quitProbeService{probe: func() { got = append(got, app.quitGuard.check()) }}
			tt.call(app)
			if len(got) != 1 || got[0] != tt.want {
				t.Errorf("during the call: %v, want [%v]", got, tt.want)
			}
			if after := app.quitGuard.check(); after != quitAllow {
				t.Errorf("after the call: %v, want quitAllow", after)
			}
		})
	}
}

func TestQuitDialogIsTranslated(t *testing.T) {
	entries, err := i18nFS.ReadDir("frontend/src/i18n/locales")
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		lang := entry.Name()[:len(entry.Name())-len(".json")]
		translations, err := i18n.Load(lang)
		if err != nil {
			t.Fatal(err)
		}
		for _, key := range []string{
			"menu.app.quitConfirmTitle", "menu.app.quitConfirmMessage", "menu.app.quitConfirmButton", "buttons.cancel",
		} {
			if translations[key] == "" {
				t.Errorf("%s: missing %s", lang, key)
			}
		}
	}
}
