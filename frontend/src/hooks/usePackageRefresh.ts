import type { Dispatch, SetStateAction } from "react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
    ClearBrewCache,
    GetBrewCaskSizes,
    GetBrewPackageSizes,
    GetBrewUpdatablePackages,
    GetInstalledStateFingerprint,
    GetStartupData,
    GetStartupDataWithUpdate,
} from "../../bindings/WailBrew/app";
import type { PackageEntry, RepositoryEntry } from "../types";
import { loadSizesInBackground } from "../utils/packageSizes";
import { carryOverSizes, markInstalled, packageTarget, updatablePackageEntries } from "../utils/packages";
import { isErrorRows, parseLists } from "../utils/startupData";

type SetEntries = Dispatch<SetStateAction<PackageEntry[]>>;

interface RefreshOptions {
    loading: boolean;
    /** An update, install or uninstall is running and refreshes the lists itself. */
    operationRunning: boolean;
    waitForBackgroundCheck: () => Promise<void> | null;
    packages: PackageEntry[];
    casks: PackageEntry[];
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
    /** Empties the lazily loaded lists; they load again when their view is open. */
    resetCatalogs: () => void;
    resetServices: () => void;
    /** Loads the same lists again, but keeps the old rows on screen meanwhile. */
    reloadCatalogs: () => void;
    reloadServices: () => void;
    clearXcodeLicenseError: () => void;
    checkBrewLocation: () => void | Promise<void>;
    runBackgroundCheckIfOverdue: () => void;
}

/**
 * Keeps the installed lists current:
 * - `handleRefreshPackages`: the full reload behind the refresh buttons, which
 *   empties the lists and runs `brew update`.
 * - `refreshQuietly`: after WailBrew changed something itself. The rows stay on
 *   screen until the new ones arrive.
 * - the same quiet reload when Homebrew's installed state changed outside WailBrew.
 */
export function usePackageRefresh(options: RefreshOptions) {
    const { t } = useTranslation();
    // Reloads finish long after they were started, so they read the lists and
    // callbacks of the current render, not of the one that started them.
    const optionsRef = useRef(options);
    optionsRef.current = options;

    // Fingerprint of the installed Homebrew state that the lists on screen
    // reflect. When the window regains focus and the fingerprint differs,
    // something changed outside WailBrew (e.g. brew in a terminal) and the
    // installed lists are reloaded quietly.
    const installedFingerprint = useRef<string | null>(null);
    const installedSyncRunning = useRef<boolean>(false);

    // Reloads run one after another: an older one finishing last would put
    // outdated rows back on screen.
    const lastReload = useRef<Promise<void>>(Promise.resolve());
    const enqueue = (reload: () => Promise<void>): Promise<void> => {
        const run = lastReload.current.then(reload);
        lastReload.current = run.catch(() => {});
        return run;
    };

    const handleRefreshPackages = async () => {
        const o = optionsRef.current;
        o.clearXcodeLicenseError();
        o.setLoading(true);
        o.setError("");
        o.setUpdatableError("");
        o.setLeavesError("");
        o.clearBrewLocationSuggestion();

        // Clear existing data to show clean loading state
        o.setPackages([]);
        o.setCasks([]);
        o.setUpdatablePackages([]);
        o.resetCatalogs();
        o.setLeavesPackages([]);
        o.setRepositories([]);
        o.resetServices();

        try {
            await enqueue(async () => {
                // Let the running update query publish its result before reloading.
                await o.waitForBackgroundCheck();
                // Clear cache to ensure fresh data on manual refresh
                await ClearBrewCache();
                rememberInstalledState();

                // Use single optimized startup call with database update for fresh data
                const lists = parseLists(await GetStartupDataWithUpdate(), t);

                o.setError([lists.packagesError, lists.casksError].filter(Boolean).join("\n"));
                o.setPackages(lists.packages);
                o.setCasks(lists.casks);
                o.setUpdatablePackages(lists.updatable);
                o.setUpdatableError(lists.updatableError);
                o.setLeavesPackages(lists.leaves);
                o.setLeavesError(lists.leavesError);
                o.setRepositories(lists.repositories);
                // Note: allPackages are loaded lazily when user switches to "all" view

                loadSizesInBackground({
                    packages: lists.packages,
                    casks: lists.casks,
                    setPackages: o.setPackages,
                    setLeavesPackages: o.setLeavesPackages,
                    setCasks: o.setCasks,
                });

                // If nothing installed showed up, brew may be pointed at the wrong path
                if (lists.packagesError || (lists.packages.length === 0 && lists.casks.length === 0)) {
                    void o.checkBrewLocation();
                }
            });
        } catch (error) {
            console.error("Error refreshing packages:", error);
            o.setError(t("errors.refreshPackages"));
            void o.checkBrewLocation();
        } finally {
            o.setLoading(false);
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

    // A list that fails to load keeps its previous rows; its error is shown next to them.
    const reloadLists = async () => {
        await ClearBrewCache();
        const check = optionsRef.current.waitForBackgroundCheck();
        const lists = parseLists(await GetStartupData(), t);
        const o = optionsRef.current;

        o.setError([lists.packagesError, lists.casksError].filter(Boolean).join("\n"));
        o.setUpdatableError(lists.updatableError);
        o.setLeavesError(lists.leavesError);

        let installed = o.packages;
        if (!lists.packagesError) {
            const { entries, needsSize } = carryOverSizes(o.packages, lists.packages);
            installed = entries;
            o.setPackages(entries);
            const names = new Set(entries.map((pkg) => pkg.name));
            o.setAllPackages((prev) => markInstalled(prev, names));
            if (needsSize.length > 0) {
                GetBrewPackageSizes(needsSize)
                    .then((sizes: Record<string, string | undefined>) => {
                        const withSize = (pkg: PackageEntry) =>
                            sizes[pkg.name] ? { ...pkg, size: sizes[pkg.name] } : pkg;
                        o.setPackages((prev) => prev.map(withSize));
                        o.setLeavesPackages((prev) => prev.map(withSize));
                    })
                    .catch((err: unknown) => console.error("Error loading package sizes:", err));
            }
        }
        if (!lists.casksError) {
            const { entries, needsSize } = carryOverSizes(o.casks, lists.casks);
            o.setCasks(entries);
            // The catalog lists casks by full name (see loadAllCasks).
            const names = new Set(entries.map(packageTarget));
            o.setAllCasksAll((prev) => markInstalled(prev, names));
            if (needsSize.length > 0) {
                GetBrewCaskSizes(needsSize)
                    .then((sizes: Record<string, string | undefined>) => {
                        o.setCasks((prev) =>
                            prev.map((cask) => (sizes[cask.name] ? { ...cask, size: sizes[cask.name] } : cask)),
                        );
                    })
                    .catch((err: unknown) => console.error("Error loading cask sizes:", err));
            }
        }
        if (!lists.updatableError) showOutdated(lists.updatable);
        if (!lists.leavesError) {
            const sizes = new Map(installed.map((pkg) => [pkg.name, pkg.size]));
            o.setLeavesPackages(lists.leaves.map((leaf) => ({ ...leaf, size: sizes.get(leaf.name) ?? leaf.size })));
        }
        if (!lists.repositoriesError) o.setRepositories(lists.repositories);
        o.reloadServices();

        // The running check may have asked Homebrew before the change and is
        // about to publish that older answer.
        if (check) void check.then(reloadOutdated);
    };

    const showOutdated = (entries: PackageEntry[]) =>
        optionsRef.current.setUpdatablePackages((prev) => carryOverSizes(prev, entries).entries);

    const reloadOutdated = async () => {
        try {
            await ClearBrewCache();
            const rows = await GetBrewUpdatablePackages();
            if (!isErrorRows(rows)) showOutdated(updatablePackageEntries(rows));
        } catch (err) {
            console.error("Error reloading outdated packages:", err);
        }
    };

    /**
     * Reloads the lists after an operation without emptying them or running
     * `brew update`. `catalogs`: the available packages changed too (taps, trust).
     */
    const refreshQuietly = async ({ catalogs = false } = {}) => {
        rememberInstalledState();
        try {
            await enqueue(reloadLists);
        } catch (error) {
            console.error("Error refreshing packages:", error);
            optionsRef.current.setError(t("errors.refreshPackages"));
        }
        if (catalogs) optionsRef.current.reloadCatalogs();
    };

    // Quietly reload the installed lists when Homebrew's installed state changed
    // outside WailBrew, e.g. `brew install --cask` in a terminal (#538). Runs when
    // the window regains focus. Cheap when nothing changed: the fingerprint is
    // read from the filesystem without spawning brew.
    const syncInstalledState = async () => {
        if (installedSyncRunning.current) return;
        // Full loads and running operations refresh the lists themselves.
        if (optionsRef.current.loading || optionsRef.current.operationRunning) return;

        installedSyncRunning.current = true;
        try {
            const fingerprint = await GetInstalledStateFingerprint();
            if (!fingerprint) return;
            if (installedFingerprint.current === null) {
                installedFingerprint.current = fingerprint;
                return;
            }
            if (fingerprint === installedFingerprint.current) return;

            await enqueue(reloadLists);
            installedFingerprint.current = fingerprint;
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
    useEffect(() => {
        const onActivate = () => {
            if (document.visibilityState === "visible") {
                void syncInstalledStateRef.current();
                // Catch up on a background check that was skipped while hidden.
                optionsRef.current.runBackgroundCheckIfOverdue();
            }
        };
        window.addEventListener("focus", onActivate);
        document.addEventListener("visibilitychange", onActivate);
        return () => {
            window.removeEventListener("focus", onActivate);
            document.removeEventListener("visibilitychange", onActivate);
        };
    }, []);

    return { handleRefreshPackages, refreshQuietly, rememberInstalledState };
}
