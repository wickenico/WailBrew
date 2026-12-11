import { act, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    CheckBrewLocation,
    GetBrewCaskSizes,
    GetBrewPackageSizes,
    TakeMissingBrewPathNotice,
} from "../../../bindings/WailBrew/app";
import type { PackageEntry } from "../../types";
import { useBrewLocation } from "../useBrewLocation";
import { useUpdatableSizes } from "../useUpdatableSizes";

vi.mock("../../../bindings/WailBrew/app");

const outdated = (name: string, isCask = false, size = "Unknown"): PackageEntry => ({
    name,
    installedVersion: "1",
    latestVersion: "2",
    size,
    isInstalled: true,
    isCask,
});

function renderSizes(initial: PackageEntry[], packages: PackageEntry[] = [], casks: PackageEntry[] = []) {
    return renderHook(() => {
        const [updatable, setUpdatable] = useState(initial);
        useUpdatableSizes(updatable, packages, casks, setUpdatable);
        return updatable;
    });
}

describe("useUpdatableSizes", () => {
    beforeEach(() => vi.resetAllMocks());

    it("takes known sizes from the installed lists and measures the rest once", async () => {
        vi.mocked(GetBrewPackageSizes).mockResolvedValue({ curl: "5M" });
        vi.mocked(GetBrewCaskSizes).mockResolvedValue({ firefox: "300M" });
        const { result } = renderSizes(
            [outdated("wget"), outdated("curl"), outdated("firefox", true), outdated("git", false, "40M")],
            [{ name: "wget", installedVersion: "1", size: "2M" }],
        );

        await waitFor(() => expect(result.current.map((pkg) => pkg.size)).toEqual(["2M", "5M", "300M", "40M"]));
        expect(GetBrewPackageSizes).toHaveBeenCalledTimes(1);
        expect(GetBrewPackageSizes).toHaveBeenCalledWith(["curl"]);
        expect(GetBrewCaskSizes).toHaveBeenCalledWith(["firefox"]);
    });

    it("does not ask again for a size that cannot be measured", async () => {
        vi.mocked(GetBrewPackageSizes).mockResolvedValue({ gone: "Unknown" });
        const { result, rerender } = renderSizes([outdated("gone")]);
        await waitFor(() => expect(GetBrewPackageSizes).toHaveBeenCalledTimes(1));
        rerender();
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(GetBrewPackageSizes).toHaveBeenCalledTimes(1);
        expect(result.current[0].size).toBe("Unknown");
    });
});

describe("useBrewLocation", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(TakeMissingBrewPathNotice).mockResolvedValue("");
    });

    it("reports a missing Homebrew when nothing was found", async () => {
        vi.mocked(CheckBrewLocation).mockResolvedValue({
            currentPath: "/opt/homebrew/bin/brew",
            suggestedPath: "",
            hasSuggestion: false,
            notInstalled: true,
        });
        const { result } = renderHook(() =>
            useBrewLocation({ setError: vi.fn(), refreshPackages: vi.fn().mockResolvedValue(undefined) }),
        );
        await act(() => result.current.checkBrewLocation());
        expect(result.current.brewNotInstalled).toBe(true);
        expect(result.current.brewLocationSuggestion).toBeNull();
    });
});
