import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    GetAllBrewPackages,
    GetBrewPackages,
    GetBrewServiceInfo,
    GetBrewTapInfo,
    GetUntrustedTaps,
    RunBrewCleanup,
    RunBrewCleanupDryRun,
    RunBrewDoctor,
    UntapBrewRepository,
    UpdateHomebrew,
} from "../../../bindings/WailBrew/app";
import i18n from "../../i18n";
import { emit, listenerCount, resetEventBus } from "../../test/eventBus";
import { errorMessage } from "../../utils/errors";
import { useCatalogs } from "../useCatalogs";
import { useCleanup } from "../useCleanup";
import { useDoctor } from "../useDoctor";
import { useHomebrewUpdate } from "../useHomebrewUpdate";
import { useServices } from "../useServices";
import { useTaps } from "../useTaps";

vi.mock("../../../bindings/WailBrew/app");
vi.mock("../../utils/events", async () => await import("../../test/eventBus"));

// Every failure must end in a message, never a hang or a stuck "Running…" (#597).
describe("error handling", () => {
    beforeEach(() => {
        resetEventBus();
        vi.resetAllMocks();
    });

    it("includes the selected service and tap names when details fail to load", async () => {
        const previous = i18n.language;
        await i18n.changeLanguage("zh-CN");
        try {
            vi.mocked(GetBrewServiceInfo).mockRejectedValue(new Error("offline"));
            vi.mocked(GetBrewTapInfo).mockRejectedValue({ message: "offline" });
            const services = renderHook(() => useServices({ active: false, setError: vi.fn() }));
            const taps = renderHook(() =>
                useTaps({
                    refreshPackages: vi.fn(),
                    requestTrust: vi.fn(),
                    requestUntrust: vi.fn(),
                    onViewAllPackages: vi.fn(),
                }),
            );
            await act(() => services.result.current.handleShowServiceInfo({ name: "redis", status: "started" }));
            await act(() => taps.result.current.handleShowRepositoryInfo({ name: "user/tools", status: "Active" }));
            expect(services.result.current.serviceInfoLogs).toBe("redis 的服务信息\n错误：offline");
            expect(taps.result.current.repositoryInfoLogs).toBe("user/tools 的信息\n错误：offline");
        } finally {
            await i18n.changeLanguage(previous);
        }
    });

    it("reads the message of rejected binding calls", () => {
        expect(errorMessage(new Error("boom"))).toBe("boom");
        expect(errorMessage({ message: "from Go" })).toBe("from Go");
        expect(errorMessage("plain")).toBe("plain");
    });

    it("shows a cleanup error instead of the running text", async () => {
        vi.mocked(RunBrewCleanupDryRun).mockRejectedValue(new Error("brew not found"));
        const { result } = renderHook(() => useCleanup(vi.fn().mockResolvedValue(undefined)));
        await act(() => result.current.runDryRun());
        expect(result.current.cleanupLog).toBe("❌ brew not found");
    });

    it("streams the cleanup output and reports a cancelled run", async () => {
        let finish: (value: string) => void = () => {};
        vi.mocked(RunBrewCleanup).mockReturnValue(new Promise((resolve) => (finish = resolve)) as never);
        const { result } = renderHook(() => useCleanup(vi.fn().mockResolvedValue(undefined)));

        act(() => void result.current.runCleanup());
        expect(result.current.isCleanupRunning).toBe(true);
        act(() => void result.current.runCleanup());
        expect(RunBrewCleanup).toHaveBeenCalledTimes(1);

        await act(() => emit("cleanupProgress", "Removing: old node"));
        await waitFor(() => expect(result.current.cleanupLog).toBe("Removing: old node"));
        await act(async () => finish(JSON.stringify({ message: "Cancelled.", status: "cancelled" })));
        expect(result.current.cleanupLog).toBe("Removing: old node\nCancelled.");
        expect(result.current.cleanupStatus).toBe("cancelled");
        expect(result.current.isCleanupRunning).toBe(false);
        expect(listenerCount("cleanupProgress")).toBe(0);
    });

    it("shows a doctor error instead of the running text", async () => {
        vi.mocked(RunBrewDoctor).mockRejectedValue(new Error("timed out"));
        const { result } = renderHook(() =>
            useDoctor({ setSelectedDeprecatedPackage: vi.fn(), refreshPackages: vi.fn() } as never),
        );
        await act(() => result.current.runDoctor());
        expect(result.current.doctorLog).toBe("❌ timed out");
    });

    it("runs one Homebrew update at a time and recovers from a failed start", async () => {
        let finish: (value: string) => void = () => {};
        vi.mocked(UpdateHomebrew).mockReturnValue(new Promise((resolve) => (finish = resolve)) as never);
        const { result } = renderHook(() => useHomebrewUpdate(false));

        act(() => void result.current.updateHomebrew());
        await waitFor(() => expect(result.current.isUpdatingHomebrew).toBe(true));
        act(() => void result.current.updateHomebrew());
        expect(UpdateHomebrew).toHaveBeenCalledTimes(1);
        expect(listenerCount("homebrewUpdateProgress")).toBe(1);

        await act(async () => {
            await emit("homebrewUpdateComplete", "done");
            finish("done");
        });
        expect(result.current.isUpdatingHomebrew).toBe(false);

        vi.mocked(UpdateHomebrew).mockRejectedValue(new Error("cannot start brew"));
        await act(() => result.current.updateHomebrew());
        expect(result.current.isUpdatingHomebrew).toBe(false);
        expect(result.current.homebrewLog).toContain("cannot start brew");
        expect(listenerCount("homebrewUpdateProgress")).toBe(0);
    });

    it("does not reload a failed catalog in a loop", async () => {
        vi.mocked(GetAllBrewPackages).mockRejectedValue(new Error("offline"));
        vi.mocked(GetBrewPackages).mockResolvedValue([]);
        vi.mocked(GetUntrustedTaps).mockResolvedValue([]);
        const setError = vi.fn();
        renderHook(() => useCatalogs({ view: "all", startupLoading: false, setError }));

        await waitFor(() => expect(setError).toHaveBeenCalled());
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(GetAllBrewPackages).toHaveBeenCalledTimes(1);
        expect(setError.mock.calls[0][0]).toContain("offline");
    });
});

it("keeps a blocked FreeTube untap open and retries only after explicit force", async () => {
    resetEventBus();
    const refreshPackages = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() =>
        useTaps({ refreshPackages, requestTrust: vi.fn(), requestUntrust: vi.fn(), onViewAllPackages: vi.fn() }),
    );
    const name = "pikachuexe/freetube";
    vi.mocked(UntapBrewRepository).mockReset().mockResolvedValue("");
    act(() => result.current.requestUntap({ name, status: "Active" }));
    await act(() => result.current.handleUntapConfirmed());
    await act(() => emit("repositoryUntapBlocked", JSON.stringify(["pikachuexe-freetube"])));
    await act(() => emit("repositoryUntapComplete", JSON.stringify({ status: "failed", message: "blocked" })));
    expect(result.current.untapStatus).toBe("failed");
    expect(result.current.untapLogPackages).toEqual(["pikachuexe-freetube"]);
    expect(result.current.untapLogs).not.toBeNull();
    expect(refreshPackages).not.toHaveBeenCalled();
    expect(UntapBrewRepository).toHaveBeenCalledExactlyOnceWith(name, false);
    await act(() => result.current.handleForceUntap());
    expect(UntapBrewRepository).toHaveBeenLastCalledWith(name, true);
    await act(() => emit("repositoryUntapComplete", JSON.stringify({ status: "completed", message: "done" })));
    expect(refreshPackages).toHaveBeenCalledOnce();
    expect(result.current.untapLogs).toBeNull();
});
