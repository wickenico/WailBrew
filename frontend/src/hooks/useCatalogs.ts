import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    GetAllBrewCasks,
    GetAllBrewPackages,
    GetBrewCasks,
    GetBrewPackages,
    GetCatalogInfo,
    GetUntrustedTaps,
} from "../../bindings/WailBrew/app";
import type { InstalledPackage } from "../../bindings/WailBrew/backend/brew/models";
import type { PackageEntry } from "../types";
import { errorMessage } from "../utils/errors";
import { type CatalogLookup, catalogLookup, EMPTY_CATALOG } from "../utils/search";

interface CatalogOptions {
    /** Which catalog view is open; its list loads the first time it opens. */
    view: string;
    /** The initial startup (which runs brew update) must finish before the catalogs are queried. */
    startupLoading: boolean;
}

/** The names the catalog lists installed packages under. Without them the catalog still loads, unmarked. */
const installedNames = async (installed: Promise<InstalledPackage[]>): Promise<Set<string>> => {
    try {
        return new Set((await installed).map((pkg) => pkg.fullName || pkg.name));
    } catch (error) {
        console.error("Error loading installed packages:", error);
        return new Set();
    }
};

const catalogEntries = (names: string[], installed: Set<string>): PackageEntry[] =>
    names.map((name) => ({ name, installedVersion: "", desc: "", size: "", isInstalled: installed.has(name) }));

/**
 * The "all formulae" and "all casks" catalogs, loaded lazily when their view opens.
 * Wait for the initial startup to complete first: otherwise the API cache may not be
 * populated yet on a fresh Homebrew installation, resulting in an empty list.
 */
export function useCatalogs({ view, startupLoading }: CatalogOptions) {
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
    const [allPackagesError, setAllPackagesError] = useState("");
    const [allCasksError, setAllCasksError] = useState("");
    // Taps whose packages Homebrew leaves out of the catalog views until trusted.
    const [untrustedTaps, setUntrustedTaps] = useState<string[]>([]);
    // Descriptions and other names of all available packages, for the search in every list
    const [catalog, setCatalog] = useState<CatalogLookup>(EMPTY_CATALOG);
    const [catalogRevision, setCatalogRevision] = useState(0);

    // Best effort: without this the search still finds names.
    // biome-ignore lint/correctness/useExhaustiveDependencies: a new revision loads again
    useEffect(() => {
        if (startupLoading) return;
        let current = true;
        const load = async () => {
            try {
                const info = await GetCatalogInfo();
                if (current && info) setCatalog(catalogLookup(info));
            } catch (error) {
                console.error("Loading the package descriptions failed:", error);
            }
        };
        void load();
        return () => {
            current = false;
        };
    }, [startupLoading, catalogRevision]);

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
            const [all, installed] = await Promise.all([
                GetAllBrewPackages(),
                installedNames(GetBrewPackages()),
                loadUntrustedTaps(),
            ]);
            setAllPackages(catalogEntries(all, installed));
            setAllPackagesLoaded(true);
            setAllPackagesError("");
        } catch (err) {
            console.error("Error loading all packages:", err);
            setAllPackagesError(`${t("errors.failedAllPackages")}: ${errorMessage(err)}`);
            setAllPackages([]);
            setAllPackagesLoaded(false);
        } finally {
            setLoadingAllPackages(false);
        }
    };

    const loadAllCasks = async () => {
        if (loadingAllCasks) return; // Prevent duplicate loads

        setLoadingAllCasks(true);
        try {
            const [all, installed] = await Promise.all([
                GetAllBrewCasks(),
                installedNames(GetBrewCasks()),
                loadUntrustedTaps(),
            ]);
            setAllCasksAll(catalogEntries(all, installed).map((cask) => ({ ...cask, isCask: true })));
            setAllCasksLoaded(true);
            setAllCasksError("");
        } catch (err) {
            console.error("Error loading all casks:", err);
            setAllCasksError(`${t("errors.failedAllCasks")}: ${errorMessage(err)}`);
            setAllCasksAll([]);
            setAllCasksLoaded(false);
        } finally {
            setLoadingAllCasks(false);
        }
    };

    // biome-ignore lint/correctness/useExhaustiveDependencies: loaders are recreated every render
    useEffect(() => {
        if (view === "all" && !startupLoading && !allPackagesLoaded && !loadingAllPackages && !allPackagesError) {
            void loadAllPackages();
        }
    }, [view, startupLoading, allPackagesLoaded, loadingAllPackages, allPackagesError]);

    // biome-ignore lint/correctness/useExhaustiveDependencies: loaders are recreated every render
    useEffect(() => {
        if (view === "allCasks" && !startupLoading && !allCasksLoaded && !loadingAllCasks && !allCasksError) {
            void loadAllCasks();
        }
    }, [view, startupLoading, allCasksLoaded, loadingAllCasks, allCasksError]);

    // Leaving a catalog view allows the next visit to try again.
    useEffect(() => {
        if (view !== "all") setAllPackagesError("");
        if (view !== "allCasks") setAllCasksError("");
    }, [view]);

    /** Forget both catalogs, e.g. when Homebrew's location changes. */
    const resetCatalogs = () => {
        setAllPackages([]);
        setAllPackagesLoaded(false);
        setAllCasksAll([]);
        setAllCasksLoaded(false);
        setAllPackagesError("");
        setAllCasksError("");
        setCatalog(EMPTY_CATALOG);
        setCatalogRevision((revision) => revision + 1);
    };

    /** Load both catalogs again, keeping the current rows on screen meanwhile. */
    const reloadCatalogs = () => {
        setAllPackagesLoaded(false);
        setAllCasksLoaded(false);
        setAllPackagesError("");
        setAllCasksError("");
        setCatalogRevision((revision) => revision + 1);
    };

    return {
        catalog,
        allPackages,
        setAllPackages,
        allPackagesLoaded,
        loadingAllPackages,
        allPackagesError,
        allCasksAll,
        setAllCasksAll,
        allCasksLoaded,
        loadingAllCasks,
        allCasksError,
        untrustedTaps,
        loadAllPackages,
        loadAllCasks,
        resetCatalogs,
        reloadCatalogs,
    };
}
