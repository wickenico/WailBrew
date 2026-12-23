# Contributing to WailBrew

Thank you for your interest in contributing to WailBrew! This guide will help you get started with development.

## 🚀 Development Setup

### Prerequisites

If you want to build WailBrew from source, you'll need:

- **macOS 13 Ventura or later** on Apple Silicon or Intel (test on both architectures when possible)

- **Homebrew** - Install with:
  ```bash
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  ```

- **Go** (version 1.27 or higher, see `go.mod`) - Install with Homebrew:
  ```bash
  brew install go
  ```

- **Node.js** (version 26 or higher, see `.nvmrc`) - for frontend development. Install with Homebrew:
  ```bash
  brew install node
  ```

- **pnpm** (package manager) - Install with npm:
  ```bash
  npm install -g pnpm
  ```
  The exact version is pinned via `packageManager` in `frontend/package.json`; pnpm switches to it automatically.

- **Wails v3 CLI** (`wails3`) - Install the version pinned in `go.mod` with:
  ```bash
  make update-cli
  ```
  Make sure `~/go/bin` is in your PATH. `wails3 doctor` checks your setup.

### Getting Started

```bash
# Clone the repository
git clone https://github.com/wickenico/WailBrew.git
cd WailBrew

# Install Go dependencies
go mod download

# Install frontend dependencies
cd frontend && pnpm install

# Start the app in development mode
cd .. && make dev
# or alternatively: wails3 dev
```

### Production Build

```bash
make build            # build/bin/WailBrew.app for the current architecture
make build-universal  # universal (arm64 + amd64) app bundle
```

Builds run through the Wails v3 Taskfiles (`Taskfile.yml`, `build/Taskfile.yml`, `build/darwin/Taskfile.yml`). They read the version from `frontend/package.json` and embed it in the binary, so the About dialog shows the correct version. Project metadata lives in `build/config.yml`; `make bump`, `make bump-minor` and `make bump-major` keep it and the darwin plists in sync with `frontend/package.json`.

### Available Make Commands

```bash
make dev       # Start development server
make bindings  # Regenerate frontend/bindings after changing exported App methods
make clean     # Remove build/bin
make install   # Build and install to /Applications
```

### Releasing (maintainers)

Releases are built, signed and published from a Mac with the Developer ID certificate, a `wailbrew-notary` notarytool profile and an authenticated `gh`:

```bash
make bump-minor        # or: make bump / make bump-major — then commit and push to main
make release
```

Releases are always universal (Apple Silicon and Intel); `scripts/release.sh` refuses to publish a binary that is missing `arm64` or `x86_64`.

`make release` first runs `make release-check` (on `main`, clean and pushed, version matches `frontend/package.json`, tag and release don't exist yet, signing identity present), then builds, signs, notarizes and zips the app, shows the generated release notes (edit them with `e`, or pass `NOTES_FILE=notes.md`), and after confirmation pushes the `v<version>` tag and creates the GitHub release with the zip. Homebrew's BrewTestBot then bumps the official `wailbrew` cask. `make release-notes` previews the notes.

### Major-version upgrade smoke test

Before publishing a major release, exercise the actual upgrade in a spare macOS user account or VM. Use the same production bundle identifier and avoid running two versions at once.

1. Install the previous release, set non-default preferences (including language, theme, sidebar, landing page, favorites and window geometry), and save a named Brewfile snapshot.
2. Quit WailBrew, back up its configuration directory and snapshots, and replace only the application bundle with the release candidate. Keep the existing webview data and configuration-location record.
3. Launch the candidate, verify the saved preferences and snapshot list, change one setting, and restart to verify persistence. Do not restore a snapshot or upgrade unrelated packages during this test.
4. Verify the Homebrew update path with a test cask/VM once the candidate is available, and separately check the manual-download path.

For the 0.15.8 → 1.0.0 upgrade, the configuration schema and bundle identifier are unchanged. The legacy `gitRemote` value is retained in the configuration, but no longer overrides Git remotes; `bottleDomain` continues to work.

## 🧪 Testing

Frontend utilities, hooks and components are tested with [Vitest](https://vitest.dev/), which shares the same Vite configuration used for development builds.

```bash
# Run all tests once
cd frontend && pnpm test

# Run in watch mode during development
cd frontend && pnpm test:watch
```

Tests live alongside the code they cover under `__tests__/` directories:

```
frontend/src/utils/
├── parseInfoLog.ts
└── __tests__/
    └── parseInfoLog.test.ts
```

Pure utility functions (no Wails bindings, no DOM) use `environment: 'node'` and need no extra setup.

## 🛠️ Development

### Live Development

To run in live development mode, run `make dev` in the project directory. This runs a Vite development server with fast hot reload for frontend changes and rebuilds the app when Go files change.

The frontend talks to Go through generated TypeScript bindings in `frontend/bindings` (committed, checked in CI) and the [`@wailsio/runtime`](https://www.npmjs.com/package/@wailsio/runtime) package for events, window and browser helpers. After adding or changing an exported method on `App`, run `make bindings`. Subscribe to backend events with `onEvent` from `frontend/src/utils/events.ts`.

### Linting and pre-commit

Use `pnpm lint` and `pnpm lint:fix` in `frontend/` for Biome checks; run `golangci-lint run ./...` from the repository root for Go. The tracked `.husky/pre-commit` hook runs lint-staged on staged frontend TypeScript files, and the frontend prepare script configures Git's hook path. CI runs both linters, builds and tests on pull requests and pushes to main; it also checks regenerated bindings and Go module files.

### Project Structure

- `/frontend` - React + TypeScript frontend
  - `/src/components` - React components
  - `/src/i18n` - Internationalization files
  - `/bindings` - Generated Go bindings (do not edit)
- `/build` - Wails v3 build config, Taskfiles and macOS plists/icons
- `/main.go` - Go backend entry point
- `/app.go` - Main application logic

## 🤝 How to Contribute

### Code Contributions

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Translation Contributions

WailBrew supports 12 bundled locales. English (`en.json`) is the source of truth. When changing a user-facing string, update all locale files, preserve interpolation variables, and run the frontend tests and lint. German uses informal du/dein; Hebrew needs RTL layout checks.

To add a language, create a JSON locale in `frontend/src/i18n/locales/`, add language mappings in `languageUtils.ts` and the option in `components/LanguageSwitcher.tsx`, then update the language-name translations, locale tests and README. The frontend loads local translation chunks and Go embeds the same JSON files. Use logical CSS properties for RTL, and check long strings, accessible labels and interpolation placeholders in all locales.

### Reporting Bugs

If you find a bug, please create an issue on GitHub with:
- A clear description of the problem
- Steps to reproduce
- Expected vs actual behavior
- System information (macOS version, WailBrew version)

### Suggesting Features

Feature requests are welcome! Please create an issue describing:
- The feature you'd like to see
- Why it would be useful
- How it might work

## 📋 Code Guidelines

- Write clear, descriptive commit messages
- Follow existing code style and conventions
- Test your changes thoroughly
- Update documentation as needed

## 📝 License

By contributing to WailBrew, you agree that your contributions will be licensed under the MIT License.

## 🙏 Thank You

Every contribution, no matter how small, helps make WailBrew better for everyone!

