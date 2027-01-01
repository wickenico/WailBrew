import { useMemo, useState } from "react";
import type { PackageEntry, View, VulnerabilityReport } from "../types";
import { type CatalogLookup, searchPackages, withDescriptions } from "../utils/search";
import { annotatePackage } from "../utils/vulnerabilities";
import { useDebouncedValue } from "./useDebouncedValue";

export type InstalledFilter = "all" | "on_request" | "dependency";
export type PackageTypeFilter = "all" | "formulae" | "casks";

const NO_PACKAGES: PackageEntry[] = [];

interface PackageFilterOptions {
    view: View;
    /** The packages of each list view. */
    lists: Partial<Record<View, PackageEntry[]>>;
    searchQuery: string;
    catalog: CatalogLookup;
    favorites: ReadonlySet<string>;
    favoritesOnly: boolean;
    pinnedOnly: boolean;
    vulnerabilityReport: VulnerabilityReport | null;
}

/** The rows of the open package list, after its filters and the search. */
export function usePackageFilters(options: PackageFilterOptions) {
    const { view, lists, searchQuery, catalog, favorites, favoritesOnly, pinnedOnly, vulnerabilityReport } = options;
    const [installedFilter, setInstalledFilter] = useState<InstalledFilter>("all");
    const [typeFilter, setTypeFilter] = useState<PackageTypeFilter>("all");
    const appliedSearch = useDebouncedValue(searchQuery.trim(), 200);
    const listed = lists[view] ?? NO_PACKAGES;

    // Without the search: bulk updates also include selected packages it hides.
    const typedPackages = useMemo(() => {
        if (view === "installed" && installedFilter !== "all") {
            return listed.filter((pkg) => pkg.installReason === installedFilter);
        }
        if (view === "updatable" && typeFilter !== "all") {
            return listed.filter((pkg) => (typeFilter === "casks" ? pkg.isCask : !pkg.isCask));
        }
        return listed;
    }, [view, listed, installedFilter, typeFilter]);

    const describedPackages = useMemo(() => withDescriptions(typedPackages, catalog), [typedPackages, catalog]);

    const filteredPackages = useMemo(() => {
        return searchPackages(describedPackages, appliedSearch, catalog)
            .map((pkg) => {
                const withFavorite =
                    favorites.has(pkg.name) === !!pkg.isFavorite
                        ? pkg
                        : { ...pkg, isFavorite: favorites.has(pkg.name) };
                return annotatePackage(withFavorite, vulnerabilityReport);
            })
            .filter((pkg) => !favoritesOnly || favorites.has(pkg.name))
            .filter((pkg) => !pinnedOnly || pkg.isPinned);
    }, [describedPackages, appliedSearch, catalog, favorites, favoritesOnly, pinnedOnly, vulnerabilityReport]);

    return {
        installedFilter,
        setInstalledFilter,
        typeFilter,
        setTypeFilter,
        typedPackages,
        filteredPackages,
        appliedSearch,
    };
}
