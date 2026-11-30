package brew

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
func loadInstalledInfo(executor commandRunner, scope string) ([]byte, error) {
	if output, err := executor.RunStdoutOnly("info", "--json=v2", "--installed"); err == nil {
		return output, nil
	}
	return executor.RunStdoutOnly("info", scope, "--json=v2", "--installed")
}
