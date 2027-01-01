<p align="center">
  <img src="images/logo.png" alt="WailBrew logo - a whale holding a mug of beer" width="180">
</p>

<h1 align="center">WailBrew - Homebrew GUI Manager for macOS</h1>

<p align="center">
  A modern, native <strong>Homebrew GUI</strong> for macOS to install, update, and manage brew packages, casks, and services - an actively maintained, open-source <strong>Cakebrew alternative</strong>.
</p>

<p align="center">
  <a href="https://www.wailbrew.app"><strong>wailbrew.app</strong></a>
  ·
  <a href="https://www.wailbrew.app/guides">Homebrew guides</a>
  ·
  <a href="https://www.wailbrew.app/changelog">Changelog</a>
  ·
  <a href="https://github.com/wickenico/WailBrew/discussions">Discussions</a>
</p>

<p align="center">
  <a href="https://github.com/wickenico/WailBrew/releases/latest"><img alt="Latest Release" src="https://img.shields.io/github/v/release/wickenico/WailBrew"></a>
  <a href="https://github.com/wickenico/WailBrew/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/wickenico/WailBrew/total"></a>
  <a href="https://github.com/wickenico/WailBrew/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/wickenico/WailBrew"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-macOS%2013%2B-lightgrey?logo=apple">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/wickenico/WailBrew"></a>
  <br>
  <a href="https://github.com/sponsors/wickenico"><img alt="Sponsor" src="https://img.shields.io/badge/Sponsor-GitHub-pink"></a>
  <a href="https://ko-fi.com/wickenico"><img alt="Ko-fi" src="https://img.shields.io/badge/Ko--fi-Buy%20me%20a%20coffee-ff5e5b?logo=ko-fi&logoColor=white"></a>
  <a href="https://paypal.me/nicowickersheim"><img alt="PayPal" src="https://img.shields.io/badge/PayPal-Donate-00457C?logo=paypal&logoColor=white"></a>
</p>

![WailBrew 1.0 dashboard showing installed packages, available updates and Homebrew library statistics in dark mode](images/1.0/dashboard-dark.png)

## ⚡ Quick Install

```bash
brew install --cask wailbrew
```

Prefer a direct download? Grab the **[latest release](https://github.com/wickenico/WailBrew/releases/latest)**. New releases may appear on GitHub before the official Homebrew cask is updated. See [Installation](#-installation) for details.

---

## 📖 Table of Contents

- [Quick Install](#-quick-install)
- [About](#-about)
- [What's new in 1.0](#whats-new-in-10)
- [Why WailBrew?](#-why-wailbrew)
- [Features](#-features)
- [Screenshots](#-screenshots)
- [Installation](#-installation)
- [Uninstall](#-uninstall)
- [Requirements](#-requirements)
- [WailBrew vs. Cakebrew](#-wailbrew-vs-cakebrew)
- [Localizations](#-localizations)
- [Configuration folder](#configuration-folder)
- [URL scheme](#url-scheme)
- [Compatibility from 1.0](#compatibility-from-10)
- [Network access & privacy](#network-access--privacy)
- [FAQ](#-faq)
- [Featured In](#-featured-in)
- [Sponsor](#-sponsor)
- [Contributing](#-contributing)
- [Troubleshooting & Support](#-troubleshooting--support)
- [License](#-license)
- [Acknowledgments](#-acknowledgments)

## 🍺 About

**WailBrew** is a modern and intuitive **graphical interface for [Homebrew](https://brew.sh)** on macOS. It makes package management accessible to everyone - no terminal required - while still giving power users full control over formulae, casks, taps, and services.

WailBrew was inspired by [Cakebrew](https://www.cakebrew.com/), bringing modern UI design and enhanced functionality to Homebrew package management. Built with [Wails](https://wails.io), Go, and React, it combines native performance with a beautiful, responsive interface.

Questions, feature ideas or troubleshooting? Join the community on [GitHub Discussions](https://github.com/wickenico/WailBrew/discussions) or [r/WailBrew](https://www.reddit.com/r/WailBrew).

## What's new in 1.0

**[WailBrew 1.0 is here!](https://github.com/wickenico/WailBrew/releases/tag/v1.0.0)** 🎉 What started as a small side project has grown into an everyday Homebrew companion with a more polished, responsive and accessible macOS experience.

- **Redesigned package experience:** compact grid views, native cask icons and a refined Package Inspector.
- **Faster access to packages:** browse installed packages before network-dependent update checks complete.
- **Settings, rethought:** clearer categories, system information and a configurable startup view.
- **Improved accessibility and localization:** keyboard navigation, screen-reader support, Reduced Motion and updated translations across all 12 languages.
- **More dependable operations:** safer configuration persistence, validated bottle mirrors and clearer operation feedback.

Read the [1.0 release notes](https://github.com/wickenico/WailBrew/releases/tag/v1.0.0) or join the [1.0 announcement discussion](https://github.com/wickenico/WailBrew/discussions/698) to share your feedback.

Thank you to everyone who has contributed, tested, reported bugs, suggested ideas or [supported WailBrew](#-sponsor) along the way.

## ⭐ Why WailBrew?

- 🚀 **Native & fast** - a native macOS window with an embedded system webview, built on Wails v3 (Go + React). Installed packages can appear before the remote update check finishes.
- 🍎 **Universal** - runs natively on both Apple Silicon and Intel Macs.
- 🧩 **Complete** - manages formulae, casks, taps, **and** services - not just packages.
- 🌍 **Localized** - a localized UI in **12 languages**, including right-to-left Hebrew.
- 🔒 **Signed & notarized** - distributed through the official Homebrew cask.
- 💚 **Actively maintained & open source** - MIT licensed, with regular releases.

## ✨ Features

**📦 Package management & discovery**
- Browse installed formulae and casks, or discover available packages and trending Homebrew downloads
- Search, filter and sort packages; switch between list and grid views with local icons for installed casks
- Install, uninstall and upgrade packages; select multiple outdated packages for bulk upgrades or queue individual upgrades
- Mark favorites, pin packages to prevent upgrades where Homebrew supports pinning, and inspect dependencies and dependents
- Find installed leaves and adopt supported existing macOS apps into Homebrew management

**🔄 Updates & dashboard**
- Dashboard showing installed packages, dependencies, available updates and Homebrew information
- Configurable launch view (Installed by default)
- Background update checks while the app window is visible, in-app notifications and a Dock badge
- Optional macOS notifications while WailBrew is not in front: new package updates, finished and failed operations; each can be turned on or off in the settings
- Menu bar icon with the number of outdated packages and quick actions; optionally keeps running and checking for updates after the window is closed
- Configurable outdated-check flags, including greedy cask options; explicit incomplete and failed update states

**🗄️ Taps & services**
- List, tap and untap repositories; manage tap trust
- List Homebrew services and their status; start, stop, restart and run services

**🩺 Maintenance & security**
- Built-in `brew doctor`, cleanup and autoremove with previews
- Scan installed formulae for known vulnerabilities using `brew vulns` when supported by the installed Homebrew version, and update the affected ones in one click; results may be incomplete
- Export and import standard Brewfiles with preview and confirmation; create named or timestamped snapshots of your Homebrew setup
- History of installed, updated and removed packages with versions and times (Tools → History), including changes made outside WailBrew, such as in a terminal
- Update Homebrew itself and inspect its version and path

**🎛️ Settings & integrations**
- Keyboard shortcuts, keyboard navigation, accessible dialog focus and support for Reduced Motion
- Light/dark mode or system appearance; 12 UI languages
- Proxy and bottle mirrors (including China mirrors). WailBrew sets `HOMEBREW_BOTTLE_DOMAIN` for its own commands and leaves Git remotes unchanged. Select the default source and save to remove the override.
- Custom brew path, cask options, no-quarantine toggle, auto-relaunch and auto-cleanup options
- Session logs with Homebrew command output; configuration folder can be moved without overwriting existing files
- [URL scheme](#url-scheme) for Apple Shortcuts, Raycast and other launchers

## 📸 Screenshots

These screenshots show WailBrew 1.0.0 running on macOS with real Homebrew data. Installed package versions and scan results reflect the local example setup.

**Installed formulae**

![Installed formulae with version, size, filtering and package actions](images/1.0/installed-dark.png)

**Installed casks**

![Installed casks in grid view with app icons and package actions](images/1.0/casks-dark.png)

**Available updates**

![Outdated formulae and casks with installed and latest versions and bulk update selection](images/1.0/outdated-dark.png)

<details>
<summary>Explore more features (Trending, Package Inspector, Security and Settings)</summary>

**Trending**

![Trending Homebrew formulae ranked by installation count](images/1.0/trending-dark.png)

**Package Inspector**

![Package Inspector for Node.js showing version information, metadata and dependencies](images/1.0/package-inspector-dark.png)

**Security**

![Security scan showing findings, severity filters and a warning about formulae that could not be checked](images/1.0/security-dark.png)

**Settings**

![General settings with appearance, language, startup behavior and system information](images/1.0/settings-dark.png)

</details>

<details>
<summary>Light mode (Dashboard, Installed formulae and Casks)</summary>

![WailBrew dashboard in light mode](images/1.0/dashboard-light.png)

![Installed formulae in light mode](images/1.0/installed-light.png)

![Installed casks in grid view in light mode](images/1.0/casks-light.png)

</details>

[Previous demo video](https://github.com/user-attachments/assets/94999cdd-adcf-44db-b4d7-4b52415dc0d8)

## 📥 Installation

📦 **Installation via Homebrew (recommended):**

```bash
brew install --cask wailbrew
```

Or **[download the latest version](https://github.com/wickenico/WailBrew/releases/latest)** directly from GitHub Releases. Extract the ZIP and move WailBrew.app to Applications.

To upgrade an existing Homebrew installation of WailBrew:

```bash
brew upgrade --cask wailbrew
```

For a manual upgrade, quit WailBrew and replace only its application bundle. Keep your configuration folder and webview data intact; see [Compatibility from 1.0](#compatibility-from-10).

## 🗑️ Uninstall

```bash
brew uninstall --cask wailbrew
```

## 💻 Requirements

WailBrew supports the following macOS versions:

- **Apple Silicon (ARM):** macOS 13.0 (Ventura) and later
- **Intel:** macOS 13.0 (Ventura) and later

The application bundle declares macOS 13 as its minimum supported version on both architectures.

[Homebrew](https://brew.sh) must be installed. While the app is primarily tested on the latest macOS versions, we strive to maintain compatibility with older supported versions. If you encounter any issues on your macOS version, please let us know by [opening an issue](https://github.com/wickenico/WailBrew/issues) or providing feedback.

## 🆚 WailBrew vs. Cakebrew

WailBrew is inspired by Cakebrew and offers an alternative with a broader Homebrew workflow. The comparison below describes general feature differences, not a version-by-version benchmark; check the [Cakebrew project](https://github.com/brunophilipe/Cakebrew) for its current capabilities.

| | **WailBrew** | **Cakebrew** |
|---|:---:|:---:|
| Manage formulae | ✅ | ✅ |
| Manage casks | ✅ | ⚠️ Limited |
| Homebrew **services** management | ✅ | ❌ |
| `brew doctor` & cleanup | ✅ | ⚠️ Partial |
| Apple Silicon native | ✅ | ✅ |
| Localized UI (12 languages) | ✅ | ❌ |
| Light / dark mode | ✅ | ⚠️ |
| Open source | ✅ (MIT) | ✅ |

## 🌍 Localizations

WailBrew ships with a localized UI in these **12 languages** (Homebrew command output itself may be in English):

- English
- German
- French
- Turkish
- Chinese (Simplified)
- Chinese (Traditional)
- Portuguese (Brazil)
- Russian
- Korean
- Hebrew (right-to-left)
- Spanish
- Italian

Want to see WailBrew in your language? Contributions are welcome - [open a Pull Request](https://github.com/wickenico/WailBrew/pulls) or [create an Issue](https://github.com/wickenico/WailBrew/issues). See [CONTRIBUTING.md](CONTRIBUTING.md) for the translation guide.

## Configuration folder

Open **Settings → Configuration folder**, choose an empty folder (for example
`~/.config/wailbrew`), then click **Move**. WailBrew transfers your settings and
Brewfile snapshots and uses the new location immediately and after restarting.
Existing files in the destination are never overwritten. Other files in the old
folder are left there; the old folder is removed only when empty.

The selected location is recorded in `WailBrew/config-location.json` under the
operating system's configuration directory (`~/Library/Application Support` on
macOS, `$XDG_CONFIG_HOME` or `~/.config` on Linux). This small record stays in its
standard location so WailBrew can find the selected folder on startup.

`WAILBREW_CONFIG_FILE` takes precedence over the saved selection. If it is set in
the app's environment, the folder control is disabled until the override is
removed and WailBrew is restarted. Without an override or saved selection,
WailBrew looks for an existing XDG configuration, then `~/.wailbrew/config.json`;
new installations use the XDG location.

## URL scheme

WailBrew registers the `wailbrew://` URL scheme, so links, scripts, Shortcuts
and launchers such as Raycast or Alfred can open it on a package:

| Link | What it does |
| --- | --- |
| `wailbrew://info/<name>` | Shows the package info |
| `wailbrew://install/<name>` | Opens the install confirmation (or the info, if it is already installed) |
| `wailbrew://update` | Opens the outdated packages and the "update all" confirmation |
| `wailbrew://check` | Refreshes the package lists and shows the outdated packages |
| `wailbrew://export` | Opens the "Export Brewfile" save dialog |
| `wailbrew://import` | Opens the file picker for a Brewfile, then its preview and confirmation |

Add `?cask` for a cask that shares its name with a formula, for example
`wailbrew://install/docker?cask`. Tap packages work with their full name
(`wailbrew://info/hashicorp/tap/terraform`).

A link never changes anything on its own: installing, updating and importing
always wait for you to confirm in the app, and exporting asks where to save.
From the terminal:

```bash
open "wailbrew://install/wget"
```

### Apple Shortcuts

Add the **Open URLs** action to a shortcut and enter one of the links above, for
example `wailbrew://check` for "Check for updates" or `wailbrew://export` for
"Export Brewfile". Run it from the menu bar, Spotlight, a hotkey or an
automation (e.g. every morning). Use **Ask for Input** before the action to build
`wailbrew://install/<name>` from what you type.

### Compatibility from 1.0

WailBrew treats the documented `wailbrew://` links as a public interface for
Shortcuts, Raycast, Alfred and other automation clients. Existing actions,
package names (including tap-qualified names) and the `?cask` flag are intended
to remain compatible across 1.x. A link that changes installed packages still
requires confirmation, including when it launches WailBrew from a closed state.

- **Configuration:** Existing JSON settings, favorites and the selected
  configuration location are retained on upgrade. Both the XDG and legacy
  directory layouts described above remain supported; `WAILBREW_CONFIG_FILE`
  is still honored. Back up your configuration before manually editing it.
- **Snapshots and Brewfiles:** Snapshots remain standard Homebrew Brewfiles
  under the `snapshots` directory next to the active configuration file.
  Existing timestamped `.Brewfile` snapshots remain readable, and Brewfile
  import continues to preview changes before confirmation.
- **Preferences:** Theme, language, sidebar and package view preferences are
  retained on normal upgrades using the same application identity.

If an incompatible change becomes necessary, it will be documented in the
release notes with migration guidance. These commitments concern WailBrew's
public interfaces, not the internal Go/JavaScript bindings or changes made by
Homebrew itself. Downgrading is not guaranteed to preserve newer settings.

## Network access & privacy

WailBrew manages packages using your local Homebrew installation. Some operations need internet access. The desktop app does not implement its own usage tracking, advertising or remote crash-reporting service.

| Operation | Destination and data | When |
| --- | --- | --- |
| WailBrew version check | `brew info --cask --json=v2 wailbrew`; Homebrew resolves the published cask version, which WailBrew compares locally. No separate GitHub release API request. | Update dialog and background update cycle |
| Homebrew refresh and package operations | Homebrew API, tap remotes, registries and package download hosts (e.g. GitHub/GHCR), or configured mirrors. Requests depend on the command and installed Homebrew configuration. | Startup refresh, periodic checks (every 15 minutes while visible), manual refresh, installation, upgrade and other network-dependent commands |
| Trending | GET `formulae.brew.sh/api/analytics/…` for the selected package type, metric and time period; reads aggregate Homebrew download counts. | When viewing Trending; cached results can be shown if the request fails |
| Package details | GET `formulae.brew.sh/api/formula/<name>.json` or `/api/cask/<name>.json`; the selected package name is part of the URL. | When opening uncached core package details; tap-qualified names are excluded from this direct lookup |
| Adoptable apps | GET `formulae.brew.sh/api/cask.json` (with conditional cache revalidation). Matching the downloaded catalog to locally installed app bundles happens on your Mac. | When scanning for adoptable apps |
| Security scan | `brew vulns --json`; Homebrew may contact OSV.dev using package/version or SBOM information needed for vulnerability lookup. | When a vulnerability scan is requested, and after updating affected packages from the Security view |
| Report a bug from the session log | GitHub issue-form URL containing the WailBrew version, OS/architecture if available, and a bounded log excerpt. | Only when clicking Report a Bug; the issue is not submitted automatically |
| Proxy test | GET to the entered test URL (default `https://brew.sh`) through the entered proxy. | When clicking the proxy test button |

The Trending and adoption requests honor the configured proxy and, if set in the environment, `HOMEBREW_API_DOMAIN`. The package-details lookup runs directly in the system webview; it does not explicitly use the app's custom proxy. Homebrew subprocesses receive the configured proxy and bottle mirror. Homebrew's own [analytics settings](https://docs.brew.sh/Analytics) are separate from WailBrew and controlled by Homebrew.

Settings, favorites, snapshots and session logs are kept locally; WailBrew does not implement automatic upload of these files. The explicit Report a Bug action opens GitHub with diagnostic information in the URL, including a log excerpt; review your logs for sensitive information before using it. Installed app icons are read locally. Clicking external links (e.g. release notes, package homepages, GitHub, Reddit, OSV or sponsorship pages) opens your browser and is subject to those sites' policies. As with other internet requests, remote servers and proxies may see your IP address, request metadata and the requested resource.

See [SECURITY.md](SECURITY.md) for private vulnerability reporting.

## ❓ FAQ

**Is WailBrew free?**
Yes. WailBrew is completely free and open source under the MIT license.

**Does it work on Apple Silicon (M1/M2/M3/M4)?**
Yes - WailBrew runs natively on both Apple Silicon and Intel Macs. Versions 0.15.1 and 0.15.2 were accidentally published for Apple Silicon only; Intel support was restored in 0.15.3 ([#638](https://github.com/wickenico/WailBrew/issues/638)).

**Do I still need Homebrew installed?**
Yes. WailBrew is a graphical front-end for Homebrew, so `brew` must be installed. WailBrew auto-detects the brew path for your architecture.

**How is WailBrew different from Cakebrew?**
WailBrew is an actively maintained, modern alternative with cask and services management, a localized UI in 12 languages, light/dark mode, and native Apple Silicon support. See the [comparison above](#-wailbrew-vs-cakebrew).

**How does WailBrew run Homebrew commands?**
WailBrew calls the installed `brew` CLI. Session logs help you inspect the commands and their output. Package changes have the same effects and permission requirements as when using Homebrew directly.

**Why does macOS ask for access when I uninstall or adopt a cask?**
WailBrew does not require Full Disk Access for everyday package management. Homebrew can encounter protected files when removing an app or its leftovers (especially with `--zap`), and macOS can block changes to app bundles independently of file access.

- On macOS 27.3 and later, open System Settings › Privacy & Security when prompted. If macOS offers a folder selection, authorize only the protected folders required by the specific operation. For app bundle changes, use System & App Protection Override and allow only the affected app if offered.
- On earlier macOS versions, use App Management for app bundle changes or Full Disk Access only if Homebrew cannot remove protected files and you trust the requesting app.
- Check the uninstall log for the affected paths. WailBrew shows explicitly reported paths when available; Homebrew may also return only a generic error. Cask cleanup locations vary, so there is no universal list of required folders.
- Add WailBrew (or the terminal/IDE that launched it), restart the relevant app if needed, and retry. Review or revoke permissions after the operation if you no longer need them.

WailBrew does not grant these permissions itself or bypass system protections. For more information see [Apple's privacy permission guide](https://support.apple.com/en-us/149699) and [Homebrew's Cask Cookbook](https://docs.brew.sh/Cask-Cookbook#stanza-zap).

**Is it available for Linux or Windows?**
WailBrew targets macOS. There is partial Linux support; see the troubleshooting note below.

## 📰 Featured In

WailBrew has been featured by a number of publications and communities:

- <a href="https://www.howtogeek.com/best-free-mac-utilities-that-actually-make-a-difference/" target="_blank" rel="noopener noreferrer">How-To Geek</a>
- <a href="https://talk.macpowerusers.com/t/wailbrew-new-homebrew-gui-manager" target="_blank" rel="noopener noreferrer">Mac Power Users</a>
- <a href="https://www.ifun.de/wailbrew-einfache-grafische-oberflaeche-fuer-homebrew-266778/" target="_blank" rel="noopener noreferrer">iFun</a>
- <a href="https://alternativeto.net/software/wailbrew/about/" target="_blank" rel="noopener noreferrer">AlternativeTo</a>

<details>
<summary>See more coverage</summary>

- <a href="https://vvmac.com/wordpress_b/wailbrew-pare-homebrew-dune-interface-graphique/" target="_blank" rel="noopener noreferrer">VVMac</a>
- <a href="https://softwareontheweb.com/product/wailbrew" target="_blank" rel="noopener noreferrer">Software on the web</a>
- <a href="https://madewithreactjs.com/wailbrew" target="_blank" rel="noopener noreferrer">Made with ReactJS</a>
- <a href="https://tom-doerr.github.io/repo_posts/" target="_blank" rel="noopener noreferrer">Tom Doerr Repository Showcase</a>
- <a href="https://medium.com/macoclock/10-super-niche-mac-apps-that-completely-transformed-my-mac-ee0671c693bc" target="_blank" rel="noopener noreferrer">Medium</a>
- <a href="https://www.sir-apfelot.de/5-app-empfehlungen-im-november-2025-67869/" target="_blank" rel="noopener noreferrer">Sir Apfelot</a>
- <a href="https://mac-utils.com/wailbrew/" target="_blank" rel="noopener noreferrer">Mac Utils</a>
- <a href="https://brandonvisca.com/wailbrew-interface-graphique-homebrew/" target="_blank" rel="noopener noreferrer">Brandon Visca</a>
- <a href="https://www.apfeltalk.de/magazin/news/dieser-neue-texteditor-koennte-nano-auf-linux-und-macos-abloesen/" target="_blank" rel="noopener noreferrer">Apfeltalk</a>
- <a href="https://www.macgadget.de/index.php/News/2025/10/24/Ticker-Guenstige-Aqara-Sicherheitskamera-mit-HomeKit-Steinberg-und-macOS-26-FRITZOS" target="_blank" rel="noopener noreferrer">Mac Gadget</a>
- <a href="https://macked.app/wailbrew-homebrew.html" target="_blank" rel="noopener noreferrer">Macked</a>

</details>

## ❤️ Sponsor

WailBrew is free and open source, built and maintained in my spare time. Sponsorship helps cover the Apple Developer Program membership (\$99/year, required for code signing & notarization) and supports ongoing maintenance, accessibility, translations, testing and new features.

If WailBrew saves you time, please consider supporting its development:

- ☕ **[Buy me a coffee on Ko-fi](https://ko-fi.com/wickenico)** - one-time tip
- 💳 **[PayPal](https://paypal.me/nicowickersheim)** - one-time donation
- 💖 **[GitHub Sponsors](https://github.com/sponsors/wickenico)** - recurring support

Every contribution, big or small, is genuinely appreciated and helps keep WailBrew maintained. 🙏

### Sponsors

Thank you to everyone who has sponsored WailBrew on GitHub and helped make the road to 1.0 possible:

<!-- sponsors --><a href="https://github.com/ptntp"><img src="https:&#x2F;&#x2F;github.com&#x2F;ptntp.png" width="60px" alt="User avatar: Yu8n" /></a><a href="https://github.com/phbusson"><img src="https:&#x2F;&#x2F;github.com&#x2F;phbusson.png" width="60px" alt="User avatar: " /></a><a href="https://github.com/cortig"><img src="https:&#x2F;&#x2F;github.com&#x2F;cortig.png" width="60px" alt="User avatar: " /></a><a href="https://github.com/andpia"><img src="https:&#x2F;&#x2F;github.com&#x2F;andpia.png" width="60px" alt="User avatar: Andrea Piattino" /></a><a href="https://github.com/Lampenbauer"><img src="https:&#x2F;&#x2F;github.com&#x2F;Lampenbauer.png" width="60px" alt="User avatar: Mario Meyer" /></a><a href="https://github.com/mbgroen"><img src="https:&#x2F;&#x2F;github.com&#x2F;mbgroen.png" width="60px" alt="User avatar: " /></a><!-- sponsors -->

## 🛠️ Contributing

Interested in contributing to WailBrew? We welcome contributions of all kinds!

- **Code contributions**: Bug fixes, features, improvements
- **Translations**: Help localize WailBrew to more languages
- **Bug reports**: Found an issue? Let us know
- **Feature ideas**: [Help shape WailBrew beyond 1.0](https://github.com/wickenico/WailBrew/discussions/699) or start a discussion in [Ideas](https://github.com/wickenico/WailBrew/discussions/categories/ideas)

Please see [CONTRIBUTING.md](CONTRIBUTING.md) for detailed development setup, how to build from source, and contribution guidelines.

## 🐛 Troubleshooting & Support

### Common Issues
- **Linux running problem**: Check this [post](https://github.com/wickenico/WailBrew/issues/138#issue-3660201918) from [dsmyth](https://github.com/dsmyth), thank you!
- **Homebrew not found**: Ensure Homebrew is correctly installed
- **Permission errors**: May need to run the app with appropriate permissions
- **Slow performance**: Close other resource-intensive applications

### Support

For questions, ideas or community feedback:
- Read the [Homebrew guides](https://www.wailbrew.app/guides) on updating, uninstalling and cleaning up packages, managing services and backing up your setup
- Ask questions or share ideas on [GitHub Discussions](https://github.com/wickenico/WailBrew/discussions)
- Tell us [how you use WailBrew](https://github.com/wickenico/WailBrew/discussions/700) and share your favorite workflows
- Visit [r/WailBrew](https://www.reddit.com/r/WailBrew) for community support

For bugs and reproducible problems:
- Check [existing issues](https://github.com/wickenico/WailBrew/issues) on GitHub
- Create a [new issue](https://github.com/wickenico/WailBrew/issues/new) if needed
- See [CONTRIBUTING.md](CONTRIBUTING.md) for more details on reporting bugs
- Found a security issue? Please report it privately as described in [SECURITY.md](SECURITY.md)

## 📝 License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.

## 🏆 Acknowledgments
- [Wails](https://wails.io) community for the framework
- [Cakebrew](https://www.cakebrew.com/) as inspiration

---

<p align="center">
  <strong>WailBrew</strong> makes Homebrew management simple and accessible for all macOS users.<br>
  Try it out and streamline your package management workflow! 🍺
</p>
