import type { FormulaFindings, PackageEntry, Vulnerability, VulnerabilityReport } from "../types";

export type SeverityFilter = "all" | "low" | "medium" | "high" | "critical";
export type FixFilter = "all" | "available" | "unavailable";

const SEVERITY_RANK: Record<string, number> = {
    unknown: 0,
    low: 1,
    medium: 2,
    high: 3,
    critical: 4,
};

export function severityRank(severity: string): number {
    return SEVERITY_RANK[severity] ?? 0;
}

export function highestSeverity(vulnerabilities: Vulnerability[]): string {
    return vulnerabilities.reduce(
        (best, vulnerability) =>
            severityRank(vulnerability.severity) > severityRank(best) ? vulnerability.severity : best,
        "unknown",
    );
}

export function osvUrl(id: string): string {
    return `https://osv.dev/vulnerability/${encodeURIComponent(id)}`;
}

export function vulnerabilityErrorKind(message: string): "unavailable" | "offline" | "timeout" | "generic" {
    const text = message.toLowerCase();
    if (text.includes("not available") || text.includes("unknown command") || text.includes("invalid command")) {
        return "unavailable";
    }
    if (text.includes("timed out") || text.includes("timeout") || text.includes("deadline exceeded")) {
        return "timeout";
    }
    if (
        text.includes("osv api") ||
        text.includes("osv.dev") ||
        text.includes("could not resolve") ||
        text.includes("network") ||
        text.includes("connection") ||
        text.includes("offline") ||
        text.includes("curl exit") ||
        text.includes("failed to connect") ||
        text.includes("no route") ||
        text.includes("temporary failure")
    ) {
        return "offline";
    }
    return "generic";
}

export function filterFindings(
    findings: FormulaFindings[],
    severity: SeverityFilter,
    fix: FixFilter,
): FormulaFindings[] {
    const minimum = severity === "all" ? 0 : severityRank(severity);
    return findings
        .map((finding) => ({
            ...finding,
            vulnerabilities: finding.vulnerabilities
                .filter((vulnerability) => {
                    if (severity !== "all" && severityRank(vulnerability.severity) < minimum) {
                        return false;
                    }
                    if (fix === "available" && !vulnerability.fixAvailable) {
                        return false;
                    }
                    if (fix === "unavailable" && vulnerability.fixAvailable) {
                        return false;
                    }
                    return true;
                })
                .sort((left, right) => severityRank(right.severity) - severityRank(left.severity)),
        }))
        .filter((finding) => finding.vulnerabilities.length > 0)
        .sort((left, right) => {
            const bySeverity =
                severityRank(highestSeverity(right.vulnerabilities)) -
                severityRank(highestSeverity(left.vulnerabilities));
            if (bySeverity !== 0) {
                return bySeverity;
            }
            return left.formula.localeCompare(right.formula);
        });
}

interface FindingIndex {
    exact: Map<string, FormulaFindings>;
    /** Tap formulae ("owner/tap/name") by their short name. */
    byShortName: Map<string, FormulaFindings[]>;
}

// annotatePackage runs for every row of every list on each filter pass; with
// thousands of rows a linear search through the findings each time adds up.
// The index is built once per report (#597).
const findingIndexes = new WeakMap<VulnerabilityReport, FindingIndex>();

function findingIndex(report: VulnerabilityReport): FindingIndex {
    let index = findingIndexes.get(report);
    if (!index) {
        index = { exact: new Map(), byShortName: new Map() };
        for (const item of report.findings) {
            if (!index.exact.has(item.formula)) index.exact.set(item.formula, item);
            const slash = item.formula.lastIndexOf("/");
            if (slash >= 0) {
                const short = item.formula.slice(slash + 1);
                index.byShortName.set(short, [...(index.byShortName.get(short) ?? []), item]);
            }
        }
        findingIndexes.set(report, index);
    }
    return index;
}

function findingForPackage(report: VulnerabilityReport, name: string): FormulaFindings | undefined {
    const index = findingIndex(report);
    const exact = index.exact.get(name);
    if (exact) {
        return exact;
    }
    const suffix = index.byShortName.get(name) ?? [];
    return suffix.length === 1 ? suffix[0] : undefined;
}

/**
 * What can be done about a finding:
 * - `available`: Homebrew has a newer version (which need not contain the fix)
 * - `paused`: the formula is pinned
 * - `none`: the newest version is installed
 * - `changed`: it was updated or removed after the scan
 */
export type FindingUpdate = { state: "available"; pkg: PackageEntry } | { state: "paused" | "none" | "changed" };

interface FindingUpdateOptions {
    packages: PackageEntry[];
    /** Null while the outdated list is unknown. */
    updatablePackages: PackageEntry[] | null;
    /** The installed version of each formula when the scan started. */
    scannedVersions: ReadonlyMap<string, string>;
}

/** Findings use full names ("owner/tap/name"), the installed list short ones. Only one of them can be installed. */
const shortName = (name: string) => name.slice(name.lastIndexOf("/") + 1);

/** The update state of each finding by formula. Findings without one are not known yet. */
export function findingUpdates(
    findings: FormulaFindings[],
    { packages, updatablePackages, scannedVersions }: FindingUpdateOptions,
): Map<string, FindingUpdate> {
    const installed = new Map(packages.map((pkg) => [pkg.name, pkg]));
    const outdated = new Map(updatablePackages?.filter((pkg) => !pkg.isCask).map((pkg) => [shortName(pkg.name), pkg]));
    const updates = new Map<string, FindingUpdate>();
    for (const { formula } of findings) {
        const name = shortName(formula);
        const scanned = scannedVersions.get(name);
        const pkg = outdated.get(name);
        if (scanned !== undefined && scanned !== installed.get(name)?.installedVersion) {
            updates.set(formula, { state: "changed" });
        } else if (installed.get(name)?.isPinned) {
            updates.set(formula, { state: "paused" });
        } else if (pkg) {
            updates.set(formula, { state: "available", pkg });
        } else if (updatablePackages) {
            updates.set(formula, { state: "none" });
        }
    }
    return updates;
}

/** The released versions that fix a vulnerability, without the Git commits some advisories list. */
export const fixedReleases = (vulnerability: Vulnerability): string[] =>
    vulnerability.fixedVersions.filter((version) => !/^[0-9a-f]{40}$/.test(version));

export function annotatePackage(pkg: PackageEntry, report: VulnerabilityReport | null): PackageEntry {
    if (!report || pkg.isCask) {
        return clearVulnerability(pkg);
    }
    const finding = findingForPackage(report, pkg.name);
    if (!finding || finding.vulnerabilities.length === 0) {
        return clearVulnerability(pkg);
    }
    const severity = highestSeverity(finding.vulnerabilities);
    if (pkg.vulnerabilityCount === finding.vulnerabilities.length && pkg.vulnerabilitySeverity === severity) {
        return pkg;
    }
    return {
        ...pkg,
        vulnerabilityCount: finding.vulnerabilities.length,
        vulnerabilitySeverity: severity,
    };
}

export function openVulnerabilities(
    report: VulnerabilityReport | null,
    pkg: PackageEntry | null,
): Vulnerability[] | undefined {
    if (!report || !pkg || pkg.isCask) {
        return undefined;
    }
    return findingForPackage(report, pkg.name)?.vulnerabilities;
}

function clearVulnerability(pkg: PackageEntry): PackageEntry {
    if (pkg.vulnerabilityCount === undefined && pkg.vulnerabilitySeverity === undefined) {
        return pkg;
    }
    const { vulnerabilityCount: _count, vulnerabilitySeverity: _severity, ...rest } = pkg;
    return rest;
}
