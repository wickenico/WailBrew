import { type Dispatch, type SetStateAction, useEffect, useRef } from "react";
import { GetBrewCaskSizes, GetBrewPackageSizes } from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";

const hasSize = (size: string | undefined): size is string => !!size && size !== "Unknown";

/**
 * The outdated list arrives without sizes that were never measured: running
 * du for every outdated package would delay it for minutes on large
 * installations (#597). This fills them in afterwards, first from the
 * installed lists, then by measuring the rest in the background.
 */
export function useUpdatableSizes(
    updatablePackages: PackageEntry[],
    packages: PackageEntry[],
    casks: PackageEntry[],
    setUpdatablePackages: Dispatch<SetStateAction<PackageEntry[]>>,
) {
    // Measured once per package version, so a package du cannot measure is
    // not asked for again on every list change.
    const requested = useRef(new Set<string>());

    useEffect(() => {
        const missing = updatablePackages.filter((pkg) => !hasSize(pkg.size));
        if (missing.length === 0) return;

        const known = new Map<string, string>();
        for (const pkg of packages) if (hasSize(pkg.size)) known.set(`f:${pkg.name}`, pkg.size);
        for (const cask of casks) if (hasSize(cask.size)) known.set(`c:${cask.name}`, cask.size);
        const keyOf = (pkg: PackageEntry) => `${pkg.isCask ? "c" : "f"}:${pkg.name}`;

        const patch = (sizes: Map<string, string>) =>
            setUpdatablePackages((prev) => {
                let changed = false;
                const next = prev.map((pkg) => {
                    const size = sizes.get(keyOf(pkg));
                    if (!hasSize(pkg.size) && size && size !== pkg.size) {
                        changed = true;
                        return { ...pkg, size };
                    }
                    return pkg;
                });
                return changed ? next : prev;
            });

        if (missing.some((pkg) => known.has(keyOf(pkg)))) patch(known);

        const toMeasure = missing.filter((pkg) => {
            const id = `${keyOf(pkg)}@${pkg.installedVersion}`;
            if (known.has(keyOf(pkg)) || requested.current.has(id)) return false;
            requested.current.add(id);
            return true;
        });
        const measure = (names: string[], isCask: boolean) => {
            if (names.length === 0) return;
            (isCask ? GetBrewCaskSizes(names) : GetBrewPackageSizes(names))
                .then((sizes: Record<string, string | undefined>) => {
                    const measured = new Map<string, string>();
                    for (const [name, size] of Object.entries(sizes ?? {})) {
                        if (size) measured.set(`${isCask ? "c" : "f"}:${name}`, size);
                    }
                    patch(measured);
                })
                .catch((error: unknown) => console.error("Measuring outdated package sizes failed:", error));
        };
        measure(
            toMeasure.filter((pkg) => !pkg.isCask).map((pkg) => pkg.name),
            false,
        );
        measure(
            toMeasure.filter((pkg) => pkg.isCask).map((pkg) => pkg.name),
            true,
        );
    }, [updatablePackages, packages, casks, setUpdatablePackages]);
}
