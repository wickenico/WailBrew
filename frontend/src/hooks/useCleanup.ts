import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
    GetBrewCleanupDryRun,
    RunBrewAutoremove,
    RunBrewAutoremoveDryRun,
    RunBrewCleanup,
    RunBrewCleanupDryRun,
} from "../../bindings/WailBrew/app";

/** `brew cleanup` and `brew autoremove`: dry runs, real runs and the reclaimable-space estimate. */
export function useCleanup(refreshPackages: () => Promise<void>) {
    const { t } = useTranslation();
    const [cleanupLog, setCleanupLog] = useState("");
    const [cleanupEstimate, setCleanupEstimate] = useState("");

    const loadEstimate = async (clearOnError = false) => {
        try {
            setCleanupEstimate(await GetBrewCleanupDryRun());
        } catch (error) {
            console.error("Failed to get cleanup estimate:", error);
            if (clearOnError) setCleanupEstimate("");
        }
    };

    const runDryRun = async () => {
        setCleanupLog(t("dialogs.runningDryRun"));
        setCleanupLog(await RunBrewCleanupDryRun());
        await loadEstimate();
    };

    const runCleanup = async () => {
        setCleanupLog(t("dialogs.runningCleanup"));
        setCleanupLog(await RunBrewCleanup());
        // Clear estimate while recalculating
        setCleanupEstimate("");
        await loadEstimate();
    };

    const runAutoremoveDryRun = async () => {
        setCleanupLog(t("dialogs.runningAutoremoveDryRun"));
        setCleanupLog(await RunBrewAutoremoveDryRun());
    };

    const runAutoremove = async () => {
        setCleanupLog(t("dialogs.runningAutoremove"));
        setCleanupLog(await RunBrewAutoremove());
        // Autoremove uninstalls formulae, so the installed list is stale now
        await refreshPackages();
    };

    return {
        cleanupLog,
        cleanupEstimate,
        clearCleanupLog: () => setCleanupLog(""),
        runDryRun,
        runCleanup,
        runAutoremoveDryRun,
        runAutoremove,
        checkEstimate: () => loadEstimate(true),
    };
}
