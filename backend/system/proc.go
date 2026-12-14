package system

import (
	"bytes"
	"context"
	"errors"
	"os/exec"
	"sync"
	"time"
)

// killGrace is how long a cancelled process gets between SIGTERM and SIGKILL,
// and how long Wait keeps waiting for output pipes held open by grandchildren.
const killGrace = 3 * time.Second

// registry tracks every process started through this package so they can all
// be terminated when the app quits.
var registry = struct {
	sync.Mutex
	cmds     map[*exec.Cmd]struct{}
	shutdown bool
}{cmds: map[*exec.Cmd]struct{}{}}

// cancellable tracks the processes of user-started operations (install,
// upgrade, uninstall, ...) so the user can abort them from the UI. The value
// reports whether the process was cancelled; epoch counts CancelOperations
// calls so multi-step operations can notice a cancel between their steps.
var cancellable = struct {
	sync.Mutex
	cmds  map[*exec.Cmd]bool
	epoch uint64
}{cmds: map[*exec.Cmd]bool{}}

// Command is exec.Command whose process runs in its own process group, so the
// whole tree (brew spawns git, curl, ruby, ...) can be signalled at once.
func Command(name string, arg ...string) *exec.Cmd {
	cmd := exec.Command(name, arg...)
	setProcessGroup(cmd)
	return cmd
}

// timedOut records processes that CommandContext terminated because their
// deadline passed. Wait only reports "signal: terminated" for them, so callers
// ask TimedOut to tell a timeout apart from a crash or a user cancel.
var timedOut sync.Map

// CommandContext is exec.CommandContext with process-group handling: when ctx
// is done, the whole group receives SIGTERM, then SIGKILL after a short grace.
func CommandContext(ctx context.Context, name string, arg ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, name, arg...)
	setProcessGroup(cmd)
	cmd.Cancel = func() error {
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			timedOut.Store(cmd, struct{}{})
		}
		return terminateGroup(cmd)
	}
	cmd.WaitDelay = killGrace
	return cmd
}

// TimedOut reports whether cmd was terminated because its context's deadline
// passed. It stays valid until the release function of Start has been called.
func TimedOut(cmd *exec.Cmd) bool {
	_, ok := timedOut.Load(cmd)
	return ok
}

// Start starts cmd and registers it for KillAll. The returned function must be
// called after cmd.Wait() has returned to unregister it. If the app is already
// shutting down, the process is killed immediately.
func Start(cmd *exec.Cmd) (release func(), err error) {
	if err := cmd.Start(); err != nil {
		return func() {}, err
	}
	registry.Lock()
	if registry.shutdown {
		registry.Unlock()
		_ = killGroup(cmd)
		return func() {}, nil
	}
	registry.cmds[cmd] = struct{}{}
	registry.Unlock()
	return func() {
		registry.Lock()
		delete(registry.cmds, cmd)
		registry.Unlock()
		timedOut.Delete(cmd)
	}, nil
}

// StartCancellable is Start for a user-started operation: the process can also
// be aborted with CancelOperations. release must be called after cmd.Wait().
func StartCancellable(cmd *exec.Cmd) (release func(), err error) {
	releaseTracked, err := Start(cmd)
	if err != nil {
		return releaseTracked, err
	}
	cancellable.Lock()
	cancellable.cmds[cmd] = false
	cancellable.Unlock()
	return func() {
		cancellable.Lock()
		delete(cancellable.cmds, cmd)
		cancellable.Unlock()
		releaseTracked()
	}, nil
}

// CancelOperations aborts every running cancellable process: its process group
// gets SIGTERM, then SIGKILL after a short grace. It returns how many
// processes were signalled.
func CancelOperations() int {
	cancellable.Lock()
	cancellable.epoch++
	cmds := make([]*exec.Cmd, 0, len(cancellable.cmds))
	for cmd := range cancellable.cmds {
		cancellable.cmds[cmd] = true
		cmds = append(cmds, cmd)
	}
	cancellable.Unlock()

	for _, cmd := range cmds {
		_ = terminateGroup(cmd)
	}
	return len(cmds)
}

// Cancelled reports whether cmd was aborted by CancelOperations. It stays valid
// until the release function of StartCancellable has been called.
func Cancelled(cmd *exec.Cmd) bool {
	cancellable.Lock()
	defer cancellable.Unlock()
	return cancellable.cmds[cmd]
}

// CancelEpoch changes every time CancelOperations is called. A multi-step
// operation reads it at the start and stops when it differs between steps.
func CancelEpoch() uint64 {
	cancellable.Lock()
	defer cancellable.Unlock()
	return cancellable.epoch
}

// Run starts cmd, waits for it and always reaps it.
func Run(cmd *exec.Cmd) error {
	release, err := Start(cmd)
	if err != nil {
		return err
	}
	defer release()
	return cmd.Wait()
}

// Output is cmd.Output() with registration. Like the stdlib version it
// populates ExitError.Stderr.
func Output(cmd *exec.Cmd) ([]byte, error) {
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := Run(cmd)
	var exitErr *exec.ExitError
	if errors.As(err, &exitErr) {
		exitErr.Stderr = stderr.Bytes()
	}
	return stdout.Bytes(), err
}

// CombinedOutput is cmd.CombinedOutput() with registration.
func CombinedOutput(cmd *exec.Cmd) ([]byte, error) {
	var buf bytes.Buffer
	cmd.Stdout = &buf
	cmd.Stderr = &buf
	err := Run(cmd)
	return buf.Bytes(), err
}

// KillAll terminates every tracked process group and makes later Start calls
// kill their process immediately. Call it from the app's shutdown hook.
func KillAll() {
	registry.Lock()
	registry.shutdown = true
	cmds := make([]*exec.Cmd, 0, len(registry.cmds))
	for cmd := range registry.cmds {
		cmds = append(cmds, cmd)
	}
	registry.Unlock()

	for _, cmd := range cmds {
		_ = killGroup(cmd)
	}
}

// TrackedCount reports how many processes are currently registered.
func TrackedCount() int {
	registry.Lock()
	defer registry.Unlock()
	return len(registry.cmds)
}

// StartDetached starts cmd without waiting for the caller, and reaps it in the
// background so it never lingers as a zombie. Use it for fire-and-forget
// helpers such as `open`.
func StartDetached(cmd *exec.Cmd) error {
	release, err := Start(cmd)
	if err != nil {
		return err
	}
	go func() {
		defer release()
		_ = cmd.Wait()
	}()
	return nil
}

// RunTimeout runs name with arg and kills its process group after d.
func RunTimeout(d time.Duration, name string, arg ...string) error {
	ctx, cancel := context.WithTimeout(context.Background(), d)
	defer cancel()
	return Run(CommandContext(ctx, name, arg...))
}

// OutputTimeout is Output with a deadline of d.
func OutputTimeout(d time.Duration, name string, arg ...string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), d)
	defer cancel()
	return Output(CommandContext(ctx, name, arg...))
}

// CombinedOutputTimeout is CombinedOutput with a deadline of d.
func CombinedOutputTimeout(d time.Duration, name string, arg ...string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), d)
	defer cancel()
	return CombinedOutput(CommandContext(ctx, name, arg...))
}
