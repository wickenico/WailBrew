import type { AdoptableApp, AdoptCandidate, AdoptStatus } from "../types";

/**
 * Cask versions may carry build metadata after a comma
 * ("6.6395.0,d71a2005...", "2026.3,263.7307.200"); only the first part is
 * meaningful to users.
 */
export function displayCaskVersion(version: string): string {
    return version.split(",")[0];
}

export type AdoptStatusFilter = "all" | AdoptStatus;

export const ADOPT_STATUS_FILTERS: AdoptStatusFilter[] = ["all", "ready", "versionMismatch", "uncertain"];

/**
 * Mirrors the backend's adoptStatus so the badge follows the cask the user
 * picks in the variant dropdown. `brew install --cask --adopt` keeps the
 * existing app only when its version matches the cask or the cask updates
 * itself (auto_updates); otherwise Homebrew refuses. An older app of an
 * auto_updates cask would be adopted but recorded with the cask's version, so
 * it stays outdated without Homebrew offering an upgrade (#658).
 */
export function adoptStatusFor(candidate: AdoptCandidate): AdoptStatus {
    if (candidate.matchKind === "name") return "uncertain";
    if (candidate.versionStatus === "same") return "ready";
    if (candidate.autoUpdates && candidate.versionStatus !== "older") return "ready";
    return "versionMismatch";
}

/**
 * Whether adopting would leave an outdated app registered with a newer
 * version. Homebrew does not refuse here, so the app is replaced right away.
 */
export function adoptNeedsReplace(candidate: AdoptCandidate): boolean {
    return candidate.matchKind !== "name" && candidate.autoUpdates && candidate.versionStatus === "older";
}

/** The candidate currently chosen for an app, falling back to the recommended one. */
export function selectedCandidate(app: AdoptableApp, selection: Record<string, string>): AdoptCandidate {
    const token = selection[app.path];
    return app.candidates.find((candidate) => candidate.token === token) ?? app.candidates[0];
}

export function filterAdoptableApps(
    apps: AdoptableApp[],
    query: string,
    status: AdoptStatusFilter,
    selection: Record<string, string>,
): AdoptableApp[] {
    const needle = query.trim().toLowerCase();
    return apps.filter((app) => {
        if (status !== "all" && adoptStatusFor(selectedCandidate(app, selection)) !== status) return false;
        if (!needle) return true;
        return (
            app.appName.toLowerCase().includes(needle) ||
            app.bundleId.toLowerCase().includes(needle) ||
            app.candidates.some(
                (candidate) =>
                    candidate.token.toLowerCase().includes(needle) || candidate.name.toLowerCase().includes(needle),
            )
        );
    });
}

/** Counts apps per status (by their selected candidate) for the filter labels. */
export function countAdoptStatuses(
    apps: AdoptableApp[],
    selection: Record<string, string>,
): Record<AdoptStatusFilter, number> {
    const counts: Record<AdoptStatusFilter, number> = { all: apps.length, ready: 0, versionMismatch: 0, uncertain: 0 };
    for (const app of apps) {
        counts[adoptStatusFor(selectedCandidate(app, selection))]++;
    }
    return counts;
}
