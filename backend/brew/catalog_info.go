package brew

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode"
)

const catalogInfoTimeout = 90 * time.Second

// CatalogEntryInfo is what the search knows about a package besides its name.
type CatalogEntryInfo struct {
	Desc string `json:"desc,omitempty"`
	// AppNames are the names of a cask's app, such as "Visual Studio Code".
	AppNames []string `json:"appNames,omitempty"`
	// Aliases are other names Homebrew accepts for a formula, such as "golang" for go.
	Aliases []string `json:"aliases,omitempty"`
	// Commands are the executables a formula installs, such as "rg" for ripgrep.
	Commands []string `json:"commands,omitempty"`
}

// CatalogInfo describes all available packages by the name the catalogs list them under.
type CatalogInfo struct {
	Formulae map[string]CatalogEntryInfo `json:"formulae"`
	Casks    map[string]CatalogEntryInfo `json:"casks"`
}

// GetCatalogInfo collects the descriptions and other names of all available
// packages from Homebrew's local data. Whatever this Homebrew version cannot
// provide is left out: the search then falls back to the names.
func (s *ListService) GetCatalogInfo() *CatalogInfo {
	var formulaNames, caskNames []string
	var formulae, casks map[string]string
	var wg sync.WaitGroup
	wg.Go(func() { formulaNames = s.catalogNames("formulae") })
	wg.Go(func() { caskNames = s.catalogNames("casks") })
	wg.Go(func() { formulae = s.catalogDescriptions("--formula") })
	wg.Go(func() { casks = s.catalogDescriptions("--cask") })
	wg.Wait()

	info := &CatalogInfo{
		Formulae: make(map[string]CatalogEntryInfo, len(formulaNames)),
		Casks:    make(map[string]CatalogEntryInfo, len(caskNames)),
	}
	// Not every package has a description: fonts, for example, do not.
	for _, name := range formulaNames {
		info.Formulae[name] = CatalogEntryInfo{Desc: formulae[name]}
	}
	for _, name := range caskNames {
		appNames, desc := splitCaskDescription(casks[name])
		info.Casks[name] = CatalogEntryInfo{Desc: desc, AppNames: appNames}
	}

	output, err := s.executor.RunStdoutOnly("--cache")
	if err != nil {
		s.log(fmt.Sprintf("Searching without aliases and commands: %v", err))
		return info
	}
	api := filepath.Join(strings.TrimSpace(string(output)), "api")
	// Lines such as "golang|go"
	for _, line := range readLines(filepath.Join(api, "formula_aliases.txt")) {
		alias, name, _ := strings.Cut(line, "|")
		if entry, ok := info.Formulae[name]; ok {
			entry.Aliases = append(entry.Aliases, alias)
			info.Formulae[name] = entry
		}
	}
	// Lines such as "ripgrep:rg" or, in older versions, "ripgrep(14.1.0):rg"
	for _, line := range readLines(filepath.Join(api, "internal", "executables.txt")) {
		name, commands, _ := strings.Cut(line, ":")
		name, _, _ = strings.Cut(name, "(")
		if entry, ok := info.Formulae[name]; ok {
			entry.Commands = strings.Fields(commands)
			info.Formulae[name] = entry
		}
	}
	return info
}

// catalogNames returns the names of all formulae or casks, as the catalog lists show them.
func (s *ListService) catalogNames(command string) []string {
	output, err := s.executor.RunStdoutOnly(command)
	if err != nil {
		s.log(fmt.Sprintf("Searching without the names of all %s: %v", command, err))
		return nil
	}
	return parseNameList(output)
}

// catalogDescriptions returns the description of every formula or cask that has one.
func (s *ListService) catalogDescriptions(kind string) map[string]string {
	output, err := s.executor.RunWithTimeoutStdoutOnly(catalogInfoTimeout, "desc", "--search", kind, "/./")
	if err != nil {
		s.log(fmt.Sprintf("Searching without descriptions: %v", err))
		return nil
	}
	descriptions := map[string]string{}
	for _, line := range strings.Split(string(output), "\n") {
		name, desc, ok := strings.Cut(line, ": ")
		if ok && !isBrewDiagnosticLine(line) && isPackageNameLine(name) {
			descriptions[name] = strings.TrimSpace(desc)
		}
	}
	return descriptions
}

// splitCaskDescription splits "(Name, Other Name) Description". The names can
// contain parentheses themselves.
func splitCaskDescription(text string) (names []string, desc string) {
	if !strings.HasPrefix(text, "(") {
		return nil, text
	}
	depth := 0
	for i, r := range text {
		switch r {
		case '(':
			depth++
		case ')':
			depth--
		}
		if depth == 0 {
			return strings.Split(text[1:i], ", "), strings.TrimLeftFunc(text[i+1:], unicode.IsSpace)
		}
	}
	return nil, text
}

// readLines returns the lines of a file, or nothing if it cannot be read.
func readLines(path string) []string {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	return strings.Split(strings.TrimSpace(string(data)), "\n")
}
