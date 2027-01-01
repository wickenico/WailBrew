package brew

import "testing"

func TestStartupLocalDataDoesNotRequireDatabaseOrOutdatedService(t *testing.T) {
	runner := &fakeRunner{
		stdout: map[string]string{
			"list --formula --versions":  "jq 1.7\n",
			"info --json=v2 --installed": `{"formulae":[{"name":"jq","installed":[{"installed_on_request":true}]}],"casks":[{"token":"demo","installed":"1.0"}]}`,
			"tap":                        "owner/tools\n",
			"leaves":                     "jq\n",
		},
	}
	// The initial lists must work independently of the services that may
	// need fresh remote metadata.
	startup := NewStartupService(newTestListService(runner, nil), nil, nil)
	data := startup.GetStartupLocalData()
	if len(data.Packages) != 1 || data.Packages[0].Name != "jq" {
		t.Fatalf("installed formulae: %v", data.Packages)
	}
	if len(data.Casks) != 1 || data.Casks[0].Name != "demo" {
		t.Fatalf("installed casks: %v", data.Casks)
	}
	if len(data.Taps) != 1 || data.Taps[0].Name != "owner/tools" || len(data.Leaves) != 1 || data.Leaves[0] != "jq" {
		t.Fatalf("local taps and leaves: %v, %v", data.Taps, data.Leaves)
	}
	if len(data.Updatable) != 0 {
		t.Fatalf("initial local load must not report outdated data: %v", data.Updatable)
	}
}
