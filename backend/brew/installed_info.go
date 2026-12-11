package brew

import (
	"bytes"
	"encoding/json"
	"errors"
	"time"
)

// loadInstalledInfo returns `brew info --json=v2 --installed` output holding
// both the "formulae" and "casks" arrays. Every caller issues the identical
// command, so the executor's result cache and in-flight dedup collapse the
// formula list, cask list and size lookups into a single brew process
// (~1.1s instead of ~1.8s for separate formula and cask calls).
//
// scope is "--formula" or "--cask". If the combined call fails (for example one
// cask from an untrusted tap makes brew exit non-zero), it falls back to the
// scoped call so that failure only affects the kind of package that caused it
// and callers still see that kind's own diagnostic.
//
// A non-zero exit with a complete JSON document on stdout still counts: brew
// reports the packages it could load, and one broken cask must not empty
// every list (#597). The output is then returned with a *partialResultError,
// so callers can use it and still surface brew's diagnostic (e.g. offer to
// trust a tap).
func loadInstalledInfo(executor commandRunner, scope string) ([]byte, error) {
	output, err := executor.RunWithTimeoutStdoutOnly(installedInfoTimeout, "info", "--json=v2", "--installed")
	if err == nil {
		return output, nil
	}
	if scoped, scopedErr := executor.RunWithTimeoutStdoutOnly(installedInfoTimeout, "info", scope, "--json=v2", "--installed"); scopedErr == nil {
		return scoped, nil
	} else if isJSONDocument(scoped) {
		return scoped, &partialResultError{err: scopedErr}
	}
	if isJSONDocument(output) {
		return output, &partialResultError{err: err}
	}
	return output, err
}

// partialResultError marks a command that failed but still returned a usable
// result alongside its error.
type partialResultError struct{ err error }

func (e *partialResultError) Error() string { return e.err.Error() }
func (e *partialResultError) Unwrap() error { return e.err }

// isPartialResult reports whether err came with usable output.
func isPartialResult(err error) bool {
	var partial *partialResultError
	return errors.As(err, &partial)
}

// installedInfoTimeout bounds `brew info --installed`, whose JSON for
// thousands of packages can take longer than the default 30s.
const installedInfoTimeout = 2 * time.Minute

func isJSONDocument(output []byte) bool {
	trimmed := bytes.TrimSpace(output)
	return len(trimmed) > 0 && trimmed[0] == '{' && json.Valid(trimmed)
}
