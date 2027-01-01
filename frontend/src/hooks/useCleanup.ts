import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    GetBrewCleanupDryRun,
    RunBrewAutoremove,
    RunBrewAutoremoveDryRun,
    RunBrewCleanup,
    RunBrewCleanupDryRun,
} from "../../bindings/WailBrew/app";
import { errorMessage } from "../utils/errors";
import type { OperationStatus } from "../utils/operationResult";
import { streamCommand } from "../utils/streamCommand";

/** `brew cleanup` and `brew autoremove`: dry runs, real runs and the reclaimable-space estimate. */
export function useCleanup(refreshPackages: () => Promise<void>) {
    const { t } = useTranslation();
    const [cleanupLog, setCleanupLog] = useState("");
    const [cleanupEstimate, setCleanupEstimate] = useState("");
    const [isCleanupRunning, setIsCleanupRunning] = useState(false);
    const [cleanupStatus, setCleanupStatus] = useState<OperationStatus>();
    const runningRef = useRef(false);

    const loadEstimate = async (clearOnError = false) => {
        try {
            setCleanupEstimate(await GetBrewCleanupDryRun());
        } catch (error) {
            console.error("Failed to get cleanup estimate:", error);
            if (clearOnError) setCleanupEstimate("");
        }
    };

    // Runs one cleanup command, showing its output as it arrives. `after` runs
    // even when the command failed or was stopped: it may be half done.
    const run = async (runningText: string, command: () => PromiseLike<string>, after?: () => Promise<void>) => {
        if (runningRef.current) return;
        runningRef.current = true;
        setIsCleanupRunning(true);
        setCleanupStatus(undefined);
        setCleanupLog(runningText);
        let output = "";
        const append = (text: string) => {
            output = output ? `${output}\n${text}` : text;
            setCleanupLog(output);
        };
        try {
            const { message, status } = await streamCommand("cleanupProgress", command, append);
            append(message);
            setCleanupStatus(status);
        } catch (error) {
            append(`❌ ${errorMessage(error)}`);
            setCleanupStatus("failed");
        } finally {
            runningRef.current = false;
            setIsCleanupRunning(false);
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
        cleanupStatus,
        isCleanupRunning,
        clearCleanupLog: () => {
            setCleanupLog("");
            setCleanupStatus(undefined);
        },
        runDryRun,
        runCleanup,
        runAutoremoveDryRun,
        runAutoremove,
        checkEstimate: () => loadEstimate(true),
    };
}
