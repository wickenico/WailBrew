package system

import (
	"errors"
	"regexp"
	"strings"
)

// SplitShellWords splits a string into words the way a POSIX shell does
// (quotes and backslashes, no expansion). Homebrew reads HOMEBREW_CASK_OPTS
// with the same rules.
func SplitShellWords(s string) ([]string, error) {
	var words []string
	var word strings.Builder
	inWord := false
	var quote rune
	runes := []rune(s)

	for i := 0; i < len(runes); i++ {
		r := runes[i]
		switch {
		case quote == '\'':
			if r == quote {
				quote = 0
			} else {
				word.WriteRune(r)
			}
		case r == '\\':
			if i+1 == len(runes) {
				return nil, errors.New("unfinished escape at the end")
			}
			i++
			// Within double quotes a backslash only escapes these characters.
			if quote == '"' && !strings.ContainsRune("$`\"\\\n", runes[i]) {
				word.WriteRune('\\')
			}
			word.WriteRune(runes[i])
			inWord = true
		case quote == '"':
			if r == quote {
				quote = 0
			} else {
				word.WriteRune(r)
			}
		case r == '\'' || r == '"':
			quote = r
			inWord = true
		case strings.ContainsRune(" \t\r\n", r):
			if inWord {
				words = append(words, word.String())
				word.Reset()
				inWord = false
			}
		default:
			word.WriteRune(r)
			inWord = true
		}
	}
	if quote != 0 {
		return nil, errors.New("unmatched quote")
	}
	if inWord {
		words = append(words, word.String())
	}
	return words, nil
}

var plainShellWord = regexp.MustCompile(`^[\p{L}\p{N}_\-./:=,+@%~]+$`)

// QuoteShellWord quotes a word so SplitShellWords (and a shell) reads it back
// unchanged. Words that need no quoting are returned as they are.
func QuoteShellWord(word string) string {
	if plainShellWord.MatchString(word) {
		return word
	}
	return "'" + strings.ReplaceAll(word, "'", `'\''`) + "'"
}
