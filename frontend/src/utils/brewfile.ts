/** Mirrors brew.BrewfileEntry / brew.BrewfilePreview (backend/brew/brewfile.go). */
export type BrewfileKind = "tap" | "brew" | "cask" | "mas";
export type BrewfileStatus = "installed" | "missing" | "unknown";

export interface BrewfileEntry {
    kind: string;
    name: string;
    status: string;
    masId?: string;
}

export interface BrewfilePreview {
    path: string;
    entries: BrewfileEntry[];
    otherLines: string[];
    masAvailable: boolean;
}

export const BREWFILE_KINDS: BrewfileKind[] = ["tap", "brew", "cask", "mas"];

export interface BrewfileGroup {
    kind: BrewfileKind;
    entries: BrewfileEntry[];
}

/** Groups entries by kind in Brewfile order (taps first), missing entries first in each group. */
export function groupBrewfileEntries(entries: BrewfileEntry[]): BrewfileGroup[] {
    return BREWFILE_KINDS.map((kind) => ({
        kind,
        entries: entries
            .filter((entry) => entry.kind === kind)
            .sort((a, b) => Number(a.status === "installed") - Number(b.status === "installed")),
    })).filter((group) => group.entries.length > 0);
}

export interface BrewfileSummary {
    missing: number;
    installed: number;
    appStore: number;
}

export function summarizeBrewfile(preview: BrewfilePreview): BrewfileSummary {
    let missing = 0;
    let installed = 0;
    let appStore = 0;
    for (const entry of preview.entries) {
        if (entry.kind === "mas") appStore++;
        else if (entry.status === "installed") installed++;
        else missing++;
    }
    return { missing, installed, appStore };
}

/** mas entries cannot be installed without the mas CLI. */
export const needsMas = (preview: BrewfilePreview): boolean =>
    !preview.masAvailable && preview.entries.some((entry) => entry.kind === "mas");

/** The file name for titles: "/Users/me/dotfiles/Brewfile" → "Brewfile". */
export const brewfileName = (path: string): string => path.split("/").filter(Boolean).pop() ?? path;
