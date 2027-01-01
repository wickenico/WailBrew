package main

import (
	"os"
	"regexp"
	"testing"
)

// The start views offered in Settings are listed in the frontend, and the
// backend refuses to save any other, so both lists must agree.
func TestLandingTabsMatchTheFrontend(t *testing.T) {
	source, err := os.ReadFile("frontend/src/utils/landingTabs.ts")
	if err != nil {
		t.Fatal(err)
	}
	offered := regexp.MustCompile(`\{ id: "(\w+)"`).FindAllStringSubmatch(string(source), -1)
	if len(offered) != len(validLandingTabs) {
		t.Errorf("the frontend offers %d start views, the backend accepts %d", len(offered), len(validLandingTabs))
	}
	for _, tab := range offered {
		if !validLandingTabs[tab[1]] {
			t.Errorf("the backend refuses the start view %q", tab[1])
		}
	}
}
