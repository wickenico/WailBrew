import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    GetAllBrewCasks,
    GetAllBrewPackages,
    GetBrewCasks,
    GetBrewPackages,
    GetUntrustedTaps,
} from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";
import { errorMessage } from "../utils/errors";

interface CatalogOptions {
    /** Which catalog view is open; its list loads the first time it opens. */
    view: string;
    /** The initial startup (which runs brew update) must finish before the catalogs are queried. */
    startupLoading: boolean;
    setError: (message: string) => void;
}

/**
 * The "all formulae" and "all casks" catalogs, loaded lazily when their view opens.
 * Wait for the initial startup to complete first: otherwise the API cache may not be
 * populated yet on a fresh Homebrew installation, resulting in an empty list.
 */
export function useCatalogs({ view, startupLoading, setError }: CatalogOptions) {
    const { t } = useTranslation();
    const [allPackages, setAllPackages] = useState<PackageEntry[]>([]);
    const [allPackagesLoaded, setAllPackagesLoaded] = useState(false);
    const [loadingAllPackages, setLoadingAllPackages] = useState(false);
    const [allCasksAll, setAllCasksAll] = useState<PackageEntry[]>([]);
    const [allCasksLoaded, setAllCasksLoaded] = useState(false);
    const [loadingAllCasks, setLoadingAllCasks] = useState(false);
    // A failed load is not retried automatically while its view stays open:
    // the effects below would otherwise reload in an endless loop (#597).
    // Opening the view again or refreshing tries again.
    const [allPackagesFailed, setAllPackagesFailed] = useState(false);
    const [allCasksFailed, setAllCasksFailed] = useState(false);
    // Taps whose packages Homebrew leaves out of the catalog views until trusted.
    const [untrustedTaps, setUntrustedTaps] = useState<string[]>([]);

    // Best effort: without trust information the catalog views simply show no notice.
    const loadUntrustedTaps = async () => {
        try {
            setUntrustedTaps((await GetUntrustedTaps()) || []);
        } catch {
            setUntrustedTaps([]);
        }
    };

    const loadAllPackages = async () => {
        if (loadingAllPackages) return; // Prevent duplicate loads

        setLoadingAllPackages(true);
        try {
            // Fetch both all available and currently installed packages from backend
            const [all, installed] = await Promise.all([GetAllBrewPackages(), GetBrewPackages(), loadUntrustedTaps()]);
            const safeAll = all || [];

            if (safeAll.length === 1 && safeAll[0][0] === "Error") {
                setError(`${t("errors.failedAllPackages")}: ${safeAll[0][1]}`);
                setAllPackages([]);
                setAllPackagesLoaded(false);
                setAllPackagesFailed(true);
            } else if (safeAll.length === 0) {
                setError(t("errors.failedAllPackages"));
                setAllPackages([]);
                setAllPackagesLoaded(false);
                setAllPackagesFailed(true);
            } else {
                const installedNames = new Set(
                    (installed || []).filter((pkg) => pkg.length > 0 && pkg[0] !== "Error").map((pkg) => pkg[0]),
                );
                setAllPackages(
                    safeAll.map(([name, desc, size]) => ({
                        name,
                        installedVersion: "",
                        desc,
                        size,
                        isInstalled: installedNames.has(name),
                    })),
                );
                setAllPackagesLoaded(true);
                setAllPackagesFailed(false);
            }
        } catch (err) {
            console.error("Error loading all packages:", err);
            setError(`${t("errors.failedAllPackages")}: ${errorMessage(err)}`);
            setAllPackages([]);
            setAllPackagesLoaded(false);
            setAllPackagesFailed(true);
        } finally {
            setLoadingAllPackages(false);
        }
    };

    const loadAllCasks = async () => {
        if (loadingAllCasks) return; // Prevent duplicate loads

        setLoadingAllCasks(true);
        try {
            // Fetch both all available and currently installed casks from backend
            const [all, installed] = await Promise.all([GetAllBrewCasks(), GetBrewCasks(), loadUntrustedTaps()]);
            const safeAll = all || [];

            if (safeAll.length === 1 && safeAll[0][0] === "Error") {
                setError(`${t("errors.failedAllCasks")}: ${safeAll[0][1]}`);
                setAllCasksAll([]);
                setAllCasksLoaded(false);
                setAllCasksFailed(true);
            } else if (safeAll.length === 0) {
                setError(t("errors.failedAllCasks"));
                setAllCasksAll([]);
                setAllCasksLoaded(false);
                setAllCasksFailed(true);
            } else {
                const installedNames = new Set(
                    (installed || []).filter((pkg) => pkg.length > 0 && pkg[0] !== "Error").map((pkg) => pkg[4]),
                );
                setAllCasksAll(
                    safeAll.map(([name, desc, size]) => ({
                        name,
                        installedVersion: "",
                        desc,
                        size,
                        isInstalled: installedNames.has(name),
                        isCask: true,
                    })),
                );
                setAllCasksLoaded(true);
                setAllCasksFailed(false);
            }
        } catch (err) {
            console.error("Error loading all casks:", err);
            setError(`${t("errors.failedAllCasks")}: ${errorMessage(err)}`);
            setAllCasksAll([]);
            setAllCasksLoaded(false);
            setAllCasksFailed(true);
        } finally {
            setLoadingAllCasks(false);
        }
    };

    // biome-ignore lint/correctness/useExhaustiveDependencies: loaders are recreated every render
    useEffect(() => {
        if (view === "all" && !startupLoading && !allPackagesLoaded && !loadingAllPackages && !allPackagesFailed) {
            void loadAllPackages();
        }
    }, [view, startupLoading, allPackagesLoaded, loadingAllPackages, allPackagesFailed]);

    // biome-ignore lint/correctness/useExhaustiveDependencies: loaders are recreated every render
    useEffect(() => {
        if (view === "allCasks" && !startupLoading && !allCasksLoaded && !loadingAllCasks && !allCasksFailed) {
            void loadAllCasks();
        }
    }, [view, startupLoading, allCasksLoaded, loadingAllCasks, allCasksFailed]);

    // Leaving a catalog view allows the next visit to try again.
    useEffect(() => {
        if (view !== "all") setAllPackagesFailed(false);
        if (view !== "allCasks") setAllCasksFailed(false);
    }, [view]);

    /** Forget both catalogs, e.g. when Homebrew's location changes. */
    const resetCatalogs = () => {
        setAllPackages([]);
        setAllPackagesLoaded(false);
        setAllCasksAll([]);
        setAllCasksLoaded(false);
        setAllPackagesFailed(false);
        setAllCasksFailed(false);
    };

    /** Load both catalogs again, keeping the current rows on screen meanwhile. */
    const reloadCatalogs = () => {
        setAllPackagesLoaded(false);
        setAllCasksLoaded(false);
        setAllPackagesFailed(false);
        setAllCasksFailed(false);
    };

    return {
        allPackages,
        setAllPackages,
        allPackagesLoaded,
        loadingAllPackages,
        allCasksAll,
        setAllCasksAll,
        allCasksLoaded,
        loadingAllCasks,
        untrustedTaps,
        loadAllPackages,
        loadAllCasks,
        resetCatalogs,
        reloadCatalogs,
    };
}
