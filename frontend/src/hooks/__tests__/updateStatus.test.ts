import { act, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import toast from "react-hot-toast";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GetBrewUpdatablePackagesWithUpdate, TakePendingDeepLink } from "../../../bindings/WailBrew/app";
import { showAppToast } from "../../components/AppToast";
import { resetEventBus } from "../../test/eventBus";
import { outdated } from "../../test/rows";
import { updatablePackageEntries } from "../../utils/packages";
import { useBackgroundUpdates } from "../useBackgroundUpdates";
import { useDeepLinks } from "../useDeepLinks";
import { getUpdateCheckStatus } from "../useUpdateWarning";

vi.mock("../../../bindings/WailBrew/app");
vi.mock("../../utils/events", async () => await import("../../test/eventBus"));
vi.mock("../../components/AppToast", () => ({ showAppToast: vi.fn() }));
vi.mock("react-hot-toast", () => ({ default: { success: vi.fn() } }));

beforeEach(() => {
    resetEventBus();
    vi.clearAllMocks();
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

it("refreshes rows and clears errors even when the update count stays unchanged", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(GetBrewUpdatablePackagesWithUpdate)
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce(outdated("other", "1", "2"))
        .mockResolvedValueOnce(outdated("other", "1", "3"))
        .mockRejectedValueOnce(new Error("unavailable"))
        .mockResolvedValueOnce([]);
    const { result } = renderHook(() => {
        const [rows, setRows] = useState(updatablePackageEntries(outdated("old", "1", "2")));
        const [error, setError] = useState("");
        const background = useBackgroundUpdates({
            shownOutdated: error ? null : rows,
            setUpdatablePackages: setRows,
            setUpdatableError: setError,
            onViewOutdated: vi.fn(),
            onCheckFinished: vi.fn(),
        });
        return { rows, error, background };
    });
    const check = () =>
        act(async () => {
            vi.advanceTimersByTime(15 * 60 * 1000);
            result.current.background.runIfOverdue();
        });
    await check();
    expect(result.current.error).toContain("offline");
    expect(result.current.rows[0].name).toBe("old");
    await check();
    expect(result.current.error).toBe("");
    expect(result.current.rows[0].name).toBe("other");
    await check();
    expect(result.current.rows[0].latestVersion).toBe("3");
    await check();
    expect(result.current.error).toContain("unavailable");
    expect(result.current.rows[0].name).toBe("other");
    await check();
    expect(result.current.rows).toEqual([]);
    expect(result.current.error).toBe("");
    // "other" replaced "old": one new package, although the count never changed.
    expect(showAppToast).toHaveBeenCalledTimes(1);
});

it("distinguishes an unfinished refresh from failed, partial and successful checks", () => {
    expect(getUpdateCheckStatus(undefined, false, false)).toBe("pending");
    expect(getUpdateCheckStatus(null, true, false)).toBe("pending");
    expect(getUpdateCheckStatus(null, false, true)).toBe("failed");
    expect(getUpdateCheckStatus({ message: "offline", brokenTaps: [] }, false, false)).toBe("incomplete");
    expect(getUpdateCheckStatus(null, false, false)).toBe("complete");
});

it.each(["pending", "failed", "incomplete", "complete"] as const)(
    "handles an update link with a %s check",
    async (updateCheckStatus) => {
        vi.mocked(TakePendingDeepLink).mockResolvedValue({ action: "update" });
        const showUpdatable = vi.fn();
        const updateAll = vi.fn();
        renderHook(() =>
            useDeepLinks({
                loading: false,
                updateCheckStatus,
                packages: [],
                casks: [],
                updatableCount: 0,
                showUpdatable,
                updateAll,
                install: vi.fn(),
                showInfo: vi.fn(),
                refreshPackages: vi.fn(),
                importBrewfile: vi.fn(),
                exportBrewfile: vi.fn(),
            }),
        );
        await waitFor(() => expect(showUpdatable).toHaveBeenCalledOnce());
        expect(toast.success).toHaveBeenCalledTimes(updateCheckStatus === "complete" ? 1 : 0);
        expect(updateAll).not.toHaveBeenCalled();
    },
);

it.each(["check", "import", "export"] as const)("handles a pending %s link after startup", async (action) => {
    vi.mocked(TakePendingDeepLink).mockResolvedValue({ action });
    const refreshPackages = vi.fn();
    const importBrewfile = vi.fn();
    const exportBrewfile = vi.fn();
    const showUpdatable = vi.fn();
    const { rerender } = renderHook(
        ({ loading }: { loading: boolean }) =>
            useDeepLinks({
                loading,
                updateCheckStatus: "complete",
                packages: [],
                casks: [],
                updatableCount: 0,
                showUpdatable,
                updateAll: vi.fn(),
                install: vi.fn(),
                showInfo: vi.fn(),
                refreshPackages,
                importBrewfile,
                exportBrewfile,
            }),
        { initialProps: { loading: true } },
    );
    await waitFor(() => expect(TakePendingDeepLink).toHaveBeenCalled());
    expect(refreshPackages).not.toHaveBeenCalled();
    expect(importBrewfile).not.toHaveBeenCalled();
    expect(exportBrewfile).not.toHaveBeenCalled();
    rerender({ loading: false });
    const callback = { check: refreshPackages, import: importBrewfile, export: exportBrewfile }[action];
    await waitFor(() => expect(callback).toHaveBeenCalledOnce());
});
