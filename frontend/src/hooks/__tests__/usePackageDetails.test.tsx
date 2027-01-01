import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GetBrewPackageInfoAsJson } from "../../../bindings/WailBrew/app";
import type { PackageEntry } from "../../types";
import { usePackageDetails } from "../usePackageDetails";

vi.mock("../../../bindings/WailBrew/app");

const wget: PackageEntry = { name: "wget", installedVersion: "1", isInstalled: true };
const git: PackageEntry = { name: "git", installedVersion: "2", isInstalled: true };

/** Lookups stay pending until the test answers them. */
const pending = new Map<string, (info: Record<string, unknown>) => void>();

function setup() {
    return renderHook(() => {
        const [selected, setSelected] = useState<PackageEntry | null>(null);
        const [deprecated, setDeprecated] = useState<PackageEntry | null>(null);
        const details = usePackageDetails({
            setSelectedPackage: setSelected,
            clearSelectedRepository: () => {},
            selectedDeprecatedPackage: deprecated,
            setSelectedDeprecatedPackage: setDeprecated,
            findKnownPackage: () => undefined,
        });
        return { ...details, selected, setSelected, deprecated };
    });
}

const answer = (name: string, info: Record<string, unknown>) => act(async () => pending.get(name)?.(info));

describe("usePackageDetails", () => {
    beforeEach(() => {
        pending.clear();
        vi.mocked(GetBrewPackageInfoAsJson).mockReset();
        vi.mocked(GetBrewPackageInfoAsJson).mockImplementation(
            (name) => new Promise((resolve) => pending.set(name, resolve)) as never,
        );
        vi.spyOn(console, "error").mockImplementation(() => {});
    });

    it("keeps the last selection when an earlier lookup answers late", async () => {
        const { result } = setup();
        act(() => void result.current.handleSelect(wget));
        act(() => void result.current.handleSelect(git));

        await answer("wget", { desc: "Downloader" });
        expect(result.current.selected).toEqual(git);
        expect(result.current.loadingDetailsFor).toBe("git");

        await answer("git", { desc: "Version control" });
        expect(result.current.selected).toMatchObject({ name: "git", desc: "Version control" });
        expect(result.current.loadingDetailsFor).toBeNull();

        // The late answer was still worth keeping
        act(() => void result.current.handleSelect(wget));
        expect(result.current.selected).toMatchObject({ name: "wget", desc: "Downloader" });
        expect(GetBrewPackageInfoAsJson).toHaveBeenCalledTimes(2);
    });

    it("does not reopen a selection that was cleared", async () => {
        const { result } = setup();
        act(() => void result.current.handleSelect(wget));
        act(() => result.current.setSelected(null));
        await answer("wget", { desc: "Downloader" });
        expect(result.current.selected).toBeNull();
    });

    it("retries a failed lookup when the package is selected again", async () => {
        const { result } = setup();
        act(() => void result.current.handleSelect(wget));
        await answer("wget", { error: "timed out" });
        expect(result.current.selected?.desc).not.toBe("Downloader");

        act(() => void result.current.handleSelect(wget));
        await answer("wget", { desc: "Downloader" });
        expect(result.current.selected?.desc).toBe("Downloader");
    });

    it("keeps the last selected deprecated formula", async () => {
        const { result } = setup();
        act(() => void result.current.handleSelectDeprecatedFormula("wget"));
        act(() => void result.current.handleSelectDeprecatedFormula("git"));
        await answer("wget", { desc: "Downloader" });
        expect(result.current.deprecated?.name).toBe("git");
    });
});
