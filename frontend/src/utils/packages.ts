import type { InstalledPackage, OutdatedPackage } from "../../bindings/WailBrew/backend/brew/models";
import type { PackageDetails, PackageEntry } from "../types";

export const packageTarget = (pkg: PackageEntry): string => pkg.fullName || pkg.name;

export function packageDetails(info: Record<string, unknown>, unavailable: string): PackageDetails {
    return {
        desc: (info.desc as string) || unavailable,
        homepage: (info.homepage as string) || unavailable,
        dependencies: (info.dependencies as string[]) || [],
        conflicts: (info.conflicts_with as string[]) || [],
    };
}

/** What the lists need of a backend row; the remaining fields are empty for some packages. */
type InstalledRow = Pick<InstalledPackage, "name" | "installedVersion"> & Partial<InstalledPackage>;
type OutdatedRow = Pick<OutdatedPackage, "name" | "installedVersion" | "latestVersion"> & Partial<OutdatedPackage>;

// Sizes are measured later, see loadSizesInBackground.
const installedEntry = ({ name, installedVersion, isPinned = false, desc }: InstalledRow): PackageEntry => ({
    name,
    installedVersion,
    size: "",
    isInstalled: true,
    isPinned,
    ...(desc ? { desc } : {}),
});

export function installedFormulaEntries(rows: InstalledRow[]): PackageEntry[] {
    return rows.map((row) => ({
        ...installedEntry(row),
        installReason: (row.installReason as PackageEntry["installReason"]) || "unknown",
    }));
}

export function installedCaskEntries(rows: InstalledRow[]): PackageEntry[] {
    return rows.map((row) => ({
        ...installedEntry(row),
        fullName: row.fullName,
        isCask: true,
        ...(row.appBundle ? { appBundle: row.appBundle } : {}),
    }));
}

export function updatablePackageEntries(rows: OutdatedRow[] | null): PackageEntry[] {
    // Go's nil slice is serialized as null when no outdated packages remain.
    return (rows ?? []).map(({ name, fullName, installedVersion, latestVersion, size, warning, isCask = false }) => ({
        name,
        fullName: fullName || undefined,
        installedVersion,
        latestVersion,
        size,
        warning: warning || undefined,
        isInstalled: true,
        isCask,
    }));
}

/**
 * Carries measured sizes over from a previous installed list into a freshly
 * loaded one. An entry keeps its size only when the same package is still
 * installed at the same version; everything else is returned in `needsSize`
 * so the caller can measure just those packages.
 */
export function carryOverSizes(
    previous: PackageEntry[],
    next: PackageEntry[],
): { entries: PackageEntry[]; needsSize: string[] } {
    const key = (pkg: PackageEntry) => `${pkg.isCask ? "c" : "f"}:${packageTarget(pkg)}`;
    const previousByName = new Map(previous.map((pkg) => [key(pkg), pkg]));
    const needsSize: string[] = [];
    const entries = next.map((pkg) => {
        const old = previousByName.get(key(pkg));
        if (old?.size && old.installedVersion === pkg.installedVersion) {
            return { ...pkg, size: old.size };
        }
        needsSize.push(pkg.name);
        return pkg;
    });
    return { entries, needsSize };
}

/** Re-marks which catalog entries are installed, keeping unchanged entries as-is. */
export function markInstalled(catalog: PackageEntry[], installedNames: Set<string>): PackageEntry[] {
    return catalog.map((pkg) => {
        const isInstalled = installedNames.has(pkg.name);
        return pkg.isInstalled === isInstalled ? pkg : { ...pkg, isInstalled };
    });
}
