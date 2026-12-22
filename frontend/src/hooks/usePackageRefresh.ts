import type { Dispatch, SetStateAction } from "react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
    ClearBrewCache,
    GetBrewCaskSizes,
    GetBrewCasks,
    GetBrewLeaves,
    GetBrewPackageSizes,
    GetBrewPackages,
    GetBrewUpdatablePackages,
    GetInstalledStateFingerprint,
    GetStartupDataWithUpdate,
} from "../../bindings/WailBrew/app";
import type { PackageEntry, RepositoryEntry } from "../types";
import { loadSizesInBackground } from "../utils/packageSizes";
import {
    carryOverSizes,
    installedCaskEntries,
    installedFormulaEntries,
    markInstalled,
    updatablePackageEntries,
} from "../utils/packages";

type SetEntries = Dispatch<SetStateAction<PackageEntry[]>>;

interface RefreshOptions {
    loading: boolean;
    /** An update, install or uninstall is running and refreshes the lists itself. */
    operationRunning: boolean;
    waitForBackgroundCheck: () => Promise<void> | null;
    packages: PackageEntry[];
    casks: PackageEntry[];
    allPackagesLoaded: boolean;
    allCasksLoaded: boolean;
    setLoading: (loading: boolean) => void;
    setError: (message: string) => void;
    setUpdatableError: (message: string) => void;
    setLeavesError: (message: string) => void;
    clearBrewLocationSuggestion: () => void;
    setPackages: SetEntries;
    setCasks: SetEntries;
    setUpdatablePackages: SetEntries;
    setLeavesPackages: SetEntries;
    setAllPackages: SetEntries;
    setAllCasksAll: SetEntries;
    setRepositories: (entries: RepositoryEntry[]) => void;
    resetCatalogs: () => void;
    resetServices: () => void;
    clearXcodeLicenseError: () => void;
    checkBrewLocation: () => void | Promise<void>;
    noteOutdatedCount: (count: number) => void;
    runBackgroundCheckIfOverdue: () => void;
}

/**
 * Full reload of every installed list (manual refresh, after operations) and the
 * quiet re-sync when Homebrew's installed state changed outside WailBrew.
 */
export function usePackageRefresh(options: RefreshOptions) {
    const { t } = useTranslation();
    const {
        loading,
        operationRunning,
        waitForBackgroundCheck,
        packages,
        casks,
        allPackagesLoaded,
        allCasksLoaded,
        setLoading,
        setError,
        setUpdatableError,
        setLeavesError,
        clearBrewLocationSuggestion,
        setPackages,
        setCasks,
        setUpdatablePackages,
        setLeavesPackages,
        setAllPackages,
        setAllCasksAll,
        setRepositories,
        resetCatalogs,
        resetServices,
        clearXcodeLicenseError,
        checkBrewLocation,
        noteOutdatedCount,
        runBackgroundCheckIfOverdue,
    } = options;

    // Fingerprint of the installed Homebrew state that the lists on screen
    // reflect. When the window regains focus and the fingerprint differs,
    // something changed outside WailBrew (e.g. brew in a terminal) and the
    // installed lists are reloaded quietly.
    const installedFingerprint = useRef<string | null>(null);
    const installedSyncRunning = useRef<boolean>(false);

    const handleRefreshPackages = async () => {
        clearXcodeLicenseError();
        setLoading(true);
        setError("");
        setUpdatableError("");
        setLeavesError("");
        clearBrewLocationSuggestion();

        // Clear existing data to show clean loading state
        setPackages([]);
        setCasks([]);
        setUpdatablePackages([]);
        resetCatalogs();
        setLeavesPackages([]);
        setRepositories([]);
        resetServices();

        try {
            // Let the running update query publish its result before reloading.
            await waitForBackgroundCheck();
            // Clear cache to ensure fresh data on manual refresh
            await ClearBrewCache();
            rememberInstalledState();

            // Use single optimized startup call with database update for fresh data
            const startupData = await GetStartupDataWithUpdate();

            // Process the data same as in useEffect
            const safeInstalled = startupData?.packages || [];
            const safeInstalledCasks = startupData?.casks || [];
            const safeUpdatable = startupData?.updatable || [];
            const safeLeaves = startupData?.leaves || [];
            const safeRepos = startupData?.taps || [];

            if (safeInstalled.length === 1 && safeInstalled[0][0] === "Error") {
                setError(safeInstalled[0][1]);
                setPackages([]);
                checkBrewLocation();
            } else {
                const formatted = installedFormulaEntries(safeInstalled);
                setPackages(formatted);

                // Lazy load package sizes in the background
                loadSizesInBackground({
                    packages: formatted,
                    casks: [],
                    setPackages,
                    setLeavesPackages,
                    setCasks,
                });
            }

            let casksFormatted: PackageEntry[] = [];
            if (safeInstalledCasks.length === 1 && safeInstalledCasks[0][0] === "Error") {
                const caskError = `${t("errors.failedInstalledCasks")}: ${safeInstalledCasks[0][1]}`;
                const formulaError =
                    safeInstalled.length === 1 && safeInstalled[0][0] === "Error" ? safeInstalled[0][1] : "";
                setError([formulaError, caskError].filter(Boolean).join("\n"));
                setCasks([]);
            } else {
                casksFormatted = installedCaskEntries(safeInstalledCasks);
                setCasks(casksFormatted);

                // Lazy load cask sizes in the background
                loadSizesInBackground({
                    packages: [],
                    casks: casksFormatted,
                    setPackages,
                    setLeavesPackages,
                    setCasks,
                });
            }

            if (safeUpdatable.length === 1 && safeUpdatable[0][0] === "Error") {
                setUpdatablePackages([]);
                setUpdatableError(`${t("errors.failedUpdatablePackages")}: ${safeUpdatable[0][1]}`);
            } else {
                const formatted = updatablePackageEntries(safeUpdatable);
                setUpdatablePackages(formatted);
                setUpdatableError("");
            }

            // Note: allPackages are loaded lazily when user switches to "all" view

            if (safeLeaves.length === 1 && safeLeaves[0]?.startsWith("Error: ")) {
                setLeavesPackages([]);
                setLeavesError(`${t("errors.failedLeaves")}: ${safeLeaves[0]}`);
            } else {
                const installedMap = new Map(
                    safeInstalled.map(([name, installedVersion, size]) => [name, { installedVersion, size }]),
                );
                const formatted = safeLeaves.map((name) => {
                    const data = installedMap.get(name);
                    return {
                        name,
                        installedVersion: data?.installedVersion || t("common.notAvailable"),
                        size: data?.size,
                        isInstalled: true,
                    };
                });
                setLeavesPackages(formatted);
                setLeavesError("");
            }

            if (safeRepos.length === 1 && safeRepos[0][0] === "Error") {
                setRepositories([]);
            } else {
                const formatted = safeRepos.map(([name, status, trusted]) => ({
                    name,
                    status,
                    trusted: trusted === "true" ? true : trusted === "false" ? false : undefined,
                }));
                setRepositories(formatted);
            }

            // If nothing installed showed up, brew may be pointed at the wrong path
            if (safeInstalled.length === 0 && safeInstalledCasks.length === 0) {
                checkBrewLocation();
            }
        } catch (error) {
            console.error("Error refreshing packages:", error);
            setError(t("errors.refreshPackages"));
            checkBrewLocation();
        } finally {
            setLoading(false);
        }
    };

    // Record the installed-state fingerprint that a full load is about to
    // reflect. It is taken before the lists are fetched, so a change racing the
    // load at worst causes one extra quiet sync, never a missed one.
    const rememberInstalledState = () => {
        GetInstalledStateFingerprint()
            .then((fingerprint) => {
                installedFingerprint.current = fingerprint || null;
            })
            .catch((err: unknown) => {
                console.error("Failed to read installed state:", err);
            });
    };

    // Quietly reload the installed lists when Homebrew's installed state changed
    // outside WailBrew, e.g. `brew install --cask` in a terminal (#538). Runs when
    // the window regains focus. Cheap when nothing changed: the fingerprint is
    // read from the filesystem without spawning brew.
    const syncInstalledState = async () => {
        if (installedSyncRunning.current) return;
        // Full loads and running operations refresh the lists themselves.
        if (loading || operationRunning) return;

        installedSyncRunning.current = true;
        try {
            const fingerprint = await GetInstalledStateFingerprint();
            if (!fingerprint) return;
            if (installedFingerprint.current === null) {
                installedFingerprint.current = fingerprint;
                return;
            }
            if (fingerprint === installedFingerprint.current) return;

            await ClearBrewCache();
            const [installedRows, caskRows, updatableRows, leaves] = await Promise.all([
                GetBrewPackages(),
                GetBrewCasks(),
                GetBrewUpdatablePackages(),
                GetBrewLeaves(),
            ]);
            installedFingerprint.current = fingerprint;

            const isError = (rows: string[][]) => rows.length === 1 && rows[0][0] === "Error";
            const safeInstalled = installedRows || [];
            const safeCasks = caskRows || [];
            const safeUpdatable = updatableRows || [];
            const safeLeaves = leaves || [];

            let currentPackages = packages;
            if (!isError(safeInstalled)) {
                const { entries, needsSize } = carryOverSizes(packages, installedFormulaEntries(safeInstalled));
                currentPackages = entries;
                setPackages(entries);
                if (allPackagesLoaded) {
                    setAllPackages((prev) => markInstalled(prev, new Set(entries.map((pkg) => pkg.name))));
                }
                if (needsSize.length > 0) {
                    GetBrewPackageSizes(needsSize)
                        .then((sizes: Record<string, string | undefined>) => {
                            const withSize = (pkg: PackageEntry) =>
                                sizes[pkg.name] ? { ...pkg, size: sizes[pkg.name] } : pkg;
                            setPackages((prev) => prev.map(withSize));
                            setLeavesPackages((prev) => prev.map(withSize));
                        })
                        .catch((err: unknown) => {
                            console.error("Error loading package sizes:", err);
                        });
                }
            }

            if (!isError(safeCasks)) {
                const { entries, needsSize } = carryOverSizes(casks, installedCaskEntries(safeCasks));
                setCasks(entries);
                if (allCasksLoaded) {
                    // The catalog lists casks by full name (see loadAllCasks).
                    setAllCasksAll((prev) => markInstalled(prev, new Set(safeCasks.map((row) => row[4]))));
                }
                if (needsSize.length > 0) {
                    GetBrewCaskSizes(needsSize)
                        .then((sizes: Record<string, string | undefined>) => {
                            setCasks((prev) =>
                                prev.map((cask) => (sizes[cask.name] ? { ...cask, size: sizes[cask.name] } : cask)),
                            );
                        })
                        .catch((err: unknown) => {
                            console.error("Error loading cask sizes:", err);
                        });
                }
            }

            if (!isError(safeUpdatable)) {
                const formatted = updatablePackageEntries(safeUpdatable);
                setUpdatablePackages(formatted);
                setUpdatableError("");
                // Not "new outdated packages" for the background check's toast.
                noteOutdatedCount(formatted.length);
            }

            if (!(safeLeaves.length === 1 && safeLeaves[0]?.startsWith("Error: "))) {
                const installedMap = new Map(currentPackages.map((pkg) => [pkg.name, pkg]));
                setLeavesPackages(
                    safeLeaves.map((name) => {
                        const data = installedMap.get(name);
                        return {
                            name,
                            installedVersion: data?.installedVersion || t("common.notAvailable"),
                            size: data?.size,
                            isInstalled: true,
                        };
                    }),
                );
                setLeavesError("");
            }
        } catch (err) {
            console.error("Error syncing installed packages:", err);
        } finally {
            installedSyncRunning.current = false;
        }
    };

    // The focus listener is registered once, so it calls through a ref to see
    // the current render's state.
    const syncInstalledStateRef = useRef(syncInstalledState);
    syncInstalledStateRef.current = syncInstalledState;
    const runBackgroundCheckRef = useRef(runBackgroundCheckIfOverdue);
    runBackgroundCheckRef.current = runBackgroundCheckIfOverdue;
    useEffect(() => {
        const onActivate = () => {
            if (document.visibilityState === "visible") {
                void syncInstalledStateRef.current();
                // Catch up on a background check that was skipped while hidden.
                runBackgroundCheckRef.current();
            }
        };
        window.addEventListener("focus", onActivate);
        document.addEventListener("visibilitychange", onActivate);
        return () => {
            window.removeEventListener("focus", onActivate);
            document.removeEventListener("visibilitychange", onActivate);
        };
    }, []);

    return { handleRefreshPackages, rememberInstalledState };
}
