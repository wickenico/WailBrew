import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import { parseStartupData } from "../startupData";

// Echo the key so assertions don't depend on translations
const t = ((key: string) => key) as unknown as TFunction;

const base = {
    packages: [["wget", "1.24", "5MB", "on_request", "false"]],
    casks: [["iterm2", "3.5", "100MB"]],
    updatable: [["wget", "1.24", "1.25", "false"]],
    leaves: ["wget", "ghost"],
    taps: [["homebrew/core", "installed", "true"]],
};

describe("parseStartupData", () => {
    it("turns rows into entries and gives leaves their installed version and size", () => {
        const parsed = parseStartupData(base, t);

        expect(parsed.packages.map((p) => p.name)).toEqual(["wget"]);
        expect(parsed.casks.map((p) => p.name)).toEqual(["iterm2"]);
        expect(parsed.updatable.map((p) => p.name)).toEqual(["wget"]);
        expect(parsed.leaves).toEqual([
            { name: "wget", installedVersion: "1.24", size: "5MB", isInstalled: true },
            { name: "ghost", installedVersion: "common.notAvailable", size: undefined, isInstalled: true },
        ]);
        expect(parsed.updatableError).toBe("");
        expect(parsed.leavesError).toBe("");
    });

    it("maps the tap trust flag to true, false or undefined", () => {
        const parsed = parseStartupData(
            {
                ...base,
                taps: [
                    ["a/a", "ok", "true"],
                    ["b/b", "ok", "false"],
                    ["c/c", "ok", ""],
                ],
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
        expect(() => parseStartupData({ ...base, [field]: [["Error", "boom"]] }, t)).toThrow(`${messageKey}: boom`);
    });

    it("keeps going when only outdated packages failed", () => {
        const parsed = parseStartupData({ ...base, updatable: [["Error", "no network"]] }, t);

        expect(parsed.updatable).toEqual([]);
        expect(parsed.updatableError).toBe("errors.failedUpdatablePackages: no network");
        expect(parsed.packages).toHaveLength(1);
    });

    it("keeps going when only leaves failed", () => {
        const parsed = parseStartupData({ ...base, leaves: ["Error: brew leaves failed"] }, t);

        expect(parsed.leaves).toEqual([]);
        expect(parsed.leavesError).toBe("errors.failedLeaves: Error: brew leaves failed");
    });
});
