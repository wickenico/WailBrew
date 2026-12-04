import type {
    PackageEntry,
    TrendingKind,
    TrendingMetric,
    TrendingPackage,
    TrendingPeriod,
    TrendingResult,
} from "../types";

export const TRENDING_PERIODS: TrendingPeriod[] = ["30d", "90d", "365d"];
export const TRENDING_METRICS: TrendingMetric[] = ["install-on-request", "install"];

/**
 * Whether a loaded result belongs to the current selection. Casks have one
 * report, so their metric doesn't matter.
 */
export function trendingResultMatches(
    result: TrendingResult,
    kind: TrendingKind,
    metric: TrendingMetric,
    period: TrendingPeriod,
): boolean {
    if (result.kind !== kind || result.period !== period) return false;
    return kind === "casks" || result.metric === metric;
}

/** Case-insensitive match on name and description. */
export function filterTrendingPackages(packages: TrendingPackage[], query: string): TrendingPackage[] {
    const needle = query.trim().toLowerCase();
    if (!needle) return packages;
    return packages.filter((pkg) => pkg.name.toLowerCase().includes(needle) || pkg.desc.toLowerCase().includes(needle));
}

/**
 * Names under which installed packages can appear in the analytics: the short
 * name and, for packages from taps, the full name ("user/tap/name").
 */
export function installedNameSet(entries: PackageEntry[]): Set<string> {
    const names = new Set<string>();
    for (const entry of entries) {
        names.add(entry.name);
        if (entry.fullName) names.add(entry.fullName);
    }
    return names;
}

/** The entry handed to the install flow for a trending package. */
export function trendingToPackageEntry(pkg: TrendingPackage): PackageEntry {
    return {
        name: pkg.name,
        installedVersion: "",
        desc: pkg.desc || undefined,
        homepage: pkg.homepage || undefined,
        isCask: pkg.isCask,
        isInstalled: false,
    };
}
