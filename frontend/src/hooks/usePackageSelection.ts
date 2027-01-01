import { useMemo, useState } from "react";
import type { PackageEntry } from "../types";
import { packageTarget } from "../utils/packages";

interface PackageSelectionOptions {
    /** Packages a selected name can refer to. */
    packages: PackageEntry[];
    /** Rows "Select all" applies to. */
    visiblePackages: PackageEntry[];
}

/** The checked rows of the outdated list, for updating several packages at once. */
export function usePackageSelection({ packages, visiblePackages }: PackageSelectionOptions) {
    const [selectedPackages, setSelectedPackages] = useState<Set<string>>(new Set());

    // Formulae and casks are upgraded in separate brew runs so casks get --cask.
    const targets = useMemo(() => {
        const selected = packages.filter((pkg) => selectedPackages.has(pkg.name));
        const selectedFormulaTargets = selected.filter((pkg) => !pkg.isCask).map(packageTarget);
        const selectedCaskTargets = selected.filter((pkg) => pkg.isCask).map(packageTarget);
        return {
            selectedFormulaTargets,
            selectedCaskTargets,
            selectedTargets: [...selectedFormulaTargets, ...selectedCaskTargets],
        };
    }, [selectedPackages, packages]);

    const togglePackage = (name: string) => {
        const next = new Set(selectedPackages);
        if (next.has(name)) next.delete(name);
        else next.add(name);
        setSelectedPackages(next);
    };

    return {
        ...targets,
        selectedPackages,
        togglePackage,
        selectAll: () => setSelectedPackages(new Set(visiblePackages.map((pkg) => pkg.name))),
        clear: () => setSelectedPackages(new Set()),
    };
}

export type PackageSelection = ReturnType<typeof usePackageSelection>;
