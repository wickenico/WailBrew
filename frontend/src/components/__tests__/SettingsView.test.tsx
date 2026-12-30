import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Window } from "@wailsio/runtime";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    CheckBrewLocation,
    GetAppVersion,
    GetAutoCleanupAfterUpgrade,
    GetAutoRelaunch,
    GetBrewPath,
    GetCaskAppDir,
    GetCustomCaskOpts,
    GetCustomOutdatedArgs,
    GetHomebrewVersion,
    GetKeepInMenuBar,
    GetLandingTab,
    GetMacOSReleaseName,
    GetMacOSVersion,
    GetMirrorSource,
    GetNoQuarantine,
    GetOutdatedFlag,
    GetProxy,
    GetSortFavoritesToTop,
    GetSystemArchitecture,
    GetUninstallCaskWithZap,
    SetAutoCleanupAfterUpgrade,
    SetAutoRelaunch,
    SetKeepInMenuBar,
    SetLandingTab,
    SetMirrorSource,
    SetNoQuarantine,
    SetSortFavoritesToTop,
} from "../../../bindings/WailBrew/app";
import { ThemeProvider } from "../../context/ThemeContext";
import { resolveAllBindings } from "../../test/bindings";
import SettingsView from "../SettingsView";

vi.mock("../../../bindings/WailBrew/app");

/** Values the view reads on mount, like a fresh install would return. */
function mockDefaultSettings() {
    resolveAllBindings();
    for (const read of [
        GetAppVersion,
        GetBrewPath,
        GetCaskAppDir,
        GetCustomCaskOpts,
        GetCustomOutdatedArgs,
        GetHomebrewVersion,
        GetMacOSReleaseName,
        GetMacOSVersion,
        GetProxy,
        GetSystemArchitecture,
    ]) {
        vi.mocked(read).mockResolvedValue("" as never);
    }
    for (const read of [
        GetAutoCleanupAfterUpgrade,
        GetAutoRelaunch,
        GetKeepInMenuBar,
        GetNoQuarantine,
        GetSortFavoritesToTop,
        GetUninstallCaskWithZap,
    ]) {
        vi.mocked(read).mockResolvedValue(false as never);
    }
    vi.mocked(GetMirrorSource).mockResolvedValue({ bottleDomain: "" });
    vi.mocked(GetLandingTab).mockResolvedValue("installed");
    vi.mocked(GetOutdatedFlag).mockResolvedValue("greedy-auto-updates");
    vi.mocked(CheckBrewLocation).mockResolvedValue({ hasSuggestion: false } as never);
}

function renderSettings(props: Partial<React.ComponentProps<typeof SettingsView>> = {}) {
    return render(
        <ThemeProvider>
            <SettingsView
                onRefreshPackages={vi.fn()}
                onSortFavoritesToTopChange={vi.fn()}
                cards={false}
                onPackageViewChange={vi.fn()}
                onClose={vi.fn()}
                {...props}
            />
        </ThemeProvider>,
    );
}

async function openCategory(name: string) {
    await userEvent.click(await screen.findByRole("tab", { name }));
}

const autoCleanupToggle = () => document.getElementById("settings-auto-cleanup-toggle") as HTMLElement;

describe("SettingsView", () => {
    beforeEach(mockDefaultSettings);

    it.each([
        ["arm64", "Apple Silicon (arm64)"],
        ["amd64", "Intel (x86_64)"],
    ])("displays system information for %s", async (architecture, chip) => {
        vi.mocked(GetMacOSVersion).mockResolvedValue("27.3");
        vi.mocked(GetMacOSReleaseName).mockResolvedValue("Golden Gate");
        vi.mocked(GetSystemArchitecture).mockResolvedValue(architecture);
        vi.mocked(GetHomebrewVersion).mockResolvedValue("5.0.0");
        vi.mocked(GetAppVersion).mockResolvedValue("0.15.8");

        renderSettings();

        expect(await screen.findByText("macOS Golden Gate 27.3")).toBeInTheDocument();
        expect(screen.getByText(chip)).toBeInTheDocument();
        expect(screen.getByText("5.0.0")).toBeInTheDocument();
        expect(screen.getByText("0.15.8")).toBeInTheDocument();
    });

    it("copies only the displayed system information for support", async () => {
        vi.mocked(GetMacOSVersion).mockResolvedValue("27.3");
        vi.mocked(GetMacOSReleaseName).mockResolvedValue("Golden Gate");
        vi.mocked(GetSystemArchitecture).mockResolvedValue("arm64");
        vi.mocked(GetHomebrewVersion).mockResolvedValue("5.0.0");
        vi.mocked(GetAppVersion).mockResolvedValue("0.15.8");
        vi.mocked(GetProxy).mockResolvedValue("http://user:secret@example.com");

        const user = userEvent.setup();
        renderSettings();
        await screen.findByText("macOS Golden Gate 27.3");
        await user.click(screen.getByRole("button", { name: "Copy system information" }));
        expect(await navigator.clipboard.readText()).toBe(
            "OS: macOS Golden Gate 27.3\nChip: Apple Silicon (arm64)\nHomebrew: 5.0.0\nWailBrew: 0.15.8",
        );
        expect(screen.getByRole("button", { name: "System information copied" })).toBeInTheDocument();
    });

    it("saves the menu bar setting on macOS", async () => {
        const userAgent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Macintosh; Intel Mac OS X");
        renderSettings();
        const toggle = await screen.findByRole("switch", { name: "Keep Running in Menu Bar" });
        expect(toggle).not.toBeChecked();
        await userEvent.click(toggle);
        expect(SetKeepInMenuBar).toHaveBeenCalledWith(true);
        await waitFor(() => expect(toggle).toBeChecked());
        userAgent.mockRestore();
    });

    it("hides the menu bar setting on other platforms", async () => {
        const userAgent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("X11; Linux x86_64");
        renderSettings();
        await screen.findByRole("switch", { name: "Sort Favorites to Top" });
        expect(screen.queryByRole("switch", { name: "Keep Running in Menu Bar" })).not.toBeInTheDocument();
        userAgent.mockRestore();
    });

    it("closes via the close button and Escape", async () => {
        const onClose = vi.fn();
        renderSettings({ onClose });
        await userEvent.click(await screen.findByRole("button", { name: "Close" }));
        expect(onClose).toHaveBeenCalledTimes(1);
        await userEvent.keyboard("{Escape}");
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it("keeps settings open on Escape when a dialog has priority", async () => {
        const onClose = vi.fn();
        renderSettings({ onClose, escapeDisabled: true });
        await screen.findByRole("tab", { name: "General" });
        await userEvent.keyboard("{Escape}");
        expect(onClose).not.toHaveBeenCalled();
    });

    it("saves only the bottle domain and removes the override without refreshing Homebrew", async () => {
        const refresh = vi.fn();
        const domain = "https://mirrors.ustc.edu.cn/homebrew-bottles";
        vi.mocked(GetMirrorSource).mockResolvedValue({
            bottleDomain: domain,
            gitRemote: "https://old.example/brew.git",
        });
        renderSettings({ onRefreshPackages: refresh });
        await openCategory("Network");
        const select = await screen.findByLabelText("Select Mirror Source");
        await waitFor(() => expect(select).toHaveValue("ustc"));
        const card = select.closest(".settings-card") as HTMLElement;
        await userEvent.click(card.querySelector("button") as HTMLElement);
        const save = card.querySelector(".settings-btn-primary") as HTMLElement;
        expect(save).toBeDisabled();
        const header = card.querySelector(".settings-card-value");
        expect(header).toHaveTextContent("USTC");
        await userEvent.selectOptions(select, "official");
        expect(header).toHaveTextContent("USTC");
        await userEvent.click(card.querySelector(".settings-btn-secondary") as HTMLElement);
        expect(select).toHaveValue("ustc");
        await userEvent.selectOptions(select, "custom");
        expect(document.getElementById("settings-mirror-git-remote")).toBeNull();
        expect(save).toBeDisabled();
        const custom = "https://example.org/bottles";
        const input = document.getElementById("settings-mirror-bottle-domain") as HTMLElement;
        // Pasted, not typed: every keystroke re-renders all settings, which times out on slow CI runners.
        await userEvent.click(input);
        await userEvent.paste("ftp://example.org/bottles");
        expect(save).toBeDisabled();
        expect(input).toHaveAttribute("aria-invalid", "true");
        await userEvent.clear(input);
        await userEvent.paste(`${custom}/`);
        await userEvent.click(save);
        expect(SetMirrorSource).toHaveBeenCalledWith(custom);
        expect(header).toHaveTextContent(custom);
        expect(save).toBeDisabled();
        await userEvent.selectOptions(select, "official");
        await userEvent.click(save);
        expect(SetMirrorSource).toHaveBeenLastCalledWith("");
        expect(header).toHaveTextContent("Official (Default)");
        expect(refresh).not.toHaveBeenCalled();
    });

    it("shows persisted settings as they were saved", async () => {
        vi.mocked(GetAutoCleanupAfterUpgrade).mockResolvedValue(true);
        renderSettings();
        await openCategory("Packages & Updates");
        await waitFor(() => expect(autoCleanupToggle()).toHaveAttribute("aria-checked", "true"));
    });

    it("saves a toggled setting through its binding and reflects it", async () => {
        renderSettings();
        await openCategory("Packages & Updates");
        await waitFor(() => expect(GetAutoCleanupAfterUpgrade).toHaveBeenCalled());
        expect(autoCleanupToggle()).toHaveAttribute("aria-checked", "false");

        await userEvent.click(autoCleanupToggle());
        expect(SetAutoCleanupAfterUpgrade).toHaveBeenCalledWith(true);
        await waitFor(() => expect(autoCleanupToggle()).toHaveAttribute("aria-checked", "true"));
    });

    it("keeps the old value when saving fails", async () => {
        vi.mocked(SetAutoCleanupAfterUpgrade).mockRejectedValue(new Error("disk full"));
        renderSettings();
        await openCategory("Packages & Updates");
        await waitFor(() => expect(GetAutoCleanupAfterUpgrade).toHaveBeenCalled());

        await userEvent.click(autoCleanupToggle());
        await waitFor(() => expect(SetAutoCleanupAfterUpgrade).toHaveBeenCalled());
        expect(autoCleanupToggle()).toHaveAttribute("aria-checked", "false");
    });

    it("saves the start page immediately and updates the shared package view", async () => {
        const onPackageViewChange = vi.fn();
        renderSettings({ onPackageViewChange });
        await userEvent.selectOptions(await screen.findByLabelText("Landing Tab"), "casks");
        await waitFor(() => expect(SetLandingTab).toHaveBeenCalledWith("casks"));
        expect(screen.getByLabelText("Landing Tab")).toHaveValue("casks");
        await userEvent.selectOptions(screen.getByLabelText("Package view"), "cards");
        expect(onPackageViewChange).toHaveBeenCalledWith(true);
    });

    it("applies and remembers the chosen display size", async () => {
        const setZoom = vi.spyOn(Window, "SetZoom").mockResolvedValue();
        renderSettings();

        await userEvent.selectOptions(await screen.findByLabelText("Display size"), "125%");

        expect(setZoom).toHaveBeenCalledWith(1.25);
        expect(localStorage.getItem("displaySize")).toBe("125");
        expect(screen.getByLabelText("Display size")).toHaveValue("125");
        localStorage.removeItem("displaySize");
    });

    it("makes app reopening unavailable until quarantine removal is enabled without changing the saved preference", async () => {
        vi.mocked(GetAutoRelaunch).mockResolvedValue(true);
        renderSettings();
        await openCategory("Packages & Updates");
        const reopen = screen.getByRole("switch", { name: "Reopen apps after installation or update" });
        expect(reopen).toBeDisabled();
        expect(reopen).toHaveAttribute("aria-checked", "false");
        await userEvent.click(screen.getByRole("switch", { name: "Remove quarantine attribute for Casks" }));
        await waitFor(() => expect(SetNoQuarantine).toHaveBeenCalledWith(true));
        expect(reopen).toBeEnabled();
        expect(reopen).toHaveAttribute("aria-checked", "true");
        expect(SetAutoRelaunch).not.toHaveBeenCalled();
    });

    it("tells the app when favorites sorting changes", async () => {
        const onSortFavoritesToTopChange = vi.fn();
        renderSettings({ onSortFavoritesToTopChange });
        await waitFor(() => expect(GetSortFavoritesToTop).toHaveBeenCalled());

        const card = screen.getByText("Sort Favorites to Top").closest(".settings-card") as HTMLElement;
        await userEvent.click(card.querySelector("button[role='switch']") as HTMLElement);
        await waitFor(() => expect(SetSortFavoritesToTop).toHaveBeenCalledWith(true));
        expect(onSortFavoritesToTopChange).toHaveBeenCalledWith(true);
    });
});
