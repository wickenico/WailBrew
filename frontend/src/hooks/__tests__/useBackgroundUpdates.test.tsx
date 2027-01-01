import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GetBrewUpdatablePackagesWithUpdate, GetKeepInMenuBar } from "../../../bindings/WailBrew/app";
import { resolveAllBindings } from "../../test/bindings";
import { useBackgroundUpdates } from "../useBackgroundUpdates";

vi.mock("../../../bindings/WailBrew/app");

const INTERVAL_MS = 15 * 60 * 1000;

beforeEach(() => {
    vi.useFakeTimers();
    resolveAllBindings();
    vi.mocked(GetBrewUpdatablePackagesWithUpdate).mockResolvedValue([]);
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
