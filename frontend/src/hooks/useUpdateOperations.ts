import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import {
    GetAutoCleanupAfterUpgrade,
    RunBrewCleanup,
    UpdateAllBrewPackages,
    UpdateBrewPackage,
    UpdateSelectedBrewPackages,
} from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";
import { packageTarget } from "../utils/packages";
import { streamCommand } from "../utils/streamCommand";
import { useHideableOperation } from "./useHideableOperation";
import { useOperationListeners } from "./useOperationListeners";

interface UpdateOptions {
    selectedPackage: PackageEntry | null;
    selectPackage: (pkg: PackageEntry) => void;
    updatablePackages: PackageEntry[];
    /** "Update all" in the updatable view honours the formula/cask filter. */
    updateAllFilter: "all" | "formulae" | "casks";
    selectedTargets: string[];
    selectedFormulaTargets: string[];
    selectedCaskTargets: string[];
    clearSelectedPackages: () => void;
    /** Reloads all lists after an update. */
    refreshPackages: () => Promise<void>;
    /** Counts successful updates for the sponsor prompt. */
    recordUpdates: (count: number) => void;
    /** Runs after affected packages were updated, to see what is fixed now. */
    rescanVulnerabilities: () => void;
    /** Shows the already-running update instead of starting a second one. */
    revealIfRunning: (isRunning: boolean, op: ReturnType<typeof useHideableOperation>, messageKey: string) => boolean;
}

/** Updating one package, all outdated packages, or a selection: confirmations, live log, hide/show. */
export function useUpdateOperations(options: UpdateOptions) {
    const { t } = useTranslation();
    const listeners = useOperationListeners();
    const optionsRef = useRef(options);
    optionsRef.current = options;

    const [showUpdateConfirm, setShowUpdateConfirm] = useState(false);
    const [showUpdateAllConfirm, setShowUpdateAllConfirm] = useState(false);
    const [showUpdateSelectedConfirm, setShowUpdateSelectedConfirm] = useState(false);
    // Vulnerable packages waiting for the confirmation to update them
    const [affectedPackages, setAffectedPackages] = useState<PackageEntry[] | null>(null);
    // Scan again once the update and everything queued behind it has finished
    const rescanPendingRef = useRef(false);
    const [updateLogs, setUpdateLogs] = useState<string | null>(null);
    const [isUpdateRunning, setIsUpdateRunning] = useState(false);
    const [isUpdateAllOperation, setIsUpdateAllOperation] = useState(false);
    const [currentlyUpdatingPackage, setCurrentlyUpdatingPackage] = useState<string | null>(null);
    // Fixed when the operation starts, so selecting another package doesn't relabel the dialog
    const [updateLogTitle, setUpdateLogTitle] = useState<string | null>(null);

    // Closing the log while it runs only hides it; the title bar offers a way back (#542)
    // Packages waiting to be upgraded one after another while an update runs
    // (#664). Each starts on its own once the running update has finished.
    const [upgradeQueue, setUpgradeQueue] = useState<PackageEntry[]>([]);
    // The package the running single update is for, so clicking it again
    // shows its log instead of queueing it a second time.
    const runningTargetRef = useRef<string | null>(null);
    const [runningUpdateTarget, setRunningUpdateTarget] = useState<string | null>(null);

    const updateOp = useHideableOperation(isUpdateRunning, () => {
        setUpdateLogs(null);
        setUpdateLogTitle(null);
        setCurrentlyUpdatingPackage(null);
        setIsUpdateAllOperation(false);
    });

    const revealRunningUpdate = () =>
        optionsRef.current.revealIfRunning(isUpdateRunning, updateOp, "dialogs.updateAlreadyRunning");

    const isQueued = (target: string) => upgradeQueue.some((queued) => packageTarget(queued) === target);

    const removeFromUpgradeQueue = (target: string) =>
        setUpgradeQueue((queue) => queue.filter((queued) => packageTarget(queued) !== target));

    const clearUpgradeQueue = () => setUpgradeQueue([]);

    /** Queues packages behind the running update; returns how many were added. */
    const enqueueUpgrades = (pkgs: PackageEntry[]) => {
        const known = new Set([...upgradeQueue.map(packageTarget), runningTargetRef.current]);
        const added = pkgs.filter((pkg) => {
            const target = packageTarget(pkg);
            if (known.has(target)) return false;
            known.add(target);
            return true;
        });
        if (added.length > 0) setUpgradeQueue((queue) => [...queue, ...added]);
        return added.length;
    };

    const handleUpdate = (pkg: PackageEntry) => {
        const target = packageTarget(pkg);
        if (isQueued(target)) {
            removeFromUpgradeQueue(target);
            toast(t("upgradeQueue.removed", { name: pkg.name }), { duration: 2500, position: "bottom-center" });
            return;
        }
        // While an update runs, other packages wait in the queue instead of
        // being turned away (#664). The running package itself shows its log.
        if (isUpdateRunning && target !== runningTargetRef.current) {
            enqueueUpgrades([pkg]);
            toast.success(t("upgradeQueue.added", { name: pkg.name, position: upgradeQueue.length + 1 }), {
                duration: 2500,
                position: "bottom-center",
            });
            return;
        }
        if (revealRunningUpdate()) return;
        optionsRef.current.selectPackage(pkg);
        setShowUpdateConfirm(true);
    };

    // Runs `brew cleanup` after an upgrade if the user enabled the setting,
    // appending its output to the current update log dialog.
    const runAutoCleanupIfEnabled = async () => {
        try {
            const enabled = await GetAutoCleanupAfterUpgrade();
            if (!enabled) return;

            setUpdateLogs((prev) => {
                const line = t("dialogs.autoCleanupRunning");
                return prev ? `${prev}\n\n${line}` : line;
            });

            const append = (text: string) => setUpdateLogs((prev) => (prev ? `${prev}\n${text}` : text));
            const { message } = await streamCommand("cleanupProgress", RunBrewCleanup, append);
            append(message);
        } catch (error) {
            const errorMsg = `❌ ${t("dialogs.autoCleanupFailed")}: ${String(error)}`;
            setUpdateLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
        }
    };

    /** `fromQueue` keeps the log hidden if the user hid it for the previous update. */
    const startPackageUpdate = async (pkg: PackageEntry, fromQueue = false) => {
        if (revealRunningUpdate()) return;
        const packageName = packageTarget(pkg);
        runningTargetRef.current = packageName;
        setRunningUpdateTarget(packageName);

        setIsUpdateAllOperation(false);
        setCurrentlyUpdatingPackage(null);
        setUpdateLogTitle(t("dialogs.updateLogs", { name: pkg.name }));
        if (!fromQueue) updateOp.setIsHidden(false);
        updateOp.resultRef.current = null;
        setUpdateLogs(t("dialogs.updating", { name: packageName }));
        setIsUpdateRunning(true);

        listeners.listen(
            "packageUpdateProgress",
            (progress: string) => {
                setUpdateLogs((prevLogs) =>
                    prevLogs
                        ? `${prevLogs}\n${progress}`
                        : `${t("dialogs.updateLogs", { name: packageName })}\n${progress}`,
                );
            },
            "packageUpdateComplete",
            async (finalMessage, status) => {
                updateOp.resultRef.current = finalMessage;
                if (status === "completed") optionsRef.current.recordUpdates(1);
                // A failed refresh must not leave the dialog in its running state.
                try {
                    await optionsRef.current.refreshPackages();
                    if (status === "completed") await runAutoCleanupIfEnabled();
                } catch (error) {
                    console.error("Refreshing after the update failed:", error);
                } finally {
                    setIsUpdateRunning(false);
                }
            },
        );

        try {
            await UpdateBrewPackage(packageName, pkg.isCask ?? false);
        } catch (error) {
            const errorMsg = t("errors.operationFailed", { error: String(error) });
            updateOp.resultRef.current = errorMsg;
            setUpdateLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsUpdateRunning(false);
            listeners.fail();
        }
    };

    // Once the running update has finished, start the next queued package.
    // Packages a previous run already brought up to date are skipped.
    // biome-ignore lint/correctness/useExhaustiveDependencies: startPackageUpdate is recreated every render; the queue and running state drive this.
    useEffect(() => {
        if (isUpdateRunning) return;
        runningTargetRef.current = null;
        setRunningUpdateTarget(null);
        if (upgradeQueue.length === 0) {
            if (rescanPendingRef.current && listeners.status !== "cancelled") {
                optionsRef.current.rescanVulnerabilities();
            }
            rescanPendingRef.current = false;
            return;
        }
        const outdated = new Set(optionsRef.current.updatablePackages.map(packageTarget));
        const [next, ...rest] = upgradeQueue;
        setUpgradeQueue(rest);
        if (!outdated.has(packageTarget(next))) return;
        void startPackageUpdate(next, true);
    }, [isUpdateRunning, upgradeQueue]);

    const handleUpdateConfirmed = async () => {
        const { selectedPackage } = optionsRef.current;
        if (!selectedPackage) return;
        setShowUpdateConfirm(false);
        await startPackageUpdate(selectedPackage);
    };

    const handleUpdateAll = () => {
        if (revealRunningUpdate()) return;
        setShowUpdateAllConfirm(true);
    };

    const handleUpdateAllConfirmed = async () => {
        setShowUpdateAllConfirm(false);
        if (revealRunningUpdate()) return;
        const { updateAllFilter, updatablePackages } = optionsRef.current;
        const outdatedCount = updatablePackages.filter(
            (pkg) => updateAllFilter === "all" || (updateAllFilter === "casks") === !!pkg.isCask,
        ).length;

        setIsUpdateAllOperation(true);
        setCurrentlyUpdatingPackage(null);
        setUpdateLogTitle(t("dialogs.updateAllLogs"));
        updateOp.setIsHidden(false);
        updateOp.resultRef.current = null;
        setUpdateLogs(t("dialogs.updatingAll"));
        setIsUpdateRunning(true);

        listeners.listen(
            "packageUpdateProgress",
            (progress: string) => {
                // Brew typically outputs lines like "==> Upgrading <package>" or "==> Downloading <package>"
                const upgradingRegex = /==> (?:Upgrading|Pouring|Installing|Downloading) ([^\s]+)/;
                const packageNameWithVersion = upgradingRegex.exec(progress)?.[1];
                if (packageNameWithVersion) {
                    // Remove version info if present
                    setCurrentlyUpdatingPackage(packageNameWithVersion.split(/[@\s]/)[0]);
                }

                setUpdateLogs((prevLogs) =>
                    prevLogs ? `${prevLogs}\n${progress}` : `${t("dialogs.updateAllLogs")}\n${progress}`,
                );
            },
            "packageUpdateComplete",
            async (finalMessage, status) => {
                updateOp.resultRef.current = finalMessage;
                if (status === "completed") optionsRef.current.recordUpdates(outdatedCount);
                try {
                    await optionsRef.current.refreshPackages();
                    if (status === "completed") await runAutoCleanupIfEnabled();
                } finally {
                    setIsUpdateRunning(false);
                }
                setCurrentlyUpdatingPackage(null);
            },
        );

        try {
            await UpdateAllBrewPackages(
                updateAllFilter === "all" ? "" : updateAllFilter === "casks" ? "cask" : "formula",
            );
        } catch (error) {
            const errorMsg = t("errors.operationFailed", { error: String(error) });
            updateOp.resultRef.current = errorMsg;
            setUpdateLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsUpdateRunning(false);
            setCurrentlyUpdatingPackage(null);
            listeners.fail();
        }
    };

    const handleUpdateSelected = () => {
        const { selectedTargets, updatablePackages } = optionsRef.current;
        if (selectedTargets.length === 0) return;
        if (isUpdateRunning) {
            // Queue the selection behind the running update instead (#664).
            const wanted = new Set(selectedTargets);
            const added = enqueueUpgrades(updatablePackages.filter((pkg) => wanted.has(packageTarget(pkg))));
            toast.success(t("upgradeQueue.addedSelected", { count: added }), {
                duration: 2500,
                position: "bottom-center",
            });
            optionsRef.current.clearSelectedPackages();
            return;
        }
        if (revealRunningUpdate()) return;
        setShowUpdateSelectedConfirm(true);
    };

    const handleUpdateSelectedConfirmed = async () => {
        setShowUpdateSelectedConfirm(false);
        if (revealRunningUpdate()) return;
        const { selectedFormulaTargets, selectedCaskTargets } = optionsRef.current;
        await startBatchUpdate(selectedFormulaTargets, selectedCaskTargets, () =>
            optionsRef.current.clearSelectedPackages(),
        );
    };

    /** Asks before it updates packages the vulnerability scan has findings for. */
    const handleUpdateAffected = (pkgs: PackageEntry[]) => {
        if (pkgs.length === 0 || revealRunningUpdate()) return;
        setAffectedPackages(pkgs);
    };

    const handleUpdateAffectedConfirmed = async () => {
        setAffectedPackages(null);
        if (!affectedPackages || revealRunningUpdate()) return;
        rescanPendingRef.current = true;
        // Only formulae are scanned.
        await startBatchUpdate(affectedPackages.map(packageTarget), []);
    };

    /** Updates several packages in one go. */
    const startBatchUpdate = async (formulae: string[], casks: string[], onCompleted?: () => void) => {
        const count = formulae.length + casks.length;
        setIsUpdateAllOperation(true);
        setCurrentlyUpdatingPackage(null);
        setUpdateLogTitle(t("dialogs.updateSelectedLogs", { count }));
        updateOp.setIsHidden(false);
        updateOp.resultRef.current = null;
        setUpdateLogs(t("dialogs.updatingSelected", { count }));
        setIsUpdateRunning(true);

        listeners.listen(
            "packageUpdateProgress",
            (progress: string) => {
                setUpdateLogs((prevLogs) => (prevLogs ? `${prevLogs}\n${progress}` : progress));
            },
            "packageUpdateComplete",
            async (finalMessage, status) => {
                updateOp.resultRef.current = finalMessage;
                if (status === "completed") optionsRef.current.recordUpdates(count);
                try {
                    await optionsRef.current.refreshPackages();
                    if (status === "completed") await runAutoCleanupIfEnabled();
                } finally {
                    setIsUpdateRunning(false);
                }
                if (status === "completed") onCompleted?.();
            },
        );

        try {
            await UpdateSelectedBrewPackages(formulae, casks);
        } catch (error) {
            // Nothing was updated, so there is nothing new to scan.
            rescanPendingRef.current = false;
            const errorMsg = t("errors.operationFailed", { error: String(error) });
            updateOp.resultRef.current = errorMsg;
            setUpdateLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsUpdateRunning(false);
            listeners.fail();
        }
    };

    const closeUpdateLogs = () => {
        // While brew is still running, only hide the dialog. Removing the
        // listeners here would let the next update receive this one's
        // output and completion (#542).
        if (isUpdateRunning) {
            updateOp.setIsHidden(true);
            return;
        }

        listeners.stop();
        setUpdateLogs(null);
        setUpdateLogTitle(null);
        setCurrentlyUpdatingPackage(null);
        setIsUpdateAllOperation(false);
    };

    const getUpdateLogTitle = () => {
        if (isUpdateAllOperation && currentlyUpdatingPackage) {
            return t("dialogs.updateLogs", { name: currentlyUpdatingPackage });
        }
        return updateLogTitle ?? t("dialogs.updateAllLogs");
    };

    return {
        /** One of its dialogs covers the app. */
        dialogOpen: Boolean(
            showUpdateConfirm ||
                showUpdateAllConfirm ||
                showUpdateSelectedConfirm ||
                affectedPackages ||
                (updateLogs !== null && !updateOp.isHidden),
        ),
        updateStatus: listeners.status,
        showUpdateConfirm,
        showUpdateAllConfirm,
        showUpdateSelectedConfirm,
        affectedPackages,
        updateLogs,
        isUpdateRunning,
        updateOp,
        getUpdateLogTitle,
        startPackageUpdate,
        handleUpdate,
        handleUpdateConfirmed,
        handleUpdateAll,
        handleUpdateAllConfirmed,
        handleUpdateSelected,
        handleUpdateSelectedConfirmed,
        handleUpdateAffected,
        handleUpdateAffectedConfirmed,
        closeUpdateLogs,
        hideUpdateConfirm: () => setShowUpdateConfirm(false),
        hideUpdateAllConfirm: () => setShowUpdateAllConfirm(false),
        hideUpdateSelectedConfirm: () => setShowUpdateSelectedConfirm(false),
        hideUpdateAffectedConfirm: () => setAffectedPackages(null),
        upgradeQueue,
        runningUpdateTarget,
        removeFromUpgradeQueue,
        clearUpgradeQueue,
    };
}

export type UpdateOperations = ReturnType<typeof useUpdateOperations>;
