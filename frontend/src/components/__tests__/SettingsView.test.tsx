import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    CheckBrewLocation,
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
    SetMirrorSource,
    SetSortFavoritesToTop,
} from "../../../bindings/WailBrew/app";
import { resolveAllBindings } from "../../test/bindings";
import SettingsView from "../SettingsView";

vi.mock("../../../bindings/WailBrew/app");

/** Values the view reads on mount, like a fresh install would return. */
function mockDefaultSettings() {
    resolveAllBindings();
    for (const read of [
        GetBrewPath,
        GetCaskAppDir,
        GetCustomCaskOpts,
        GetCustomOutdatedArgs,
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

const autoCleanupToggle = () => document.getElementById("settings-auto-cleanup-toggle") as HTMLElement;

describe("SettingsView", () => {
    beforeEach(mockDefaultSettings);

    it("saves only the bottle domain and removes the override without refreshing Homebrew", async () => {
        const refresh = vi.fn();
        const domain = "https://mirrors.ustc.edu.cn/homebrew-bottles";
        vi.mocked(GetMirrorSource).mockResolvedValue({
            bottleDomain: domain,
            gitRemote: "https://old.example/brew.git",
        });
        render(<SettingsView onRefreshPackages={refresh} onSortFavoritesToTopChange={vi.fn()} />);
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
        await userEvent.type(input, "ftp://example.org/bottles");
        expect(save).toBeDisabled();
        expect(input).toHaveAttribute("aria-invalid", "true");
        await userEvent.clear(input);
        await userEvent.type(input, `${custom}/`);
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
