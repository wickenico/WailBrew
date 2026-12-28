import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GetInstalledDependents, GetUninstallCaskWithZap, RemoveBrewPackage } from "../../../bindings/WailBrew/app";
import { emit, listenerCount, resetEventBus } from "../../test/eventBus";
import type { PackageEntry } from "../../types";
import { useUninstallOperation } from "../useUninstallOperation";

vi.mock("../../../bindings/WailBrew/app");
vi.mock("../../utils/events", async () => await import("../../test/eventBus"));

const openssl: PackageEntry = { name: "openssl", installedVersion: "3.0", isInstalled: true };
const firefox: PackageEntry = { name: "firefox", installedVersion: "1", isInstalled: true, isCask: true };

function setup(selectedPackage: PackageEntry | null = openssl) {
    const options = {
        selectedPackage,
        selectPackage: vi.fn(),
        isCaskView: false,
        isPinned: vi.fn().mockReturnValue(false),
        refreshPackages: vi.fn().mockResolvedValue(undefined),
        onUninstalled: vi.fn(),
        revealIfRunning: vi.fn().mockReturnValue(false),
    };
    return { options, ...renderHook(() => useUninstallOperation(options)) };
}

describe("useUninstallOperation", () => {
    beforeEach(() => {
        resetEventBus();
        vi.mocked(RemoveBrewPackage).mockReset();
        vi.mocked(GetInstalledDependents).mockReset();
        vi.mocked(GetUninstallCaskWithZap).mockReset();
    });

    it("lists dependents before confirming", async () => {
        vi.mocked(GetInstalledDependents).mockResolvedValue(["curl", "git"]);
        const { result } = setup();
        await act(() => result.current.handleUninstallPackage(openssl));
        expect(result.current.showConfirm).toBe(true);
        expect(result.current.uninstallDependents).toEqual(["curl", "git"]);
        expect(result.current.uninstallIsCask).toBe(false);
    });

    it("reads the persisted zap setting for casks", async () => {
        vi.mocked(GetInstalledDependents).mockResolvedValue([]);
        vi.mocked(GetUninstallCaskWithZap).mockResolvedValue(true);
        const { result } = setup(firefox);
        await act(() => result.current.handleUninstallPackage(firefox));
        expect(result.current.uninstallIsCask).toBe(true);
        expect(result.current.zapUninstall).toBe(true);
    });

    it("unpins a pinned package as part of the confirmed uninstall", async () => {
        vi.mocked(GetInstalledDependents).mockResolvedValue([]);
        vi.mocked(RemoveBrewPackage).mockResolvedValue("");
        const { result, options } = setup();
        options.isPinned.mockReturnValue(true);
        await act(() => result.current.handleUninstallPackage(openssl));
        expect(result.current.uninstallIsPinned).toBe(true);
        await act(async () => result.current.confirmUninstall());
        expect(RemoveBrewPackage).toHaveBeenCalledWith("openssl", false, false, true);
    });

    it("streams output, refreshes and then reports the removed package", async () => {
        vi.mocked(RemoveBrewPackage).mockResolvedValue(undefined as never);
        const { result, options } = setup();
        await act(async () => result.current.confirmUninstall());
        expect(RemoveBrewPackage).toHaveBeenCalledWith("openssl", false, false, false);
        expect(result.current.isUninstallRunning).toBe(true);

        await act(() => emit("packageUninstallProgress", "Uninstalling openssl..."));
        expect(result.current.uninstallLogs).toContain("Uninstalling openssl...");

        await act(() =>
            emit("packageUninstallComplete", JSON.stringify({ message: "✅ Removed", status: "completed" })),
        );
        expect(options.refreshPackages).toHaveBeenCalled();
        expect(options.onUninstalled).toHaveBeenCalledWith("openssl");
        expect(result.current.isUninstallRunning).toBe(false);
        expect(listenerCount("packageUninstallComplete")).toBe(0);
    });

    it("shows a backend failure in the log", async () => {
        vi.mocked(RemoveBrewPackage).mockRejectedValue(new Error("nope"));
        const { result, options } = setup();
        await act(async () => result.current.confirmUninstall());
        expect(result.current.uninstallLogs).toContain("❌ Operation failed: Error: nope");
        expect(result.current.isUninstallRunning).toBe(false);
        expect(options.onUninstalled).not.toHaveBeenCalled();
    });

    it.each(["failed", "cancelled"])("refreshes without removing the selection on %s", async (status) => {
        vi.mocked(RemoveBrewPackage).mockResolvedValue("");
        const { result, options } = setup();
        await act(async () => result.current.confirmUninstall());
        await act(() => emit("packageUninstallComplete", JSON.stringify({ status, message: "localized message" })));
        expect(result.current.uninstallStatus).toBe(status);
        expect(options.onUninstalled).not.toHaveBeenCalled();
        expect(options.refreshPackages).toHaveBeenCalledOnce();
    });
    it("prompts for disk access separately and confirms a cask retry before running it", async () => {
        vi.mocked(RemoveBrewPackage).mockResolvedValue("");
        vi.mocked(GetUninstallCaskWithZap).mockResolvedValue(true);
        const { result } = setup(firefox);
        await act(() => result.current.handleUninstallPackage(firefox));
        await act(async () => result.current.confirmUninstall());
        await act(() =>
            emit("packageFullDiskAccessRequired", JSON.stringify({ package: "other", paths: ["/not-this-package"] })),
        );
        await act(() =>
            emit(
                "packageFullDiskAccessRequired",
                JSON.stringify({ package: "firefox", paths: ["/Users/example/Library/Application Support/Firefox"] }),
            ),
        );
        await act(() => emit("packageUninstallComplete", JSON.stringify({ status: "failed", message: "error" })));
        expect(result.current.fullDiskAccessRequired).toBe(true);
        expect(result.current.diskAccessPaths).toEqual(["/Users/example/Library/Application Support/Firefox"]);
        expect(result.current.appManagementBlockedApp).toBeNull();
        act(() => result.current.dismissFullDiskAccess());
        expect(result.current.diskAccessPaths).toEqual([]);
        await act(async () => {
            await result.current.retryUninstall();
        });
        expect(result.current.showConfirm).toBe(true);
        expect(result.current.uninstallIsCask).toBe(true);
        expect(RemoveBrewPackage).toHaveBeenCalledTimes(1);
    });
});
