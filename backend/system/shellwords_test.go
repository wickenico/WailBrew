package system

import (
	"slices"
	"testing"
)

func TestSplitShellWords(t *testing.T) {
	tests := []struct {
		in   string
		want []string
	}{
		{"", nil},
		{"  --appdir=/Applications   --no-binaries ", []string{"--appdir=/Applications", "--no-binaries"}},
		{`--fontdir="/My Fonts" '--appdir=/My Apps'`, []string{"--fontdir=/My Fonts", "--appdir=/My Apps"}},
		{`--fontdir=/My\ Fonts`, []string{"--fontdir=/My Fonts"}},
		{`"a\"b\c" 'd\e' ''`, []string{`a"b\c`, `d\e`, ""}},
	}
	for _, tt := range tests {
		got, err := SplitShellWords(tt.in)
		if err != nil || !slices.Equal(got, tt.want) {
			t.Errorf("SplitShellWords(%q) = %q, %v; want %q", tt.in, got, err, tt.want)
		}
	}
	for _, in := range []string{`--appdir="/My Apps`, "it's", `end\`} {
		if got, err := SplitShellWords(in); err == nil {
			t.Errorf("SplitShellWords(%q) = %q, want an error", in, got)
		}
	}
}

func TestQuoteShellWord(t *testing.T) {
	if got := QuoteShellWord("--fontdir=~/Library/Fonts"); got != "--fontdir=~/Library/Fonts" {
		t.Errorf("a plain word was changed to %q", got)
	}
	for _, word := range []string{"", "--appdir=/My Apps", "Bob's $HOME", `a"b\c`, "/Büro Äpps"} {
		got, err := SplitShellWords(QuoteShellWord(word))
		if err != nil || !slices.Equal(got, []string{word}) {
			t.Errorf("%q read back as %q, %v", word, got, err)
		}
	}
}
