import { describe, expect, it } from "vitest";
import type { FormulaFindings, PackageEntry, VulnerabilityReport } from "../../types";
import {
    annotatePackage,
    filterFindings,
    findingUpdates,
    fixedReleases,
    highestSeverity,
    openVulnerabilities,
    vulnerabilityErrorKind,
} from "../vulnerabilities";

const curl: FormulaFindings = {
    formula: "curl",
    version: "8.7.1",
    repoUrl: "https://github.com/curl/curl",
    vulnerabilities: [
        {
            id: "CVE-LOW",
            severity: "low",
            summary: "minor",
            aliases: [],
            fixedVersions: ["8.8.0"],
            fixAvailable: true,
        },
        {
            id: "CVE-CRIT",
            severity: "critical",
            summary: "serious",
            aliases: [],
            fixedVersions: [],
            fixAvailable: false,
        },
    ],
};

const wget: FormulaFindings = {
    formula: "wget",
    version: "1.21",
    repoUrl: "",
    vulnerabilities: [
        {
            id: "CVE-MED",
            severity: "medium",
            summary: "medium",
            aliases: [],
            fixedVersions: ["1.22"],
            fixAvailable: true,
        },
    ],
};

const report: VulnerabilityReport = {
    findings: [wget, curl],
    skippedFormulae: [],
    checked: 2,
    complete: true,
    outdatedWithoutSbom: [],
    unscannedFormulae: {},
};

describe("filterFindings", () => {
    it("keeps advisories at or above the selected severity and sorts critical first", () => {
        const filtered = filterFindings([wget, curl], "high", "all");

        expect(filtered.map((finding) => finding.formula)).toEqual(["curl"]);
        expect(filtered[0].vulnerabilities.map((vulnerability) => vulnerability.id)).toEqual(["CVE-CRIT"]);
    });

    it("filters by whether a released fix exists", () => {
        const filtered = filterFindings([curl], "all", "available");

        expect(filtered[0].vulnerabilities.map((vulnerability) => vulnerability.id)).toEqual(["CVE-LOW"]);
    });

    it("drops a formula when every advisory is filtered out", () => {
        expect(filterFindings([wget], "critical", "all")).toEqual([]);
    });
});

describe("findingUpdates", () => {
    const installed = (name: string, installedVersion: string, more: Partial<PackageEntry> = {}): PackageEntry => ({
        name,
        installedVersion,
        isInstalled: true,
        ...more,
    });
    const packages = [installed("curl", "8.7.1"), installed("wget", "1.21")];
    const scannedVersions = new Map([
        ["curl", "8.7.1"],
        ["wget", "1.21"],
    ]);
    const newerCurl = installed("curl", "8.7.1", { latestVersion: "8.8.0" });

    it("offers an update for outdated formulae only", () => {
        const updates = findingUpdates([curl, wget], { packages, updatablePackages: [newerCurl], scannedVersions });

        expect(updates.get("curl")).toEqual({ state: "available", pkg: newerCurl });
        expect(updates.get("wget")).toEqual({ state: "none" });
    });

    it("matches a tap-qualified formula and ignores a cask of the same name", () => {
        const finding = { ...curl, formula: "example/tap/curl" };
        const cask = { ...newerCurl, isCask: true };

        expect(
            findingUpdates([finding], { packages, updatablePackages: [newerCurl], scannedVersions }).get(
                "example/tap/curl",
            ),
        ).toEqual({ state: "available", pkg: newerCurl });
        expect(findingUpdates([curl], { packages, updatablePackages: [cask], scannedVersions }).get("curl")).toEqual({
            state: "none",
        });
    });

    it("never offers to update a pinned formula", () => {
        const updates = findingUpdates([curl], {
            packages: [installed("curl", "8.7.1", { isPinned: true })],
            updatablePackages: [newerCurl],
            scannedVersions,
        });

        expect(updates.get("curl")).toEqual({ state: "paused" });
    });

    it("tells when a formula was updated or removed after the scan", () => {
        const updates = findingUpdates([curl, wget], {
            packages: [installed("curl", "8.8.0")],
            updatablePackages: [],
            scannedVersions,
        });

        expect(updates.get("curl")).toEqual({ state: "changed" });
        expect(updates.get("wget")).toEqual({ state: "changed" });
    });

    it("says nothing while the outdated list is unknown", () => {
        expect(findingUpdates([curl], { packages, updatablePackages: null, scannedVersions }).size).toBe(0);
    });
});

describe("fixedReleases", () => {
    it("leaves out Git commits", () => {
        const fixedVersions = ["6b1e6dd9b6f2a1c0f3f5d1e2a7b8c9d0e1f2a3b4", "3.5.11"];

        expect(fixedReleases({ ...curl.vulnerabilities[0], fixedVersions })).toEqual(["3.5.11"]);
    });
});

describe("annotatePackage", () => {
    it("marks an installed formula with its highest severity", () => {
        const annotated = annotatePackage({ name: "curl", installedVersion: "8.7.1", isInstalled: true }, report);

        expect(annotated.vulnerabilityCount).toBe(2);
        expect(annotated.vulnerabilitySeverity).toBe("critical");
        expect(highestSeverity(curl.vulnerabilities)).toBe("critical");
    });

    it("matches a tap-qualified formula to its short name", () => {
        const annotated = annotatePackage(
            { name: "curl", installedVersion: "8.7.1", isInstalled: true },
            {
                ...report,
                findings: [{ ...curl, formula: "example/tap/curl" }],
            },
        );

        expect(annotated.vulnerabilityCount).toBe(2);
    });

    it("leaves casks unmarked", () => {
        const annotated = annotatePackage({ name: "firefox", installedVersion: "120", isCask: true }, report);

        expect(annotated.vulnerabilityCount).toBeUndefined();
        expect(openVulnerabilities(report, annotated)).toBeUndefined();
    });
});

describe("vulnerabilityErrorKind", () => {
    it("classifies an old Homebrew and an OSV outage", () => {
        expect(vulnerabilityErrorKind("brew vulns is not available in this Homebrew")).toBe("unavailable");
        expect(vulnerabilityErrorKind("OSV API request to https://api.osv.dev failed (curl exit 28)")).toBe("offline");
        expect(vulnerabilityErrorKind("command timed out after 5m0s")).toBe("timeout");
    });
});
