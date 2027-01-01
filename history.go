package main

import (
	"fmt"
	"os"
	"sync"
	"time"

	"WailBrew/backend/history"
)

// historyEvents are the operations whose failures belong in the history.
var historyEvents = map[string]bool{
	"packageInstallComplete":   true,
	"packageUninstallComplete": true,
	"packageUpdateComplete":    true,
	"brewfileImportComplete":   true,
}

// historyRecorder decides when installed packages are compared, so each change
// is attributed to WailBrew or to something else.
type historyRecorder struct {
	store *history.Store

	mu      sync.Mutex // guards store and running
	running int

	// Separate from mu: failures arrive in the middle of an operation that can
	// hold App.configFolderMu, which a comparison waits for while holding mu.
	failuresMu sync.Mutex
	failures   []history.Entry
}

// beginPackageChange registers an operation that can change what is installed,
// for the quit confirmation and the history. The returned function must be
// called when it has finished: defer a.beginPackageChange()().
func (a *App) beginPackageChange() (end func()) {
	endGuard := a.quitGuard.begin()
	h := &a.history
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.running == 0 {
		a.compareInstalled(true) // what changed before is not WailBrew's doing
	}
	h.running++
	return sync.OnceFunc(func() {
		defer endGuard()
		h.mu.Lock()
		defer h.mu.Unlock()
		h.running--
		// While another operation still runs, packages can be half replaced.
		if h.running == 0 {
			a.compareInstalled(false)
		}
	})
}

// recordOutsideChanges adds what was changed without WailBrew, for example in a terminal.
func (a *App) recordOutsideChanges() {
	a.history.mu.Lock()
	defer a.history.mu.Unlock()
	if a.history.running == 0 {
		a.compareInstalled(true)
	}
}

// compareInstalled records the changes since the last call. The caller holds
// a.history.mu. The history is never worth failing an operation for.
func (a *App) compareInstalled(outside bool) {
	if a.history.store == nil || a.brewService == nil {
		return
	}
	state, err := a.brewService.GetInstalledVersions()
	if err != nil {
		fmt.Fprintf(os.Stderr, "Warning: failed to read installed versions for the history: %v\n", err)
		return
	}
	a.history.failuresMu.Lock()
	failures := a.history.failures
	a.history.failures = nil
	a.history.failuresMu.Unlock()

	a.configFolderMu.RLock()
	defer a.configFolderMu.RUnlock()
	added, err := a.history.store.Update(state, outside, failures)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Warning: failed to save the history: %v\n", err)
		return
	}
	if added && a.eventEmitter != nil {
		a.eventEmitter.Emit("historyChanged", "")
	}
}

// recordFailure keeps a failed operation until its end, when it is saved.
func (a *App) recordFailure(event, data string) {
	if !historyEvents[event] {
		return
	}
	result, ok := parseOutcome(data)
	if !ok || result.Status != "failed" {
		return
	}
	a.history.failuresMu.Lock()
	defer a.history.failuresMu.Unlock()
	a.history.failures = append(a.history.failures, history.Entry{
		Time:    time.Now().Format(time.RFC3339),
		Changes: []history.Change{},
		Error:   notificationText(result.Message),
	})
}

// GetHistory returns what was installed, updated and removed, newest first.
func (a *App) GetHistory() ([]history.Entry, error) {
	a.recordOutsideChanges()
	a.history.mu.Lock()
	defer a.history.mu.Unlock()
	a.configFolderMu.RLock()
	defer a.configFolderMu.RUnlock()
	return a.history.store.List()
}

// ClearHistory deletes all entries. Recording continues.
func (a *App) ClearHistory() error {
	a.history.mu.Lock()
	defer a.history.mu.Unlock()
	a.configFolderMu.RLock()
	defer a.configFolderMu.RUnlock()
	return a.history.store.Clear()
}
