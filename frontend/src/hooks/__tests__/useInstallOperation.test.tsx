import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InstallBrewPackage } from "../../../bindings/WailBrew/app";
import { emit, listenerCount, resetEventBus } from "../../test/eventBus";
import type { PackageEntry } from "../../types";
import { useInstallOperation } from "../useInstallOperation";

vi.mock("../../../bindings/WailBrew/app");
vi.mock("../../utils/events", async () => await import("../../test/eventBus"));

const wget: PackageEntry = { name: "wget", installedVersion: "", isInstalled: false };

function setup(overrides: Partial<Parameters<typeof useInstallOperation>[0]> = {}) {
    const options = {
        selectedPackage: wget as PackageEntry | null,
        selectPackage: vi.fn(),
        refreshPackages: vi.fn().mockResolvedValue(undefined),
        rescanAdoptable: vi.fn(),
        requestTrust: vi.fn(),
        revealIfRunning: vi.fn().mockReturnValue(false),
        ...overrides,
    };
    const hook = renderHook(() => useInstallOperation(options));
    return { options, ...hook };
}

describe("useInstallOperation", () => {
    beforeEach(() => {
        resetEventBus();
        vi.mocked(InstallBrewPackage).mockReset();
    });

    it("selects the package and asks for confirmation first", () => {
        const { result, options } = setup();
        act(() => result.current.handleInstallPackage(wget));
        expect(options.selectPackage).toHaveBeenCalledWith(wget);
        expect(result.current.showInstallConfirm).toBe(true);
        expect(InstallBrewPackage).not.toHaveBeenCalled();
    });

    it("streams output into the log, refreshes the lists and finishes", async () => {
        vi.mocked(InstallBrewPackage).mockResolvedValue(undefined as never);
        const { result, options } = setup();

        await act(async () => {
            await result.current.handleInstallConfirmed();
        });
        expect(InstallBrewPackage).toHaveBeenCalledWith("wget", false);
        expect(result.current.isInstallRunning).toBe(true);
        expect(result.current.installLogs).toContain("wget");

        await act(() => emit("packageInstallProgress", "==> Downloading wget"));
        await act(() => emit("packageInstallProgress", "==> Pouring wget"));
        // Lines after the first are batched (useOperationListeners)
        await waitFor(() => expect(result.current.installLogs).toContain("==> Downloading wget\n==> Pouring wget"));

        await act(() =>
            emit("packageInstallComplete", JSON.stringify({ message: "✅ Installed", status: "completed" })),
        );
        expect(options.refreshPackages).toHaveBeenCalledTimes(1);
        expect(result.current.isInstallRunning).toBe(false);
        expect(result.current.installOp.resultRef.current).toBe("✅ Installed");
        // Nothing is left subscribed after the run
        expect(listenerCount("packageInstallProgress")).toBe(0);
        expect(listenerCount("packageInstallComplete")).toBe(0);
    });

    it("shows a backend failure in the log and stops listening", async () => {
        vi.mocked(InstallBrewPackage).mockRejectedValue(new Error("boom"));
        const { result } = setup();

        await act(async () => {
            await result.current.handleInstallConfirmed();
        });
        expect(result.current.installLogs).toContain("❌ Operation failed: Error: boom");
        expect(result.current.isInstallRunning).toBe(false);
        expect(listenerCount("packageInstallComplete")).toBe(0);
    });

    it("offers to trust the tap and retries the install after trusting", async () => {
        vi.mocked(InstallBrewPackage).mockResolvedValue(undefined as never);
        const { result, options } = setup();

        await act(async () => {
            await result.current.handleInstallConfirmed();
        });
        await act(() => emit("packageInstallTrustRequired", JSON.stringify({ tap: "acme/tools" })));
        expect(options.requestTrust).toHaveBeenCalledTimes(1);
        const [tap, retry] = vi.mocked(options.requestTrust).mock.calls[0];
        expect(tap).toBe("acme/tools");

        // The blocked install completes, then the user trusts the tap and the retry runs
        await act(() => emit("packageInstallComplete", JSON.stringify({ message: "❌ blocked", status: "failed" })));
        await act(async () => {
            await retry();
        });
        expect(InstallBrewPackage).toHaveBeenCalledTimes(2);
        expect(result.current.isInstallRunning).toBe(true);
        expect(listenerCount("packageInstallComplete")).toBe(1);
    });

    it("does not start a second install while one is running", async () => {
        const revealIfRunning = vi.fn().mockReturnValue(true);
        const { result } = setup({ revealIfRunning });
        await act(async () => {
            await result.current.handleInstallConfirmed();
        });
        expect(InstallBrewPackage).not.toHaveBeenCalled();
    });

    it("closing the log only hides it while brew is still running", async () => {
        vi.mocked(InstallBrewPackage).mockResolvedValue(undefined as never);
        const { result } = setup();
        await act(async () => {
            await result.current.handleInstallConfirmed();
        });

        act(() => result.current.closeInstallLogs());
        expect(result.current.installOp.isHidden).toBe(true);
        expect(result.current.installLogs).not.toBeNull();

        await act(() => emit("packageInstallComplete", JSON.stringify({ message: "✅ done", status: "completed" })));
        act(() => result.current.closeInstallLogs());
        expect(result.current.installLogs).toBeNull();
    });
});
