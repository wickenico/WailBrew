import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    CheckBrewLocation,
    GetAdminUsername,
    GetAutoCleanupAfterUpgrade,
    GetAutoRelaunch,
    GetBrewPath,
    GetCaskAppDir,
    GetCustomCaskOpts,
    GetCustomOutdatedArgs,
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
    SetSortFavoritesToTop,
} from "../../../bindings/WailBrew/app";
import { resolveAllBindings } from "../../test/bindings";
import SettingsView from "../SettingsView";

vi.mock("../../../bindings/WailBrew/app");

/** Values the view reads on mount, like a fresh install would return. */
function mockDefaultSettings() {
    resolveAllBindings();
    for (const read of [
        GetAdminUsername,
        GetBrewPath,
        GetCaskAppDir,
        GetCustomCaskOpts,
        GetCustomOutdatedArgs,
        GetMacOSReleaseName,
        GetMacOSVersion,
        GetMirrorSource,
        GetProxy,
        GetSystemArchitecture,
    ]) {
        vi.mocked(read).mockResolvedValue("" as never);
    }
    for (const read of [
        GetAutoCleanupAfterUpgrade,
        GetAutoRelaunch,
        GetNoQuarantine,
        GetSortFavoritesToTop,
        GetUninstallCaskWithZap,
    ]) {
        vi.mocked(read).mockResolvedValue(false as never);
    }
    vi.mocked(GetLandingTab).mockResolvedValue("installed");
    vi.mocked(GetOutdatedFlag).mockResolvedValue("greedy-auto-updates");
    vi.mocked(CheckBrewLocation).mockResolvedValue({ hasSuggestion: false } as never);
}

const autoCleanupToggle = () => document.getElementById("settings-auto-cleanup-toggle") as HTMLElement;

describe("SettingsView", () => {
    beforeEach(mockDefaultSettings);

    it("shows persisted settings as they were saved", async () => {
        vi.mocked(GetAutoCleanupAfterUpgrade).mockResolvedValue(true);
        render(<SettingsView onRefreshPackages={vi.fn()} onSortFavoritesToTopChange={vi.fn()} />);
        await waitFor(() => expect(autoCleanupToggle()).toHaveAttribute("aria-checked", "true"));
    });

    it("saves a toggled setting through its binding and reflects it", async () => {
        render(<SettingsView onRefreshPackages={vi.fn()} onSortFavoritesToTopChange={vi.fn()} />);
        await waitFor(() => expect(GetAutoCleanupAfterUpgrade).toHaveBeenCalled());
        expect(autoCleanupToggle()).toHaveAttribute("aria-checked", "false");

        await userEvent.click(autoCleanupToggle());
        expect(SetAutoCleanupAfterUpgrade).toHaveBeenCalledWith(true);
        await waitFor(() => expect(autoCleanupToggle()).toHaveAttribute("aria-checked", "true"));
    });

    it("keeps the old value when saving fails", async () => {
        vi.mocked(SetAutoCleanupAfterUpgrade).mockRejectedValue(new Error("disk full"));
        render(<SettingsView onRefreshPackages={vi.fn()} onSortFavoritesToTopChange={vi.fn()} />);
        await waitFor(() => expect(GetAutoCleanupAfterUpgrade).toHaveBeenCalled());

        await userEvent.click(autoCleanupToggle());
        await waitFor(() => expect(SetAutoCleanupAfterUpgrade).toHaveBeenCalled());
        expect(autoCleanupToggle()).toHaveAttribute("aria-checked", "false");
    });

    it("tells the app when favorites sorting changes", async () => {
        const onSortFavoritesToTopChange = vi.fn();
        render(<SettingsView onRefreshPackages={vi.fn()} onSortFavoritesToTopChange={onSortFavoritesToTopChange} />);
        await waitFor(() => expect(GetSortFavoritesToTop).toHaveBeenCalled());

        const card = screen.getByText("Sort Favorites to Top").closest(".settings-card") as HTMLElement;
        await userEvent.click(card.querySelector("button[role='switch']") as HTMLElement);
        await waitFor(() => expect(SetSortFavoritesToTop).toHaveBeenCalledWith(true));
        expect(onSortFavoritesToTopChange).toHaveBeenCalledWith(true);
    });
});
