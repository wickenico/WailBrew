import type { Dispatch, SetStateAction } from "react";
import { GetBrewCaskSizes, GetBrewPackageSizes } from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";

type SetEntries = Dispatch<SetStateAction<PackageEntry[]>>;

interface SizeTargets {
    packages: PackageEntry[];
    casks: PackageEntry[];
    setPackages: SetEntries;
    setLeavesPackages: SetEntries;
    setCasks: SetEntries;
}

/**
 * Measures disk sizes in the background (they are slow) and fills them into
 * the lists once known, so the tables can render immediately.
 */
export function loadSizesInBackground({ packages, casks, setPackages, setLeavesPackages, setCasks }: SizeTargets) {
    if (packages.length > 0) {
        GetBrewPackageSizes(packages.map((pkg) => pkg.name))
            .then((sizes: Record<string, string | undefined>) => {
                setPackages((prev) => prev.map((pkg) => ({ ...pkg, size: sizes[pkg.name] || pkg.size || "" })));
                // Leaves share their size with the installed package of the same name
                setLeavesPackages((prev) =>
                    prev.map((pkg) => (sizes[pkg.name] ? { ...pkg, size: sizes[pkg.name] } : pkg)),
                );
            })
            .catch((err: unknown) => {
                console.error("Error loading package sizes:", err);
            });
    }

    if (casks.length > 0) {
        GetBrewCaskSizes(casks.map((cask) => cask.name))
            .then((sizes: Record<string, string | undefined>) => {
                setCasks((prev) => prev.map((cask) => ({ ...cask, size: sizes[cask.name] || cask.size || "" })));
            })
            .catch((err: unknown) => {
                console.error("Error loading cask sizes:", err);
            });
    }
}
