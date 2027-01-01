package main

import (
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func TestIsReachable(t *testing.T) {
	primary := application.Rect{X: 0, Y: 25, Width: 1512, Height: 920}
	left := application.Rect{X: -1920, Y: 0, Width: 1920, Height: 1055}
	above := application.Rect{X: 0, Y: -1440, Width: 2560, Height: 1415}

	tests := []struct {
		name    string
		x, y    int
		screens []application.Rect
		want    bool
	}{
		{"primary screen", 100, 100, []application.Rect{primary}, true},
		{"screen to the left", -1800, 100, []application.Rect{primary, left}, true},
		{"screen above", 200, -1300, []application.Rect{primary, above}, true},
		{"title bar above, rest below", 200, -60, []application.Rect{primary, above}, true},
		{"left screen disconnected", -1800, 100, []application.Rect{primary}, false},
		{"upper screen disconnected", 200, -1300, []application.Rect{primary}, false},
		{"far right screen disconnected", 3000, 100, []application.Rect{primary}, false},
		{"only a sliver left", 1490, 100, []application.Rect{primary}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			window := application.Rect{X: tt.x, Y: tt.y, Width: 1024, Height: 768}
			if got := isReachable(window, tt.screens); got != tt.want {
				t.Errorf("isReachable(%+v) = %v, want %v", window, got, tt.want)
			}
		})
	}
}
