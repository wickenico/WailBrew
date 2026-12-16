package main

import (
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"sync"
)

// DeepLinkScheme is the URL scheme WailBrew registers with macOS
// (build/config.yml → CFBundleURLTypes in build/darwin/Info.plist).
const DeepLinkScheme = "wailbrew"

// Deep link actions. Anything that changes the system only opens the usual
// confirmation dialog in the app; a link never installs or updates on its own.
const (
	DeepLinkInfo    = "info"    // wailbrew://info/<name>
	DeepLinkInstall = "install" // wailbrew://install/<name>
	DeepLinkUpdate  = "update"  // wailbrew://update
	DeepLinkCheck   = "check"   // wailbrew://check: refreshes the lists, shows the updatable view
	DeepLinkExport  = "export"  // wailbrew://export: opens the "save Brewfile" dialog
	DeepLinkImport  = "import"  // wailbrew://import: opens the Brewfile picker and its preview
)

// DeepLink is a parsed wailbrew:// URL handed to the frontend.
type DeepLink struct {
	Action string `json:"action"`
	Name   string `json:"name,omitempty"`
	// Cask is set by ?cask or ?cask=true; without it the frontend looks the
	// name up in the installed lists and otherwise treats it as a formula.
	Cask bool `json:"cask,omitempty"`
}

// packageNamePattern accepts formula/cask names and fully qualified tap names
// (user/tap/name). It rejects anything starting with "-" so a name can never
// turn into a brew flag.
var packageNamePattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9@+._-]*(?:/[A-Za-z0-9][A-Za-z0-9@+._-]*){0,2}$`)

const maxDeepLinkNameLength = 200

// parseDeepLink validates a wailbrew:// URL. The host is the action
// ("wailbrew://install/wget" → host "install", path "/wget").
func parseDeepLink(raw string) (DeepLink, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return DeepLink{}, fmt.Errorf("invalid URL: %w", err)
	}
	if !strings.EqualFold(u.Scheme, DeepLinkScheme) {
		return DeepLink{}, fmt.Errorf("unsupported scheme %q", u.Scheme)
	}

	action := strings.ToLower(u.Host)
	name := strings.Trim(u.Path, "/")
	if u.Opaque != "" {
		// "wailbrew:install/wget" without the slashes.
		action, name, _ = strings.Cut(u.Opaque, "/")
		action = strings.ToLower(action)
	}

	link := DeepLink{Action: action}
	switch action {
	case DeepLinkUpdate, DeepLinkCheck, DeepLinkExport, DeepLinkImport:
		if name != "" {
			return DeepLink{}, fmt.Errorf("%s takes no package name", action)
		}
		return link, nil
	case DeepLinkInfo, DeepLinkInstall:
		if len(name) > maxDeepLinkNameLength || !packageNamePattern.MatchString(name) {
			return DeepLink{}, fmt.Errorf("invalid package name %q", name)
		}
		link.Name = name
		query := u.Query()
		if query.Has("cask") {
			value := strings.ToLower(query.Get("cask"))
			link.Cask = value == "" || value == "1" || value == "true"
		}
		return link, nil
	default:
		return DeepLink{}, fmt.Errorf("unknown action %q", action)
	}
}

// deepLinkQueue holds a link until the frontend picks it up. A link that
// launches the app arrives before the UI is ready to listen, so the frontend
// asks for it on start and again whenever the backend signals a new one.
type deepLinkQueue struct {
	mu      sync.Mutex
	pending *DeepLink
}

func (q *deepLinkQueue) put(link DeepLink) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.pending = &link
}

func (q *deepLinkQueue) take() *DeepLink {
	q.mu.Lock()
	defer q.mu.Unlock()
	link := q.pending
	q.pending = nil
	return link
}

// handleOpenURL is called for every wailbrew:// URL macOS hands to the app.
func (a *App) handleOpenURL(raw string) {
	link, err := parseDeepLink(raw)
	if err != nil {
		if a.sessionLogManager != nil {
			a.sessionLogManager.Append(fmt.Sprintf("ERROR: ignored deep link %q: %v", raw, err))
		}
		return
	}
	if a.runDeepLinkAction(link) {
		return
	}
	a.deepLinks.put(link)

	if a.mainWindow != nil {
		a.mainWindow.UnMinimise()
		a.mainWindow.Show()
		a.mainWindow.Focus()
	}
	if a.eventEmitter != nil {
		a.eventEmitter.Emit("deepLinkPending", "")
	}
}

// runDeepLinkAction handles the links that need no package lookup in the
// frontend and reports whether it did. They reuse the menu's events and dialog,
// so they behave exactly like the matching Tools menu entries.
func (a *App) runDeepLinkAction(link DeepLink) bool {
	switch link.Action {
	case DeepLinkCheck, DeepLinkImport, DeepLinkExport:
	default:
		return false
	}
	if a.mainWindow != nil {
		a.mainWindow.UnMinimise()
		a.mainWindow.Show()
		a.mainWindow.Focus()
	}
	switch link.Action {
	case DeepLinkCheck:
		if a.eventEmitter != nil {
			a.eventEmitter.Emit("setView", "updatable")
			a.eventEmitter.Emit("refreshPackagesData", "")
		}
	case DeepLinkImport:
		if a.eventEmitter != nil {
			a.eventEmitter.Emit("importBrewfile", "")
		}
	case DeepLinkExport:
		// The save dialog blocks until it is closed.
		go a.PromptExportBrewfile()
	}
	return true
}

// TakePendingDeepLink returns the link that opened or was sent to the app, at
// most once, or nil when there is none.
func (a *App) TakePendingDeepLink() *DeepLink {
	return a.deepLinks.take()
}
