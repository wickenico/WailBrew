package brew

// InstalledPackage is an installed formula or cask. Its size is measured
// separately, because that is slow.
type InstalledPackage struct {
	Name string `json:"name"`
	// FullName includes the tap of a cask from a third-party tap. Casks only.
	FullName         string `json:"fullName"`
	InstalledVersion string `json:"installedVersion"`
	// InstallReason is "on_request", "dependency" or "unknown". Formulae only.
	InstallReason string `json:"installReason"`
	IsPinned      bool   `json:"isPinned"`
	Desc          string `json:"desc"`
	// AppBundle is the path of the installed app. Casks only.
	AppBundle string `json:"appBundle"`
}

// OutdatedPackage is an installed package with an available update.
type OutdatedPackage struct {
	Name string `json:"name"`
	// FullName includes the tap of a cask from a third-party tap. Casks only.
	FullName         string `json:"fullName"`
	IsCask           bool   `json:"isCask"`
	InstalledVersion string `json:"installedVersion"`
	LatestVersion    string `json:"latestVersion"`
	// Size is "Unknown" until the package has been measured.
	Size    string `json:"size"`
	Warning string `json:"warning"`
}

// Tap is a tapped repository.
type Tap struct {
	Name string `json:"name"`
	// Trusted is missing when Homebrew does not say (before Homebrew 6).
	Trusted *bool `json:"trusted,omitempty"`
}
