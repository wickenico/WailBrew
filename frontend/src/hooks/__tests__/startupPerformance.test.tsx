import { act, renderHook, waitFor } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import {
    GetBrewPackageSizes,
    GetBrewUpdatablePackagesWithUpdate,
    GetStartupLocalData,
    TakePendingDeepLink,
} from "../../../bindings/WailBrew/app";
import { type OutdatedPackage, StartupData } from "../../../bindings/WailBrew/backend/brew/models";
import { showAppToast } from "../../components/AppToast";
import { resetEventBus } from "../../test/eventBus";
import { installed, outdated } from "../../test/rows";
import type { PackageEntry } from "../../types";
import { useBackgroundUpdates } from "../useBackgroundUpdates";
import { useDeepLinks } from "../useDeepLinks";
import { useStartupData } from "../useStartupData";

vi.mock("../../../bindings/WailBrew/app");
vi.mock("../../utils/events", async () => await import("../../test/eventBus"));
vi.mock("../../components/AppToast", () => ({ showAppToast: vi.fn() }));

beforeEach(() => {
    vi.resetAllMocks();
    resetEventBus();
});

it("makes local packages usable while the first update check is still blocked, including Strict Mode", async () => {
    vi.mocked(GetStartupLocalData).mockResolvedValue(
        new StartupData({ packages: installed("jq", "1.7"), leaves: ["jq"] }),
    );
    vi.mocked(GetBrewPackageSizes).mockResolvedValue({});
    let finishUpdate!: (rows: OutdatedPackage[]) => void;
    vi.mocked(GetBrewUpdatablePackagesWithUpdate).mockReturnValue(
        new Promise<OutdatedPackage[]>((resolve) => {
            finishUpdate = resolve;
        }) as ReturnType<typeof GetBrewUpdatablePackagesWithUpdate>,
    );
    const noop = () => {};
    const onCheckFinished = vi.fn();
    const { result } = renderHook(
        () => {
            const [packages, setPackages] = useState<PackageEntry[]>([]);
            const [updatable, setUpdatable] = useState<PackageEntry[]>([]);
            const [loading, setLoading] = useState(true);
            const [error, setError] = useState("");
            const background = useBackgroundUpdates({
                shownOutdated: loading || error ? null : updatable,
                setUpdatablePackages: setUpdatable,
                setUpdatableError: setError,
                onViewOutdated: noop,
                onCheckFinished,
            });
            const pending = useStartupData({
                setPackages,
                setCasks: noop,
                setUpdatablePackages: setUpdatable,
                setAllPackages: noop,
                setLeavesPackages: noop,
                setRepositories: noop,
                setUpdatableError: setError,
                setLeavesError: noop,
                setError,
                setLoading,
                setLoadingStartTime: noop,
                clearBrewLocationSuggestion: noop,
                checkBrewLocation: noop,
                rememberInstalledState: noop,
                checkInitialUpdates: background.checkInitialUpdates,
                startBackgroundChecks: background.start,
                stopBackgroundChecks: background.stop,
            });
            return { packages, updatable, loading, error, pending, background };
        },
        { wrapper: StrictMode },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.packages[0].name).toBe("jq");
    expect(result.current.pending).toBe(true);
    expect(result.current.background.isRunning).toBe(true);
    expect(GetStartupLocalData).toHaveBeenCalledOnce();
    expect(GetBrewUpdatablePackagesWithUpdate).toHaveBeenCalledOnce();
    expect(result.current.background.waitForCheck()).not.toBeNull();
    await act(async () => finishUpdate(outdated("jq", "1.7", "1.8")));
    expect(result.current.pending).toBe(false);
    expect(result.current.updatable[0].latestVersion).toBe("1.8");
    expect(onCheckFinished).toHaveBeenCalledOnce();
    expect(showAppToast).not.toHaveBeenCalled();
});

it("keeps a startup update deep link until the initial check completes", async () => {
    vi.mocked(TakePendingDeepLink).mockResolvedValue({ action: "update" });
    const showUpdatable = vi.fn();
    const updateAll = vi.fn();
    const { rerender } = renderHook(
        ({ pending }: { pending: boolean }) =>
            useDeepLinks({
                loading: false,
                startupUpdatePending: pending,
                updateCheckStatus: pending ? "pending" : "complete",
                packages: [],
                casks: [],
                updatableCount: pending ? 0 : 1,
                showUpdatable,
                updateAll,
                install: vi.fn(),
                showInfo: vi.fn(),
                refreshPackages: vi.fn(),
                importBrewfile: vi.fn(),
                exportBrewfile: vi.fn(),
            }),
        { initialProps: { pending: true } },
    );
    await waitFor(() => expect(showUpdatable).toHaveBeenCalled());
    expect(updateAll).not.toHaveBeenCalled();
    rerender({ pending: false });
    await waitFor(() => expect(updateAll).toHaveBeenCalledOnce());
});
