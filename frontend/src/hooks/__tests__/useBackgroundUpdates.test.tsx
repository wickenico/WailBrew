import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
    GetBrewUpdatablePackagesWithUpdate,
    GetKeepInMenuBar,
    GetNotificationSettings,
    NotifyNewUpdates,
} from "../../../bindings/WailBrew/app";
import { resolveAllBindings } from "../../test/bindings";
import { outdated } from "../../test/rows";
import { useBackgroundUpdates } from "../useBackgroundUpdates";

vi.mock("../../../bindings/WailBrew/app");

const INTERVAL_MS = 15 * 60 * 1000;

beforeEach(() => {
    vi.useFakeTimers();
    resolveAllBindings();
    vi.mocked(GetBrewUpdatablePackagesWithUpdate).mockResolvedValue([]);
    vi.mocked(GetNotificationSettings).mockResolvedValue({
        enabled: false,
        updates: true,
        finished: true,
        failed: true,
    });
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

async function runInterval(visibility: DocumentVisibilityState) {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibility);
    const { result } = renderHook(() =>
        useBackgroundUpdates({
            shownOutdated: [],
            setUpdatablePackages: vi.fn(),
            setUpdatableError: vi.fn(),
            onViewOutdated: vi.fn(),
            onCheckFinished: vi.fn(),
        }),
    );
    result.current.start();
    await act(() => vi.advanceTimersByTimeAsync(INTERVAL_MS));
}

it("checks while the window is visible", async () => {
    await runInterval("visible");
    expect(GetBrewUpdatablePackagesWithUpdate).toHaveBeenCalledTimes(1);
});

it("skips the check while the window is hidden", async () => {
    vi.mocked(GetKeepInMenuBar).mockResolvedValue(false);
    await runInterval("hidden");
    expect(GetBrewUpdatablePackagesWithUpdate).not.toHaveBeenCalled();
});

it("keeps checking while hidden when WailBrew runs in the menu bar", async () => {
    vi.mocked(GetKeepInMenuBar).mockResolvedValue(true);
    await runInterval("hidden");
    expect(GetBrewUpdatablePackagesWithUpdate).toHaveBeenCalledTimes(1);
});

it("keeps checking while hidden when the user wants update notifications", async () => {
    vi.mocked(GetKeepInMenuBar).mockResolvedValue(false);
    vi.mocked(GetNotificationSettings).mockResolvedValue({
        enabled: true,
        updates: true,
        finished: false,
        failed: false,
    });
    await runInterval("hidden");
    expect(GetBrewUpdatablePackagesWithUpdate).toHaveBeenCalledTimes(1);
});

it("notifies about new updates by name, but not about known ones", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const { result } = renderHook(() =>
        useBackgroundUpdates({
            shownOutdated: null,
            setUpdatablePackages: vi.fn(),
            setUpdatableError: vi.fn(),
            onViewOutdated: vi.fn(),
            onCheckFinished: vi.fn(),
        }),
    );
    const list = (...names: string[]) =>
        vi
            .mocked(GetBrewUpdatablePackagesWithUpdate)
            .mockResolvedValue(names.flatMap((name) => outdated(name, "1", "2")));

    list("git");
    await act(() => result.current.checkInitialUpdates());
    expect(NotifyNewUpdates).not.toHaveBeenCalled();

    result.current.start();
    list("git", "wget", "curl", "jq", "fd", "bat");
    await act(() => vi.advanceTimersByTimeAsync(INTERVAL_MS));
    expect(NotifyNewUpdates).toHaveBeenCalledTimes(1);
    expect(NotifyNewUpdates).toHaveBeenCalledWith("5 new outdated packages found", "wget, curl, jq, +2 more");

    await act(() => vi.advanceTimersByTimeAsync(INTERVAL_MS));
    expect(NotifyNewUpdates).toHaveBeenCalledTimes(1);
});
