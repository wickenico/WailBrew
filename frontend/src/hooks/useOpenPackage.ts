import { useEffect, useEffectEvent, useRef } from "react";
import type { PackageEntry, View } from "../types";

interface OpenPackageOptions {
    packages: PackageEntry[];
    casks: PackageEntry[];
    allPackages: PackageEntry[];
    allPackagesLoaded: boolean;
    setView: (view: View) => void;
    clearSearch: () => void;
    selectPackage: (pkg: PackageEntry) => Promise<void>;
}

/** A minimal entry for a package that is in none of the lists. */
const unknownPackage = (name: string): PackageEntry => ({ name, installedVersion: "", isInstalled: false });

/** Opens a package by name from elsewhere in the app: switches to a list that holds it and selects it. */
export function useOpenPackage(options: OpenPackageOptions) {
    const { packages, casks, allPackages, allPackagesLoaded, setView, clearSearch, selectPackage } = options;
    // Set while the "all" list that holds the package is still loading
    const pendingRef = useRef<string | null>(null);

    const selectFormula = (name: string) => {
        const pkg =
            allPackages.find((p) => p.name === name) || packages.find((p) => p.name === name) || unknownPackage(name);
        // Small tick so the table has rendered its rows before scrolling
        setTimeout(() => void selectPackage(pkg), 50);
    };

    const selectPending = useEffectEvent(() => {
        if (!allPackagesLoaded || !pendingRef.current) return;
        const name = pendingRef.current;
        pendingRef.current = null;
        selectFormula(name);
    });
    // biome-ignore lint/correctness/useExhaustiveDependencies: wait for the catalogue to become available.
    useEffect(() => {
        selectPending();
    }, [allPackagesLoaded, allPackages]);

    /** Opens a formula, installed or not, in the "all" list. */
    const openFormula = (name: string) => {
        // The search could hide the package.
        clearSearch();
        setView("all");
        // Opening the view loads the list; the effect above then selects the package.
        if (allPackagesLoaded) selectFormula(name);
        else pendingRef.current = name;
    };

    /** Opens an installed formula or cask in its own list. */
    const openInstalled = (name: string) => {
        clearSearch();
        const cask = casks.find((p) => p.name === name);
        const pkg =
            packages.find((p) => p.name === name) ??
            cask ??
            allPackages.find((p) => p.name === name) ??
            unknownPackage(name);
        setView(pkg === cask ? "casks" : "installed");
        // The view has to render before the table can scroll to the package
        setTimeout(() => void selectPackage(pkg), 200);
    };

    return { openFormula, openInstalled };
}
