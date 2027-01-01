package brew

import "testing"

func TestParseNameList_filtersDiagnosticsAndKeepsNames(t *testing.T) {
	output := []byte(`Warning: The following taps are not trusted:
example/tap

Homebrew is currently ignoring formulae from these taps.

firefox
node
python@3.12
`)

	results := parseNameList(output)
	if len(results) != 4 {
		t.Fatalf("expected 4 names (1 tap line + 3 formulae), got %d: %v", len(results), results)
	}

	if results[1] != "firefox" {
		t.Fatalf("expected firefox, got %q", results[1])
	}
}

func TestParseNameList_empty(t *testing.T) {
	if results := parseNameList(nil); len(results) != 0 {
		t.Fatalf("expected no names for empty output, got %v", results)
	}
}
