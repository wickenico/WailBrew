package brew

import (
	"sync"
)

// StartupData holds all lists of the app. Each list fails on its own: its
// error is set next to an empty list.
type StartupData struct {
	Packages       []InstalledPackage `json:"packages"`
	PackagesError  string             `json:"packagesError"`
	Casks          []InstalledPackage `json:"casks"`
	CasksError     string             `json:"casksError"`
	Updatable      []OutdatedPackage  `json:"updatable"`
	UpdatableError string             `json:"updatableError"`
	Leaves         []string           `json:"leaves"`
	LeavesError    string             `json:"leavesError"`
	Taps           []Tap              `json:"taps"`
	TapsError      string             `json:"tapsError"`
}

func (d *StartupData) loadPackages(s *ListService) {
	d.Packages, d.PackagesError = listResult(s.GetBrewPackages())
}

func (d *StartupData) loadCasks(s *ListService) {
	d.Casks, d.CasksError = listResult(s.GetBrewCasks())
}

func (d *StartupData) loadUpdatable(s *OutdatedService) {
	d.Updatable, d.UpdatableError = listResult(s.GetBrewUpdatablePackages())
}

func (d *StartupData) loadLeaves(s *ListService) {
	d.Leaves, d.LeavesError = listResult(s.GetBrewLeaves())
}

func (d *StartupData) loadTaps(s *ListService) {
	d.Taps, d.TapsError = listResult(s.GetBrewTaps())
}

// listResult splits a list call into the rows and the text of its error.
func listResult[T any](rows []T, err error) ([]T, string) {
	if err != nil {
		return []T{}, err.Error()
	}
	return rows, ""
}

// StartupService provides optimized startup data loading
type StartupService struct {
	listService     *ListService
	outdatedService *OutdatedService
	databaseService *DatabaseService
}

// NewStartupService creates a new startup service
func NewStartupService(
	listService *ListService,
	outdatedService *OutdatedService,
	databaseService *DatabaseService,
) *StartupService {
	return &StartupService{
		listService:     listService,
		outdatedService: outdatedService,
		databaseService: databaseService,
	}
}

// GetStartupLocalData loads installed state before starting any database update.
// Leaves follow the parallel reads to avoid contention on Homebrew locks.
func (s *StartupService) GetStartupLocalData() *StartupData {
	var wg sync.WaitGroup
	result := &StartupData{Updatable: []OutdatedPackage{}}
	wg.Go(func() { result.loadPackages(s.listService) })
	wg.Go(func() { result.loadCasks(s.listService) })
	wg.Go(func() { result.loadTaps(s.listService) })
	wg.Wait()
	result.loadLeaves(s.listService)
	return result
}

// GetStartupData loads all lists without updating the database first.
func (s *StartupService) GetStartupData() *StartupData {
	var wg sync.WaitGroup
	result := &StartupData{}
	wg.Go(func() { result.loadPackages(s.listService) })
	wg.Go(func() { result.loadCasks(s.listService) })
	wg.Go(func() { result.loadUpdatable(s.outdatedService) })
	wg.Go(func() { result.loadTaps(s.listService) })
	wg.Wait()
	result.loadLeaves(s.listService)
	return result
}

// GetStartupDataWithUpdate loads all lists and updates the database, for a
// manual refresh. The installed lists do not need the new database, so they
// load meanwhile. Outdated packages and leaves follow afterwards: in parallel
// they would wait for Homebrew's locks and could time out.
func (s *StartupService) GetStartupDataWithUpdate() *StartupData {
	var wg sync.WaitGroup
	result := &StartupData{}
	// A failed update is reported separately; the current data still loads.
	wg.Go(func() { _ = s.databaseService.UpdateBrewDatabase() })
	wg.Go(func() { result.loadPackages(s.listService) })
	wg.Go(func() { result.loadCasks(s.listService) })
	wg.Go(func() { result.loadTaps(s.listService) })
	wg.Wait()
	result.loadUpdatable(s.outdatedService)
	result.loadLeaves(s.listService)
	return result
}
