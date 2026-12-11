import type { Dispatch, SetStateAction } from "react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { GetStartupDataWithUpdate } from "../../bindings/WailBrew/app";
import type { PackageEntry, RepositoryEntry } from "../types";
import { loadSizesInBackground } from "../utils/packageSizes";
import { parseStartupData } from "../utils/startupData";

type SetEntries = Dispatch<SetStateAction<PackageEntry[]>>;

/** How long the dev-only loading timer stays visible after the load ends. */
const LOADING_TIMER_LINGER_MS = 5000;

/** Window in which backend events (e.g. "new packages") still count as part of the initial load. */
const INITIAL_LOAD_GRACE_MS = 3000;

interface StartupDataOptions {
    setPackages: SetEntries;
    setCasks: SetEntries;
    setUpdatablePackages: SetEntries;
    setAllPackages: SetEntries;
    setLeavesPackages: SetEntries;
    setRepositories: (entries: RepositoryEntry[]) => void;
    setUpdatableError: (message: string) => void;
    setLeavesError: (message: string) => void;
    setError: (message: string) => void;
    setLoading: (loading: boolean) => void;
    setLoadingStartTime: (time: number | null) => void;
    clearBrewLocationSuggestion: () => void;
    /** Looks for brew in other locations (used when nothing is installed or loading failed). */
    checkBrewLocation: () => void;
    rememberInstalledState: () => void;
    /** Refreshes the app's own update info (the startup `brew update` makes it current). */
    refreshAppUpdateInfo: () => void;
    noteOutdatedCount: (count: number) => void;
    startBackgroundChecks: () => void;
    stopBackgroundChecks: () => void;
    markInitialLoadDone: () => void;
}

/**
 * Loads everything the app needs on launch with a single backend call (which
 * also runs `brew update`), fills the lists, and starts background checks
 * once the load has settled.
 */
export function useStartupData(options: StartupDataOptions) {
    const { t } = useTranslation();
    const startupDataPromise = useRef<ReturnType<typeof GetStartupDataWithUpdate> | null>(null);

    // The effect runs once; it calls through refs to see the current closures.
    const optionsRef = useRef(options);
    optionsRef.current = options;
    const tRef = useRef(t);
    tRef.current = t;

    // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on mount, current values come through refs
    useEffect(() => {
        const o = () => optionsRef.current;

        o().setLoading(true);
        // Start loading timer (DEV only)
        o().setLoadingStartTime(Date.now());

        // React Strict Mode re-runs effects in development. Reuse the same
        // request so the second setup subscribes to the existing startup work
        // instead of launching another complete set of Homebrew commands.
        startupDataPromise.current ??= GetStartupDataWithUpdate();
        o().rememberInstalledState();
        let cancelled = false;

        const lingerLoadingTimer = () => {
            setTimeout(() => o().setLoadingStartTime(null), LOADING_TIMER_LINGER_MS);
        };

        startupDataPromise.current
            .then((startupData) => {
                if (cancelled) return;
                // Check after startup's Homebrew database refresh. Checking on
                // mount can read the previous cask metadata and miss a newly
                // available WailBrew update until the next app launch.
                o().refreshAppUpdateInfo();

                const parsed = parseStartupData(startupData, tRef.current);

                o().setPackages(parsed.packages);
                o().setCasks(parsed.casks);
                o().setUpdatablePackages(parsed.updatable);
                o().setUpdatableError(parsed.updatableError);
                o().setLeavesError(parsed.leavesError);
                o().setLeavesPackages(parsed.leaves);
                o().setRepositories(parsed.repositories);
                // Note: allPackages are loaded lazily when user switches to "all" view

                // If nothing is installed, verify brew isn't actually somewhere else
                if (parsed.packages.length === 0 && parsed.casks.length === 0) {
                    o().checkBrewLocation();
                } else {
                    o().clearBrewLocationSuggestion();
                }

                o().setLoading(false);
                lingerLoadingTimer();

                o().noteOutdatedCount(parsed.updatable.length);

                // Mark initial load as complete after a short delay to allow backend events to fire
                setTimeout(() => o().markInitialLoadDone(), INITIAL_LOAD_GRACE_MS);

                loadSizesInBackground({
                    packages: parsed.packages,
                    casks: parsed.casks,
                    setPackages: o().setPackages,
                    setLeavesPackages: o().setLeavesPackages,
                    setCasks: o().setCasks,
                });
            })
            .catch((err) => {
                if (cancelled) return;
                console.error("Error loading packages:", err);
                // Empty lists show empty tables instead of crashing
                o().setPackages([]);
                o().setUpdatablePackages([]);
                o().setAllPackages([]);
                o().setLeavesPackages([]);
                o().setRepositories([]);

                let errorMessage = `${tRef.current("errors.loadingFormulas")}: ${err.message || err}`;

                // Provide helpful error message for common issues on fresh installations
                if (errorMessage.includes("validation failed") || errorMessage.includes("not found")) {
                    errorMessage +=
                        "\n\n💡 This commonly happens on fresh Homebrew installations. Please:\n" +
                        "• Make sure Homebrew is properly installed\n" +
                        "• Try running 'brew doctor' in Terminal to check for issues\n" +
                        "• Wait a few minutes for Homebrew to finish setting up, then refresh\n" +
                        "• On first use, Homebrew may need to download formula data which can take time";
                }

                o().setError(errorMessage);

                // Brew validation failed — check whether it lives elsewhere
                o().checkBrewLocation();

                o().setLoading(false);
                lingerLoadingTimer();
            })
            .finally(() => {
                if (!cancelled) {
                    o().startBackgroundChecks();
                }
            });

        return () => {
            cancelled = true;
            o().stopBackgroundChecks();
        };
    }, []);
}
