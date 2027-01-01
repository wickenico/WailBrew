import { act, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import {
    GetBrewPackageSizes,
    GetBrewUpdatablePackages,
    GetStartupData,
    GetStartupDataWithUpdate,
} from "../../../bindings/WailBrew/app";
import { StartupData } from "../../../bindings/WailBrew/backend/brew/models";
import { resolveAllBindings } from "../../test/bindings";
import { installed, outdated } from "../../test/rows";
import type { PackageEntry } from "../../types";
import { usePackageRefresh } from "../usePackageRefresh";

vi.mock("../../../bindings/WailBrew/app");

const empty = new StartupData();
const node: PackageEntry = { name: "node", installedVersion: "1", size: "50 MB", isInstalled: true };
const jq: PackageEntry = { name: "jq", installedVersion: "1", size: "2 MB", isInstalled: true };

beforeEach(resolveAllBindings);

function setup(check: () => Promise<void> | null = () => null) {
    const loads: boolean[] = [];
    const hook = renderHook(() => {
        const [packages, setPackages] = useState([node, jq]);
        const [casks, setCasks] = useState<PackageEntry[]>([]);
        const [updatable, setUpdatablePackages] = useState([node]);
        const [error, setError] = useState("");
        const [allPackages, setAllPackages] = useState<PackageEntry[]>([{ name: "wget", installedVersion: "" }]);
        const reloadCatalogs = vi.fn();
        const refresh = usePackageRefresh({
            loading: false,
            operationRunning: false,
            waitForBackgroundCheck: check,
            packages,
            casks,
            setLoading: (loading) => loads.push(loading),
            setError,
            setUpdatableError: vi.fn(),
            setLeavesError: vi.fn(),
            clearBrewLocationSuggestion: vi.fn(),
            setPackages,
            setCasks,
            setUpdatablePackages,
            setLeavesPackages: vi.fn(),
            setAllPackages,
            setAllCasksAll: vi.fn(),
            setRepositories: vi.fn(),
            resetCatalogs: vi.fn(),
            resetServices: vi.fn(),
            reloadCatalogs,
            reloadServices: vi.fn(),
            clearXcodeLicenseError: vi.fn(),
            checkBrewLocation: vi.fn(),
            runBackgroundCheckIfOverdue: vi.fn(),
        });
        return { packages, updatable, error, allPackages, refresh };
    });
    return { loads, ...hook };
}

it("keeps the rows on screen during a quiet refresh and measures only what changed", async () => {
    let finish!: (data: StartupData) => void;
    vi.mocked(GetStartupData).mockReturnValue(new Promise((resolve) => (finish = resolve)) as never);
    vi.mocked(GetBrewPackageSizes).mockResolvedValue({ node: "60 MB" });
    const { result, loads } = setup();

    let done!: Promise<void>;
    act(() => {
        done = result.current.refresh.refreshQuietly();
    });
    await waitFor(() => expect(GetStartupData).toHaveBeenCalled());
    expect(result.current.packages).toEqual([node, jq]);

    await act(async () => {
        finish({
            ...empty,
            packages: [...installed("node", "2"), ...installed("jq", "1"), ...installed("wget", "1")],
        });
        await done;
    });
    expect(loads).toEqual([]);
    expect(GetStartupDataWithUpdate).not.toHaveBeenCalled();
    expect(GetBrewPackageSizes).toHaveBeenCalledWith(["node", "wget"]);
    expect(result.current.packages.map((pkg) => [pkg.name, pkg.installedVersion, pkg.size || ""])).toEqual([
        ["node", "2", "60 MB"],
        ["jq", "1", "2 MB"],
        ["wget", "1", ""],
    ]);
    expect(result.current.updatable).toEqual([]);
    expect(result.current.allPackages[0].isInstalled).toBe(true);
});

it("keeps the previous rows when a list fails to load", async () => {
    vi.mocked(GetStartupData).mockResolvedValue({ ...empty, packagesError: "timed out" });
    const { result } = setup();
    await act(() => result.current.refresh.refreshQuietly());
    expect(result.current.packages).toEqual([node, jq]);
    expect(result.current.error).toContain("timed out");
});

it("asks for outdated packages again when a check was running during the operation", async () => {
    let finishCheck!: () => void;
    const check = new Promise<void>((resolve) => (finishCheck = resolve));
    vi.mocked(GetStartupData).mockResolvedValue(empty);
    vi.mocked(GetBrewUpdatablePackages).mockResolvedValue(outdated("jq", "1", "2"));
    const { result } = setup(() => check);
    await act(() => result.current.refresh.refreshQuietly());
    expect(result.current.updatable).toEqual([]);
    await act(async () => finishCheck());
    await waitFor(() => expect(result.current.updatable.map((pkg) => pkg.name)).toEqual(["jq"]));
});
