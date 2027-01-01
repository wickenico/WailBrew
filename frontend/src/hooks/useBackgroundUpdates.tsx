import { RefreshCw } from "lucide-react";
import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GetBrewUpdatablePackagesWithUpdate, GetKeepInMenuBar } from "../../bindings/WailBrew/app";
import { showAppToast, ToastCard } from "../components/AppToast";
import type { PackageEntry } from "../types";
import { carryOverSizes, packageTarget, updatablePackageEntries } from "../utils/packages";

const CHECK_INTERVAL_MS = 15 * 60 * 1000;

const outdatedKey = (pkg: PackageEntry) => `${pkg.isCask ? "cask" : "formula"}:${packageTarget(pkg)}`;

/** With "keep running in menu bar" the count next to the icon must stay current without a visible window. */
async function checksWhileHidden(): Promise<boolean> {
    try {
        return await GetKeepInMenuBar();
    } catch (error) {
        console.error("Failed to get keep-in-menu-bar setting:", error);
        return false;
    }
}

interface BackgroundUpdateOptions {
    /** The outdated packages on screen, or null while they are loading or failed to load. */
    shownOutdated: PackageEntry[] | null;
    setUpdatablePackages: Dispatch<SetStateAction<ReturnType<typeof updatablePackageEntries>>>;
    setUpdatableError: (message: string) => void;
    /** Opens the "outdated packages" view from the toast action. */
    onViewOutdated: () => void;
    /** Called after every check; `brew update` also refreshes the app's own cask version. */
    onCheckFinished: () => void;
}

/**
 * Periodically refreshes the outdated-package list with `brew update`.
 *
 * Checks are skipped while the window is not visible, unless WailBrew keeps
 * running in the menu bar; an overdue check runs as soon as the app becomes
 * active again (`runIfOverdue`).
 */
export function useBackgroundUpdates(options: BackgroundUpdateOptions) {
    const { t } = useTranslation();
    const [isRunning, setIsRunning] = useState(false);
    const running = useRef<Promise<void> | null>(null);
    // Compared by name: one update installed and another one released leaves the count unchanged.
    // Null until there is a first list: then nothing in it counts as new.
    const knownOutdated = useRef<PackageEntry[] | null>(null);
    const interval = useRef<ReturnType<typeof setInterval> | null>(null);
    const nextCheckTime = useRef(Date.now() + CHECK_INTERVAL_MS);

    // Timers and listeners are registered once; they call through refs to see
    // the current render's closures.
    const optionsRef = useRef(options);
    optionsRef.current = options;
    // Whatever the user can already see is not news, however it got there.
    const { shownOutdated } = options;
    if (shownOutdated && (shownOutdated.length > 0 || knownOutdated.current)) knownOutdated.current = shownOutdated;
    const tRef = useRef(t);
    tRef.current = t;

    const check = useCallback((initial = false): Promise<void> => {
        if (running.current) return running.current;
        const run = async () => {
            const { setUpdatablePackages, setUpdatableError, onViewOutdated, onCheckFinished } = optionsRef.current;
            const t = tRef.current;

            try {
                // Use the "with update" version to ensure fresh data for background checks
                const updatable = (await GetBrewUpdatablePackagesWithUpdate()) ?? [];

                if (updatable.length === 1 && updatable[0][0] === "Error") {
                    console.error("Background check failed:", updatable[0][1]);
                    setUpdatableError(`${t("errors.failedUpdatablePackages")}: ${updatable[0][1]}`);
                    return;
                }

                const entries = updatablePackageEntries(updatable);
                const known = knownOutdated.current && new Set(knownOutdated.current.map(outdatedKey));
                const newCount = known ? entries.filter((pkg) => !known.has(outdatedKey(pkg))).length : 0;

                setUpdatablePackages((previous) => carryOverSizes(previous, entries).entries);
                setUpdatableError("");

                // Show a toast only when new outdated packages are discovered
                if (!initial && newCount > 0) {
                    showAppToast("startup-outdated-discovered", 8000, (toastId) => (
                        <ToastCard
                            toastId={toastId}
                            icon={<RefreshCw size={20} color="var(--accent)" />}
                            title={t("toast.newOutdatedPackages", { count: newCount })}
                            action={{ label: t("toast.viewOutdated"), onClick: onViewOutdated }}
                        />
                    ));
                }

                knownOutdated.current = entries;
            } catch (error) {
                console.error("Background update check error:", error);
                setUpdatableError(`${t("errors.failedUpdatablePackages")}: ${String(error)}`);
            } finally {
                running.current = null;
                setIsRunning(false);
                onCheckFinished();
                nextCheckTime.current = Date.now() + CHECK_INTERVAL_MS;
            }
        };
        // Defer execution until the promise has been published for other callers.
        setIsRunning(true);
        running.current = Promise.resolve().then(run);
        return running.current;
    }, []);

    const checkInitialUpdates = useCallback(() => check(true), [check]);
    const waitForCheck = useCallback(() => running.current, []);

    /** Starts the timer. Startup already refreshed everything, so the first check is a full interval away. */
    const start = useCallback(() => {
        if (interval.current !== null) return;
        interval.current = setInterval(async () => {
            // Don't run `brew update` for a window nobody can see (minimized,
            // other Space, hidden). The overdue check runs on next activation.
            if (document.visibilityState !== "visible" && !(await checksWhileHidden())) return;
            void check();
        }, CHECK_INTERVAL_MS);
    }, [check]);

    const stop = useCallback(() => {
        if (interval.current !== null) {
            clearInterval(interval.current);
            interval.current = null;
        }
    }, []);

    useEffect(() => stop, [stop]);

    /** Runs the check now if its scheduled time has passed (e.g. skipped while hidden). */
    const runIfOverdue = useCallback(() => {
        if (Date.now() >= nextCheckTime.current) void check();
    }, [check]);

    // Seconds until the next check (computed on demand, no re-renders)
    const getSecondsUntilNextCheck = useCallback(
        () => Math.floor(Math.max(0, nextCheckTime.current - Date.now()) / 1000),
        [],
    );

    return {
        isRunning,
        checkInitialUpdates,
        waitForCheck,
        start,
        stop,
        runIfOverdue,
        getSecondsUntilNextCheck,
    };
}
