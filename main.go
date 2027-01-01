package main

import (
	"embed"
	"log"
	"runtime"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	service := NewApp()

	width, height := 1024, 768
	if service.config.WindowWidth >= 600 && service.config.WindowHeight >= 450 {
		width = service.config.WindowWidth
		height = service.config.WindowHeight
	}

	startState := application.WindowStateNormal
	if service.config.WindowMaximized {
		startState = application.WindowStateMaximised
	}

	app := application.New(application.Options{
		Name: "WailBrew",
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		ShouldQuit: service.shouldQuit,
		Mac: application.MacOptions{
			// registerWindowClosing quits instead: macOS would also terminate the
			// app when the window is only hidden to the menu bar.
			ApplicationShouldTerminateAfterLastWindowClosed: false,
		},
	})
	service.setApplication(app)
	app.RegisterService(application.NewService(service))

	// wailbrew:// links (see deeplink.go). macOS delivers them to the running
	// instance, including the one the link just launched.
	app.Event.OnApplicationEvent(events.Common.ApplicationLaunchedWithUrl, func(event *application.ApplicationEvent) {
		service.handleOpenURL(event.Context().URL())
	})

	windowOptions := application.WebviewWindowOptions{
		Name:               "main",
		Title:              "WailBrew",
		Width:              width,
		Height:             height,
		MinWidth:           600,
		MinHeight:          450,
		StartState:         startState,
		Frameless:          runtime.GOOS == "linux",
		BackgroundColour:   application.NewRGBA(27, 38, 54, 1),
		UseApplicationMenu: runtime.GOOS != "linux",
		URL:                "/",
		Mac: application.MacWindow{
			TitleBar: application.MacTitleBar{
				AppearsTransparent:   true,
				HideTitle:            true,
				FullSizeContent:      true,
				UseToolbar:           false,
				HideToolbarSeparator: false,
			},
			Appearance: application.DefaultAppearance,
		},
	}
	restorePosition := service.config.WindowX != 0 || service.config.WindowY != 0
	if restorePosition {
		windowOptions.InitialPosition = application.WindowXY
		windowOptions.X = service.config.WindowX
		windowOptions.Y = service.config.WindowY
	}

	mainWindow := app.Window.NewWithOptions(windowOptions)
	if restorePosition {
		// The screens are not known before the app runs. This event also fires
		// when the page reloads, which must not move the window again.
		var once sync.Once
		mainWindow.OnWindowEvent(events.Common.WindowRuntimeReady, func(*application.WindowEvent) {
			once.Do(func() { service.recoverOffscreenWindow(mainWindow) })
		})
	}
	service.registerWindowClosing(mainWindow)
	service.setMainWindow(mainWindow)
	service.setupTray()
	if runtime.GOOS != "linux" {
		app.Menu.Set(service.menu())
	}

	err := app.Run()
	if err != nil {
		log.Fatal(err)
	}
}
