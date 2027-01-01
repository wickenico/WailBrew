import { RefreshCw } from "lucide-react";
import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    GetBrewUpdatablePackagesWithUpdate,
    GetKeepInMenuBar,
    GetNotificationSettings,
    NotifyNewUpdates,
} from "../../bindings/WailBrew/app";
import { showAppToast, ToastCard } from "../components/AppToast";
import type { PackageEntry } from "../types";
import { errorMessage } from "../utils/errors";
import { carryOverSizes, packageTarget, updatablePackageEntries } from "../utils/packages";

const CHECK_INTERVAL_MS = 15 * 60 * 1000;

const outdatedKey = (pkg: PackageEntry) => `${pkg.isCask ? "cask" : "formula"}:${packageTarget(pkg)}`;

const MAX_NOTIFIED_NAMES = 3;

/**
 * Without a visible window, checks are only useful for the count next to the
 * menu bar icon ("keep running in menu bar") and for update notifications.
 */
async function checksWhileHidden(): Promise<boolean> {
    try {
        if (await GetKeepInMenuBar()) return true;
        const notifications = await GetNotificationSettings();
        return notifications.enabled && notifications.updates;
    } catch (error) {
        console.error("Failed to get settings for background checks:", error);
        return false;
    }
}

/** A failed notification must not make the check itself look failed. */
async function notifyNewUpdates(title: string, body: string) {
    try {
        await NotifyNewUpdates(title, body);
    } catch (error) {
        console.error("Failed to send a notification:", error);
    }
}

interface BackgroundUpdateOptions {
    /** The outdated packages on screen, or null while they are loading or failed to load. */
    shownOutdated: PackageEntry[] | null;
    setUpdatablePackages: Dispatch<SetStateAction<PackageEntry[]>>;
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
                const entries = updatablePackageEntries(await GetBrewUpdatablePackagesWithUpdate());
                const known = knownOutdated.current && new Set(knownOutdated.current.map(outdatedKey));
                const newPackages = known ? entries.filter((pkg) => !known.has(outdatedKey(pkg))) : [];
                const newCount = newPackages.length;

                setUpdatablePackages((previous) => carryOverSizes(previous, entries).entries);
                setUpdatableError("");

                // Tell the user only when new outdated packages are discovered
                if (!initial && newCount > 0) {
                    const title = t("toast.newOutdatedPackages", { count: newCount });
                    const names = newPackages.slice(0, MAX_NOTIFIED_NAMES).map((pkg) => pkg.name);
                    if (newCount > names.length) names.push(t("toast.andMore", { count: newCount - names.length }));
                    // The backend skips this while the window is in front: the toast is enough then.
                    void notifyNewUpdates(title, names.join(", "));
                    showAppToast("startup-outdated-discovered", 8000, (toastId) => (
                        <ToastCard
                            toastId={toastId}
                            icon={<RefreshCw size={20} color="var(--accent)" />}
                            title={title}
                            action={{ label: t("toast.viewOutdated"), onClick: onViewOutdated }}
                        />
                    ));
                }

                knownOutdated.current = entries;
            } catch (error) {
                console.error("Background update check error:", error);
                setUpdatableError(`${t("errors.failedUpdatablePackages")}: ${errorMessage(error)}`);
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
