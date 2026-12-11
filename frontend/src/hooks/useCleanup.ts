import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
    GetBrewCleanupDryRun,
    RunBrewAutoremove,
    RunBrewAutoremoveDryRun,
    RunBrewCleanup,
    RunBrewCleanupDryRun,
} from "../../bindings/WailBrew/app";
import { errorMessage } from "../utils/errors";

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

    // Runs one cleanup command and shows its output, or the error instead of
    // leaving the "Running…" text in place (#597).
    const run = async (runningText: string, command: () => Promise<string>, after?: () => Promise<void>) => {
        setCleanupLog(runningText);
        try {
            setCleanupLog(await command());
        } catch (error) {
            setCleanupLog(`❌ ${errorMessage(error)}`);
            return;
        }
        await after?.();
    };

    const runDryRun = () => run(t("dialogs.runningDryRun"), RunBrewCleanupDryRun, () => loadEstimate());

    const runCleanup = () =>
        run(t("dialogs.runningCleanup"), RunBrewCleanup, async () => {
            // Clear estimate while recalculating
            setCleanupEstimate("");
            await loadEstimate();
        });

    const runAutoremoveDryRun = () => run(t("dialogs.runningAutoremoveDryRun"), RunBrewAutoremoveDryRun);

    // Autoremove uninstalls formulae, so the installed list is stale afterwards
    const runAutoremove = () => run(t("dialogs.runningAutoremove"), RunBrewAutoremove, async () => refreshPackages());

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
