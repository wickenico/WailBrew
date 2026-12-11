package brew

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"WailBrew/backend/system"
)

// SizeService provides package size calculation functionality
type SizeService struct {
	executor commandRunner
	cache    atomic.Pointer[sync.Map] // key: measured paths → string size
}

// NewSizeService creates a new size service
func NewSizeService(executor commandRunner) *SizeService {
	s := &SizeService{executor: executor}
	s.ClearCache()
	return s
}

// ClearCache invalidates all cached size entries (call after install/uninstall)
func (s *SizeService) ClearCache() {
	s.cache.Store(&sync.Map{})
}

const sizeWorkers = 10

type caskSizeInfo struct {
	Token     string          `json:"token"`
	FullToken string          `json:"full_token"`
	Installed json.RawMessage `json:"installed"`
	Artifacts []struct {
		Target    string          `json:"target"`
		Uninstall json.RawMessage `json:"uninstall"`
		Zap       json.RawMessage `json:"zap"`
	} `json:"artifacts"`
}

func (s *SizeService) installedCaskPaths() map[string][]string {
	output, err := loadInstalledInfo(s.executor, "--cask")
	if err != nil && !isPartialResult(err) {
		return nil
	}
	var info struct {
		Casks []caskSizeInfo `json:"casks"`
	}
	if err := json.Unmarshal(output, &info); err != nil {
		return nil
	}
	caskroom, err := s.executor.RunStdoutOnly("--caskroom")
	if err != nil {
		return nil
	}
	paths := make(map[string][]string, len(info.Casks)*2)
	for _, cask := range info.Casks {
		version := extractCaskInstalledVersion(cask.Installed)
		if version == "" {
			continue
		}
		targets := []string{filepath.Join(strings.TrimSpace(string(caskroom)), cask.Token, version)}
		for _, artifact := range cask.Artifacts {
			if artifact.Target != "" {
				targets = append(targets, artifact.Target)
			} else if len(artifact.Uninstall) == 0 && len(artifact.Zap) == 0 {
				// Installers and older metadata may not identify all installed files.
				targets = nil
				break
			}
		}
		if len(targets) > 1 {
			paths[cask.Token] = targets
			paths[cask.FullToken] = targets
		}
	}
	return paths
}

type sizeJob struct {
	name   string
	isCask bool
}

type sizeResult struct {
	name string
	size string
}

// GetPackageSizes measures each installed package directly. du calls are
// dispatched to a worker pool and results are cached by path.
func (s *SizeService) GetPackageSizes(packageNames []string, isCask bool) map[string]string {
	sizes := make(map[string]string, len(packageNames))

	if len(packageNames) == 0 {
		return sizes
	}
	var caskPaths map[string][]string
	if isCask {
		caskPaths = s.installedCaskPaths()
	}

	// Dispatch du calls to a bounded worker pool
	jobs := make(chan sizeJob, len(packageNames))
	results := make(chan sizeResult, len(packageNames))

	var wg sync.WaitGroup
	for range sizeWorkers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for job := range jobs {
				var size string
				if job.isCask {
					size = s.duSize(caskPaths[job.name]...)
				} else {
					size = s.CalculateFormulaSize(job.name)
				}
				results <- sizeResult{job.name, size}
			}
		}()
	}

	for _, name := range packageNames {
		jobs <- sizeJob{name: name, isCask: isCask}
	}
	close(jobs)
	wg.Wait()
	close(results)

	for r := range results {
		sizes[r.name] = r.size
	}

	return sizes
}

// CalculateFormulaSize calculates the disk size of an installed formula.
// Results are cached by path to avoid redundant du subprocess calls.
func (s *SizeService) CalculateFormulaSize(formulaName string) string {
	cellarPath := s.cellarPath(formulaName)
	return s.duSize(cellarPath)
}

// CalculateCaskSize calculates the disk size of an installed cask.
// Results are cached by path to avoid redundant du subprocess calls.
func (s *SizeService) CalculateCaskSize(caskName string) string {
	return s.duSize(s.installedCaskPaths()[caskName]...)
}

// cellarPath returns the Cellar path of a formula.
func (s *SizeService) cellarPath(formulaName string) string {
	cellar := s.cellarDir()
	if cellar == "" {
		return ""
	}
	return filepath.Join(cellar, formulaName)
}

// cellarDir asks Homebrew for its Cellar, so custom prefixes and Intel
// Homebrew on Apple Silicon are measured too (#597). The executor caches the
// answer. Without one, it falls back to the standard locations.
func (s *SizeService) cellarDir() string {
	if s.executor == nil {
		return defaultCellarDir()
	}
	if output, err := s.executor.RunStdoutOnly("--cellar"); err == nil {
		if dir := strings.TrimSpace(string(output)); strings.HasPrefix(dir, "/") {
			return dir
		}
	}
	return defaultCellarDir()
}

// defaultCellarDir is the standard Cellar for this machine.
func defaultCellarDir() string {
	if runtime.GOOS != "darwin" {
		return ""
	}
	if _, err := os.Stat("/opt/workbrew/Cellar"); err == nil {
		return "/opt/workbrew/Cellar"
	}
	if runtime.GOARCH == "arm64" {
		return "/opt/homebrew/Cellar"
	}
	return "/usr/local/Cellar"
}

// duSize measures each target once without following links inside directories.
func (s *SizeService) duSize(paths ...string) string {
	cache := s.cache.Load()
	if cached, ok := cache.Load(strings.Join(paths, "\x00")); ok {
		return cached.(string)
	}
	roots, ok := measureRoots(paths)
	if !ok {
		return "Unknown"
	}

	key := strings.Join(roots, "\x00")
	if cached, ok := cache.Load(key); ok {
		return cached.(string)
	}

	args := append([]string{"-sch"}, roots...)
	output, err := system.OutputTimeout(duTimeout, "du", args...)
	if err != nil {
		return "Unknown"
	}

	lines := strings.Split(strings.TrimSpace(string(output)), "\n")
	parts := strings.Fields(lines[len(lines)-1])
	if len(parts) == 0 {
		return "Unknown"
	}
	size := parts[0]
	cache.Store(key, size)
	return size
}

// cachedSize returns a size duSize already measured, without running du.
func (s *SizeService) cachedSize(paths ...string) (string, bool) {
	cache := s.cache.Load()
	if cached, ok := cache.Load(strings.Join(paths, "\x00")); ok {
		return cached.(string), true
	}
	roots, ok := measureRoots(paths)
	if !ok {
		return "", false
	}
	if cached, ok := cache.Load(strings.Join(roots, "\x00")); ok {
		return cached.(string), true
	}
	return "", false
}

// measureRoots resolves paths to the sorted, de-duplicated directories du
// measures, dropping any nested inside another. ok is false when a path is
// empty or cannot be resolved.
func measureRoots(paths []string) ([]string, bool) {
	roots := make([]string, 0, len(paths))
	for _, path := range paths {
		resolved, err := filepath.EvalSymlinks(path)
		if path == "" || err != nil {
			return nil, false
		}
		resolved, err = filepath.Abs(resolved)
		if err != nil {
			return nil, false
		}
		roots = append(roots, resolved)
	}
	slices.Sort(roots)
	unique := roots[:0]
	for _, root := range roots {
		covered := false
		for _, parent := range unique {
			if root == parent || strings.HasPrefix(root, parent+string(os.PathSeparator)) {
				covered = true
				break
			}
		}
		if !covered {
			unique = append(unique, root)
		}
	}
	return unique, len(unique) > 0
}

// CachedPackageSizes returns the sizes of packages that were measured before,
// without running du. The outdated list uses it so disk scans on large
// installations never delay it; the UI fills the rest in later (#597).
func (s *SizeService) CachedPackageSizes(packageNames []string, isCask bool) map[string]string {
	sizes := make(map[string]string, len(packageNames))
	if len(packageNames) == 0 {
		return sizes
	}
	var caskPaths map[string][]string
	if isCask {
		caskPaths = s.installedCaskPaths()
	}
	for _, name := range packageNames {
		paths := []string{s.cellarPath(name)}
		if isCask {
			paths = caskPaths[name]
		}
		if size, ok := s.cachedSize(paths...); ok {
			sizes[name] = size
		}
	}
	return sizes
}

// duTimeout bounds disk-usage scans, which can stall on network volumes.
const duTimeout = 2 * time.Minute
