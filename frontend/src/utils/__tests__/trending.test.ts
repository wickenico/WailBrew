import { describe, expect, it } from "vitest";
import type { TrendingPackage, TrendingResult } from "../../types";
import { filterTrendingPackages, installedNameSet, trendingResultMatches, trendingToPackageEntry } from "../trending";

const pkg = (name: string, desc = "", isCask = false): TrendingPackage => ({
    rank: 1,
    name,
    desc,
    homepage: "",
    count: 10,
    percent: 1,
    isCask,
});

describe("filterTrendingPackages", () => {
    const packages = [pkg("gh", "GitHub command-line tool"), pkg("node", "Open-source JavaScript runtime")];

    it("returns everything for an empty query", () => {
        expect(filterTrendingPackages(packages, "  ")).toBe(packages);
    });

    it("matches names and descriptions case-insensitively", () => {
        expect(filterTrendingPackages(packages, "GH").map((p) => p.name)).toEqual(["gh"]);
        expect(filterTrendingPackages(packages, "javascript").map((p) => p.name)).toEqual(["node"]);
        expect(filterTrendingPackages(packages, "python")).toEqual([]);
    });
});

describe("installedNameSet", () => {
    it("includes short and full names", () => {
        const names = installedNameSet([
            { name: "git", installedVersion: "2.0" },
            { name: "terraform", fullName: "hashicorp/tap/terraform", installedVersion: "1.0" },
        ]);
        expect([...names].sort()).toEqual(["git", "hashicorp/tap/terraform", "terraform"]);
    });
});

describe("trendingToPackageEntry", () => {
    it("keeps the cask flag and drops empty details", () => {
        expect(trendingToPackageEntry(pkg("iterm2", "", true))).toEqual({
            name: "iterm2",
            installedVersion: "",
            desc: undefined,
            homepage: undefined,
            isCask: true,
            isInstalled: false,
        });
    });
});

describe("trendingResultMatches", () => {
    const result = (overrides: Partial<TrendingResult>): TrendingResult => ({
        kind: "formulae",
        metric: "install-on-request",
        period: "30d",
        startDate: "",
        endDate: "",
        packages: [],
        stale: false,
        fetchedAt: "",
        ...overrides,
    });

    it("compares kind, metric and period for formulae", () => {
        expect(trendingResultMatches(result({}), "formulae", "install-on-request", "30d")).toBe(true);
        expect(trendingResultMatches(result({}), "formulae", "install", "30d")).toBe(false);
        expect(trendingResultMatches(result({}), "formulae", "install-on-request", "90d")).toBe(false);
    });

    it("ignores the metric for casks", () => {
        const casks = result({ kind: "casks", metric: "install" });
        expect(trendingResultMatches(casks, "casks", "install-on-request", "30d")).toBe(true);
        expect(trendingResultMatches(casks, "formulae", "install", "30d")).toBe(false);
    });
});
