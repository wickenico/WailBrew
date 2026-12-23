import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckForUpdates, SetWindowTheme } from "../../../bindings/WailBrew/app";
import { ThemeProvider, useTheme } from "../../context/ThemeContext";
import { useSidebar } from "../../hooks/useSidebar";
import { useSponsorPrompt } from "../../hooks/useSponsorPrompt";
import i18n from "../../i18n";
import HeaderRow from "../HeaderRow";
import UpdateDialog from "../UpdateDialog";

vi.mock("../../../bindings/WailBrew/app");
const openURL = vi.hoisted(() => vi.fn());
vi.mock("@wailsio/runtime", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@wailsio/runtime")>()),
    Browser: { OpenURL: openURL },
    System: { Environment: () => Promise.resolve({ OS: "darwin" }) },
}));

describe("0.15.8 to 1.0.0", () => {
    beforeEach(() => {
        localStorage.clear();
        vi.clearAllMocks();
        vi.mocked(SetWindowTheme).mockResolvedValue(undefined);
    });

    afterEach(async () => {
        await i18n.changeLanguage("en");
        localStorage.clear();
    });

    it.each(["light", "dark"] as const)("preserves the existing %s theme", (theme) => {
        localStorage.setItem("theme", theme);
        const { result } = renderHook(() => useTheme(), { wrapper: ThemeProvider });
        expect(result.current.preference).toBe(theme);
        expect(result.current.theme).toBe(theme);
        expect(localStorage.getItem("theme")).toBe(theme);
    });

    it("preserves sidebar size and collapsed state", async () => {
        localStorage.setItem("sidebarWidth", "312");
        localStorage.setItem("sidebarCollapsed", "true");
        const { result } = renderHook(() => useSidebar());
        await act(async () => {});
        expect(result.current.sidebarWidth).toBe(312);
        expect(result.current.isSidebarCollapsed).toBe(true);
    });

    it("preserves search history", async () => {
        localStorage.setItem("wailbrew_search_history", JSON.stringify(["wget", "visual-studio-code"]));
        render(<HeaderRow title="Installed" searchQuery="" onSearchChange={vi.fn()} onClearSearch={vi.fn()} />);
        await userEvent.click(screen.getByRole("textbox"));
        expect(await screen.findByRole("button", { name: "wget" })).toBeVisible();
        expect(screen.getByRole("button", { name: "visual-studio-code" })).toBeVisible();
    });

    it("does not ask for sponsorship again after upgrade", () => {
        localStorage.setItem("sponsorPrompt.updatedPackages", "28");
        localStorage.setItem("sponsorPrompt.shown", "true");
        const { result } = renderHook(() => useSponsorPrompt());
        expect(result.current.updatedCount).toBe(28);
        act(() => result.current.recordUpdates(3));
        expect(result.current.updatedCount).toBe(31);
        expect(result.current.isPending).toBe(false);
    });

    it("restores the selected language using the existing storage key", async () => {
        localStorage.setItem("i18nextLng", "de");
        await i18n.changeLanguage();
        expect(i18n.resolvedLanguage).toBe("de");
        expect(document.documentElement.lang).toBe("de");
    });

    const releaseURL = "https://github.com/wickenico/WailBrew/releases/tag/v1.0.0";

    it.each([true, false])("offers the correct upgrade path (Homebrew installed: %s)", async (installedViaHomebrew) => {
        vi.mocked(CheckForUpdates).mockResolvedValue({
            available: true,
            currentVersion: "0.15.8",
            latestVersion: "1.0.0",
            installedViaHomebrew,
            releaseUrl: releaseURL,
        });
        const onUpdateNow = vi.fn();
        render(<UpdateDialog isOpen onClose={vi.fn()} onUpdateNow={onUpdateNow} />);
        expect(await screen.findByText("1.0.0")).toBeVisible();
        expect(screen.getByText("0.15.8")).toBeVisible();
        const key = installedViaHomebrew ? "updateDialog.updateNow" : "updateDialog.openReleasePage";
        await userEvent.click(screen.getByRole("button", { name: i18n.t(key) }));
        await waitFor(() => {
            if (installedViaHomebrew) expect(onUpdateNow).toHaveBeenCalledOnce();
            else expect(openURL).toHaveBeenCalledWith(releaseURL);
        });
    });
});
