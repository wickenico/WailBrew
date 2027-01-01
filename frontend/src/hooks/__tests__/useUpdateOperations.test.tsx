import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    GetAutoCleanupAfterUpgrade,
    RunBrewCleanup,
    UpdateAllBrewPackages,
    UpdateBrewPackage,
    UpdateSelectedBrewPackages,
} from "../../../bindings/WailBrew/app";
import { emit, resetEventBus } from "../../test/eventBus";
import type { PackageEntry } from "../../types";
import { useUpdateOperations } from "../useUpdateOperations";

vi.mock("../../../bindings/WailBrew/app");
vi.mock("../../utils/events", async () => await import("../../test/eventBus"));

const node: PackageEntry = { name: "node", installedVersion: "1", isInstalled: true };

function setup(overrides: Partial<Parameters<typeof useUpdateOperations>[0]> = {}) {
    const options = {
        selectedPackage: node as PackageEntry | null,
        selectPackage: vi.fn(),
        updatablePackages: [node, { ...node, name: "firefox", isCask: true }],
        updateAllFilter: "all" as const,
        selectedTargets: ["node", "firefox"],
        selectedFormulaTargets: ["node"],
        selectedCaskTargets: ["firefox"],
        clearSelectedPackages: vi.fn(),
        refreshPackages: vi.fn().mockResolvedValue(undefined),
        recordUpdates: vi.fn(),
        rescanVulnerabilities: vi.fn(),
        revealIfRunning: vi.fn().mockReturnValue(false),
        ...overrides,
    };
    return { options, ...renderHook(() => useUpdateOperations(options)) };
}

describe("useUpdateOperations", () => {
    beforeEach(() => {
        resetEventBus();
        vi.resetAllMocks();
        vi.mocked(GetAutoCleanupAfterUpgrade).mockResolvedValue(false);
    });

    it("update one: streams output, records the success and reloads the outdated list", async () => {
        vi.mocked(UpdateBrewPackage).mockResolvedValue(undefined as never);
        const { result, options } = setup();

        act(() => result.current.handleUpdate(node));
        expect(result.current.showUpdateConfirm).toBe(true);
        await act(async () => result.current.handleUpdateConfirmed());
        expect(UpdateBrewPackage).toHaveBeenCalledWith("node", false);
        expect(result.current.isUpdateRunning).toBe(true);

        await act(() => emit("packageUpdateProgress", "==> Upgrading node"));
        expect(result.current.updateLogs).toContain("==> Upgrading node");
        await act(() => emit("packageUpdateComplete", JSON.stringify({ message: "✅ Updated", status: "completed" })));

        expect(options.recordUpdates).toHaveBeenCalledWith(1);
        expect(options.refreshPackages).toHaveBeenCalledTimes(1);
        expect(result.current.isUpdateRunning).toBe(false);
    });

    it("does not count a failed update for the sponsor prompt", async () => {
        vi.mocked(UpdateBrewPackage).mockResolvedValue(undefined as never);
        const { result, options } = setup();
        await act(async () => result.current.startPackageUpdate(node));
        await act(() => emit("packageUpdateComplete", JSON.stringify({ message: "❌ failed", status: "failed" })));
        expect(options.recordUpdates).not.toHaveBeenCalled();
    });

    it("runs brew cleanup afterwards when the setting is on", async () => {
        vi.mocked(UpdateBrewPackage).mockResolvedValue(undefined as never);
        vi.mocked(GetAutoCleanupAfterUpgrade).mockResolvedValue(true);
        vi.mocked(RunBrewCleanup).mockImplementation((async () => {
            await emit("cleanupProgress", "Removing: old node");
            return JSON.stringify({ message: "✅ Cleaned up", status: "completed" });
        }) as never);
        const { result } = setup();
        await act(async () => result.current.startPackageUpdate(node));
        await act(() => emit("packageUpdateComplete", JSON.stringify({ message: "✅ Updated", status: "completed" })));
        expect(result.current.updateLogs).toContain("Removing: old node\n✅ Cleaned up");
    });

    it("update all: tracks the package being upgraded and counts outdated packages of the filter", async () => {
        vi.mocked(UpdateAllBrewPackages).mockResolvedValue(undefined as never);
        const { result, options } = setup({ updateAllFilter: "casks" });
        act(() => result.current.handleUpdateAll());
        expect(result.current.showUpdateAllConfirm).toBe(true);
        await act(async () => result.current.handleUpdateAllConfirmed());
        expect(UpdateAllBrewPackages).toHaveBeenCalledWith("cask");

        await act(() => emit("packageUpdateProgress", "==> Upgrading firefox 1 -> 2"));
        expect(result.current.getUpdateLogTitle()).toContain("firefox");

        await act(() => emit("packageUpdateComplete", JSON.stringify({ message: "✅ Done", status: "completed" })));
        expect(options.recordUpdates).toHaveBeenCalledWith(1);
        expect(options.refreshPackages).toHaveBeenCalled();
    });

    it("update selected: sends formulae and casks separately and clears the selection", async () => {
        vi.mocked(UpdateSelectedBrewPackages).mockResolvedValue(undefined as never);
        const { result, options } = setup();
        await act(async () => result.current.handleUpdateSelectedConfirmed());
        expect(UpdateSelectedBrewPackages).toHaveBeenCalledWith(["node"], ["firefox"]);
        await act(() => emit("packageUpdateComplete", JSON.stringify({ message: "✅ Done", status: "completed" })));
        expect(options.clearSelectedPackages).toHaveBeenCalled();
        expect(options.recordUpdates).toHaveBeenCalledWith(2);
    });

    describe("affected packages from the vulnerability scan", () => {
        const complete = (status: string) =>
            act(() => emit("packageUpdateComplete", JSON.stringify({ message: "done", status })));
        const updateAffected = async (setupResult: ReturnType<typeof setup>) => {
            act(() => setupResult.result.current.handleUpdateAffected([node]));
            await act(async () => setupResult.result.current.handleUpdateAffectedConfirmed());
        };

        it("asks first, updates exactly those packages and scans again", async () => {
            vi.mocked(UpdateSelectedBrewPackages).mockResolvedValue(undefined as never);
            const hook = setup();
            act(() => hook.result.current.handleUpdateAffected([node]));
            expect(hook.result.current.dialogOpen).toBe(true);
            expect(UpdateSelectedBrewPackages).not.toHaveBeenCalled();

            await act(async () => hook.result.current.handleUpdateAffectedConfirmed());
            expect(UpdateSelectedBrewPackages).toHaveBeenCalledWith(["node"], []);
            expect(hook.options.rescanVulnerabilities).not.toHaveBeenCalled();

            await complete("completed");
            expect(hook.options.recordUpdates).toHaveBeenCalledWith(1);
            expect(hook.options.rescanVulnerabilities).toHaveBeenCalledTimes(1);
            // The selection in the updatable view is unrelated.
            expect(hook.options.clearSelectedPackages).not.toHaveBeenCalled();
        });

        it("waits for queued updates before it scans again", async () => {
            vi.mocked(UpdateSelectedBrewPackages).mockResolvedValue(undefined as never);
            vi.mocked(UpdateBrewPackage).mockResolvedValue(undefined as never);
            const hook = setup();
            await updateAffected(hook);
            act(() => hook.result.current.handleUpdate({ ...node, name: "firefox", isCask: true }));

            await complete("completed");
            expect(UpdateBrewPackage).toHaveBeenCalledWith("firefox", true);
            expect(hook.options.rescanVulnerabilities).not.toHaveBeenCalled();
            await complete("completed");
            expect(hook.options.rescanVulnerabilities).toHaveBeenCalledTimes(1);
        });

        it("scans again after a partial failure, as some packages may be updated", async () => {
            vi.mocked(UpdateSelectedBrewPackages).mockResolvedValue(undefined as never);
            const hook = setup();
            await updateAffected(hook);
            await complete("failed");
            expect(hook.options.rescanVulnerabilities).toHaveBeenCalledTimes(1);
        });

        it("does not scan after a cancelled update or one that could not start", async () => {
            vi.mocked(UpdateSelectedBrewPackages).mockResolvedValueOnce(undefined as never);
            const hook = setup();
            await updateAffected(hook);
            await complete("cancelled");

            vi.mocked(UpdateSelectedBrewPackages).mockRejectedValueOnce(new Error("offline"));
            await updateAffected(hook);
            expect(hook.result.current.isUpdateRunning).toBe(false);
            expect(hook.options.rescanVulnerabilities).not.toHaveBeenCalled();
        });

        it("does not scan after any other update", async () => {
            vi.mocked(UpdateSelectedBrewPackages).mockResolvedValue(undefined as never);
            const hook = setup();
            await act(async () => hook.result.current.handleUpdateSelectedConfirmed());
            await complete("completed");
            expect(hook.options.rescanVulnerabilities).not.toHaveBeenCalled();
        });
    });

    it("shows a backend failure in the log", async () => {
        vi.mocked(UpdateBrewPackage).mockRejectedValue(new Error("offline"));
        const { result } = setup();
        await act(async () => result.current.startPackageUpdate(node));
        expect(result.current.updateLogs).toContain("❌ Operation failed: Error: offline");
        expect(result.current.isUpdateRunning).toBe(false);
    });

    it("closing the log of a finished update-all does not reload the lists again", async () => {
        vi.mocked(UpdateAllBrewPackages).mockResolvedValue(undefined as never);
        const { result, options } = setup();
        await act(async () => result.current.handleUpdateAllConfirmed());
        await act(() => emit("packageUpdateComplete", JSON.stringify({ message: "✅ Done", status: "completed" })));
        vi.mocked(options.refreshPackages).mockClear();
        await act(async () => result.current.closeUpdateLogs());
        expect(options.refreshPackages).not.toHaveBeenCalled();
        expect(result.current.updateLogs).toBeNull();
    });

    describe("upgrade queue (#664)", () => {
        const firefox: PackageEntry = { ...node, name: "firefox", isCask: true };
        const wget: PackageEntry = { ...node, name: "wget" };

        function mockSingleUpdate() {
            vi.mocked(UpdateBrewPackage).mockResolvedValue(undefined as never);
        }

        it("queues packages clicked during an update and runs them in order", async () => {
            mockSingleUpdate();
            const { result } = setup({ updatablePackages: [node, firefox, wget] });
            await act(async () => result.current.startPackageUpdate(node));

            act(() => result.current.handleUpdate(firefox));
            act(() => result.current.handleUpdate(wget));
            expect(result.current.showUpdateConfirm).toBe(false);
            expect(result.current.upgradeQueue.map((pkg) => pkg.name)).toEqual(["firefox", "wget"]);

            await act(() => emit("packageUpdateComplete", JSON.stringify({ message: "✅ node", status: "completed" })));
            expect(UpdateBrewPackage).toHaveBeenLastCalledWith("firefox", true);
            expect(result.current.upgradeQueue.map((pkg) => pkg.name)).toEqual(["wget"]);

            await act(() =>
                emit("packageUpdateComplete", JSON.stringify({ message: "✅ firefox", status: "completed" })),
            );
            expect(UpdateBrewPackage).toHaveBeenLastCalledWith("wget", false);
            expect(result.current.upgradeQueue).toEqual([]);
        });

        it("clicking a queued package removes it, clicking the running one does not queue it", async () => {
            mockSingleUpdate();
            const { result, options } = setup({ updatablePackages: [node, firefox] });
            await act(async () => result.current.startPackageUpdate(node));

            act(() => result.current.handleUpdate(node));
            expect(result.current.upgradeQueue).toEqual([]);
            expect(options.revealIfRunning).toHaveBeenCalled();

            act(() => result.current.handleUpdate(firefox));
            act(() => result.current.handleUpdate(firefox));
            expect(result.current.upgradeQueue).toEqual([]);
        });

        it("skips queued packages that are no longer outdated", async () => {
            mockSingleUpdate();
            const { result } = setup({ updatablePackages: [node, wget] });
            await act(async () => result.current.startPackageUpdate(node));
            act(() => result.current.handleUpdate(firefox));
            act(() => result.current.handleUpdate(wget));

            await act(() => emit("packageUpdateComplete", JSON.stringify({ message: "✅ node", status: "completed" })));
            expect(UpdateBrewPackage).toHaveBeenLastCalledWith("wget", false);
            expect(UpdateBrewPackage).not.toHaveBeenCalledWith("firefox", true);
        });

        it("update selected during an update queues the selection", async () => {
            mockSingleUpdate();
            const { result, options } = setup({
                updatablePackages: [node, firefox, wget],
                selectedTargets: ["firefox", "wget"],
            });
            await act(async () => result.current.startPackageUpdate(node));

            act(() => result.current.handleUpdateSelected());
            expect(result.current.showUpdateSelectedConfirm).toBe(false);
            expect(result.current.upgradeQueue.map((pkg) => pkg.name)).toEqual(["firefox", "wget"]);
            expect(options.clearSelectedPackages).toHaveBeenCalled();
        });
    });
});
