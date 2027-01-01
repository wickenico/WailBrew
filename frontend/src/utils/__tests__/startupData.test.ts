import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import { installed, outdated } from "../../test/rows";
import { parseStartupData } from "../startupData";

// Echo the key so assertions don't depend on translations
const t = ((key: string) => key) as unknown as TFunction;

const base = {
    packages: installed("wget", "1.24"),
    casks: installed("iterm2", "3.5"),
    updatable: outdated("wget", "1.24", "1.25"),
    leaves: ["wget", "ghost"],
    taps: [{ name: "homebrew/core", trusted: true }],
};

describe("parseStartupData", () => {
    it("turns the lists into entries and gives leaves their installed version", () => {
        const parsed = parseStartupData(base, t);

        expect(parsed.packages.map((p) => p.name)).toEqual(["wget"]);
        expect(parsed.casks.map((p) => p.name)).toEqual(["iterm2"]);
        expect(parsed.updatable.map((p) => p.name)).toEqual(["wget"]);
        expect(parsed.leaves).toEqual([
            { name: "wget", installedVersion: "1.24", size: "", isInstalled: true },
            { name: "ghost", installedVersion: "common.notAvailable", size: undefined, isInstalled: true },
        ]);
        expect(parsed.updatableError).toBe("");
        expect(parsed.leavesError).toBe("");
    });

    it("maps the tap trust flag to true, false or undefined", () => {
        const parsed = parseStartupData(
            {
                ...base,
                taps: [{ name: "a/a", trusted: true }, { name: "b/b", trusted: false }, { name: "c/c" }],
            },
            t,
        );

        expect(parsed.repositories.map((r) => r.trusted)).toEqual([true, false, undefined]);
    });

    it("treats missing data as empty lists", () => {
        const parsed = parseStartupData(null, t);

        expect(parsed.packages).toEqual([]);
        expect(parsed.casks).toEqual([]);
        expect(parsed.updatable).toEqual([]);
        expect(parsed.leaves).toEqual([]);
        expect(parsed.repositories).toEqual([]);
    });

    it.each([
        ["packages", "errors.failedInstalledPackages"],
        ["casks", "errors.failedInstalledCasks"],
        ["taps", "errors.failedRepositories"],
    ])("throws when %s failed, because the app can't work without them", (field, messageKey) => {
        expect(() => parseStartupData({ ...base, [field]: [], [`${field}Error`]: "boom" }, t)).toThrow(
            `${messageKey}: boom`,
        );
    });

    it("keeps going when only outdated packages failed", () => {
        const parsed = parseStartupData({ ...base, updatable: [], updatableError: "no network" }, t);

        expect(parsed.updatable).toEqual([]);
        expect(parsed.updatableError).toBe("errors.failedUpdatablePackages: no network");
        expect(parsed.packages).toHaveLength(1);
    });

    it("keeps going when only leaves failed", () => {
        const parsed = parseStartupData({ ...base, leaves: [], leavesError: "brew leaves failed" }, t);

        expect(parsed.leaves).toEqual([]);
        expect(parsed.leavesError).toBe("errors.failedLeaves: brew leaves failed");
    });
});
