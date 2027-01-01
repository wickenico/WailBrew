import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    GetInstalledDependents,
    GetUninstallCaskWithZap,
    RemoveBrewPackage,
    SetUninstallCaskWithZap,
} from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";
import { packageTarget } from "../utils/packages";
import { useHideableOperation } from "./useHideableOperation";
import { useOperationListeners } from "./useOperationListeners";

interface UninstallOptions {
    selectedPackage: PackageEntry | null;
    selectPackage: (pkg: PackageEntry) => void;
    /** True in the cask views: installed casks carry no `isCask` flag. */
    isCaskView: boolean;
    /** Looks the package up in the installed lists; not every view carries the pin state. */
    isPinned: (pkg: PackageEntry, isCask: boolean) => boolean;
    /** Reloads all lists after the uninstall. */
    refreshPackages: () => Promise<void>;
    /** Runs after the lists were refreshed, e.g. to drop stale selection and cached details. */
    onUninstalled: (packageName: string) => void | Promise<void>;
    /** Shows the already-running uninstall instead of starting a second one. */
    revealIfRunning: (isRunning: boolean, op: ReturnType<typeof useHideableOperation>, messageKey: string) => boolean;
}

/** Uninstalling a formula or cask: confirmation (with dependents and zap), live log, hide/show. */
export function useUninstallOperation(options: UninstallOptions) {
    const { t } = useTranslation();
    const listeners = useOperationListeners();
    const optionsRef = useRef(options);
    optionsRef.current = options;

    const [showConfirm, setShowConfirm] = useState(false);
    const [uninstallDependents, setUninstallDependents] = useState<string[]>([]);
    const [uninstallIsCask, setUninstallIsCask] = useState(false);
    const [uninstallIsPinned, setUninstallIsPinned] = useState(false);
    const [zapUninstall, setZapUninstall] = useState(false);
    const [uninstallLogs, setUninstallLogs] = useState<string | null>(null);
    const [isUninstallRunning, setIsUninstallRunning] = useState(false);
    const [diskAccessPaths, setDiskAccessPaths] = useState<string[] | null>(null);
    const [blockingPackages, setBlockingPackages] = useState<string[]>([]);
    const [retryTarget, setRetryTarget] = useState<PackageEntry | null>(null);
    const [appManagementBlockedApp, setAppManagementBlockedApp] = useState<string | null>(null);
    // Fixed when the operation starts, so selecting another package doesn't relabel the dialog
    const [uninstallLogTitle, setUninstallLogTitle] = useState<string | null>(null);

    // Closing the log while it runs only hides it; the title bar offers a way back (#542)
    const uninstallOp = useHideableOperation(isUninstallRunning, () => {
        setUninstallLogs(null);
        setUninstallLogTitle(null);
    });

    const revealRunningUninstall = () =>
        optionsRef.current.revealIfRunning(isUninstallRunning, uninstallOp, "dialogs.uninstallAlreadyRunning");

    const handleUninstallPackage = async (pkg: PackageEntry) => {
        if (revealRunningUninstall()) return;
        optionsRef.current.selectPackage(pkg);
        try {
            const dependents = await GetInstalledDependents(packageTarget(pkg));
            setUninstallDependents(dependents ?? []);
        } catch {
            setUninstallDependents([]);
        }

        const isCask = pkg.isCask ?? optionsRef.current.isCaskView;
        setUninstallIsCask(isCask);
        setUninstallIsPinned(optionsRef.current.isPinned(pkg, isCask));
        if (isCask) {
            try {
                setZapUninstall(await GetUninstallCaskWithZap());
            } catch {
                setZapUninstall(false);
            }
        }

        setShowConfirm(true);
    };

    /** Doctor view: uninstall a deprecated formula that isn't in the loaded lists. */
    const requestFormulaUninstall = (formula: string) => {
        if (revealRunningUninstall()) return;
        const pkg = { name: formula, installedVersion: "", isInstalled: true };
        optionsRef.current.selectPackage(pkg);
        setUninstallIsCask(false);
        setUninstallIsPinned(optionsRef.current.isPinned(pkg, false));
        setShowConfirm(true);
    };

    const handleToggleZapUninstall = (checked: boolean) => {
        setZapUninstall(checked);
        SetUninstallCaskWithZap(checked).catch((err) => {
            console.error("Failed to persist zap uninstall setting:", err);
        });
    };

    const handleRemoveConfirmed = async () => {
        const { selectedPackage } = optionsRef.current;
        if (!selectedPackage) return;
        setShowConfirm(false);
        if (revealRunningUninstall()) return;
        const packageName = packageTarget(selectedPackage);
        const zap = uninstallIsCask && zapUninstall;
        setUninstallLogTitle(t("dialogs.uninstallLogs", { name: selectedPackage.name }));
        uninstallOp.setIsHidden(false);
        uninstallOp.resultRef.current = null;
        setUninstallLogs(t("dialogs.uninstalling", { name: packageName }));
        setIsUninstallRunning(true);

        setDiskAccessPaths(null);
        setAppManagementBlockedApp(null);
        setRetryTarget({ ...selectedPackage, isCask: uninstallIsCask });
        setBlockingPackages(uninstallDependents);
        let deniedPaths: string[] | null = null;
        let appManagementApp: string | null = null;
        listeners.listen(
            "packageUninstallProgress",
            (progress: string) => {
                setUninstallLogs((prevLogs) =>
                    prevLogs
                        ? `${prevLogs}\n${progress}`
                        : `${t("dialogs.uninstallLogs", { name: packageName })}\n${progress}`,
                );
            },
            "packageUninstallComplete",
            async (finalMessage, status) => {
                uninstallOp.resultRef.current = finalMessage;
                // Unsubscribe first so nothing emitted during the refresh below lands here
                listeners.stop();

                try {
                    await optionsRef.current.refreshPackages();
                    if (status === "completed") await optionsRef.current.onUninstalled(packageName);
                } finally {
                    setIsUninstallRunning(false);
                    if (status === "failed" && deniedPaths !== null) setDiskAccessPaths(deniedPaths);
                    else if (status === "failed" && appManagementApp) setAppManagementBlockedApp(appManagementApp);
                }
            },
            {
                packageFullDiskAccessRequired: (data: string) => {
                    try {
                        const payload = JSON.parse(data) as { package?: string; paths?: unknown };
                        if (payload?.package !== packageName) return;
                        deniedPaths = Array.isArray(payload.paths)
                            ? payload.paths.filter(
                                  (path): path is string => typeof path === "string" && path.startsWith("/"),
                              )
                            : [];
                    } catch {
                        // Older backend payloads contained just the package target.
                        if (data === packageName) deniedPaths = [];
                    }
                },
                packageAppManagementRequired: (data: string) => {
                    try {
                        const { app } = JSON.parse(data) as { app?: string };
                        appManagementApp =
                            (app ?? "")
                                .split("/")
                                .pop()
                                ?.replace(/\.app$/, "") || packageName;
                    } catch {
                        appManagementApp = packageName;
                    }
                },
            },
        );

        try {
            await RemoveBrewPackage(packageName, zap, uninstallIsCask, uninstallIsPinned);
        } catch (error) {
            const errorMsg = t("errors.operationFailed", { error: String(error) });
            uninstallOp.resultRef.current = errorMsg;
            setUninstallLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsUninstallRunning(false);
            listeners.fail();
            await optionsRef.current.refreshPackages();
        }
    };

    const confirmUninstall = () => {
        setUninstallDependents([]);
        void handleRemoveConfirmed();
        setUninstallIsCask(false);
    };

    const cancelUninstall = () => {
        setShowConfirm(false);
        setUninstallDependents([]);
        setUninstallIsCask(false);
    };

    const closeUninstallLogs = () => {
        // While brew is still running, only hide the dialog (#542)
        if (isUninstallRunning) {
            uninstallOp.setIsHidden(true);
            return;
        }
        setUninstallLogs(null);
        setUninstallLogTitle(null);
    };

    return {
        /** One of its dialogs covers the app. */
        dialogOpen: Boolean(
            showConfirm ||
                appManagementBlockedApp ||
                diskAccessPaths !== null ||
                (uninstallLogs !== null && !uninstallOp.isHidden),
        ),
        uninstallStatus: listeners.status,
        blockingPackages,
        fullDiskAccessRequired: diskAccessPaths !== null,
        diskAccessPaths: diskAccessPaths ?? [],
        dismissFullDiskAccess: () => setDiskAccessPaths(null),
        retryUninstall: () => {
            if (!retryTarget || isUninstallRunning) return;
            closeUninstallLogs();
            return handleUninstallPackage(retryTarget);
        },
        showConfirm,
        uninstallDependents,
        uninstallIsCask,
        uninstallIsPinned,
        zapUninstall,
        uninstallLogs,
        uninstallLogTitle,
        isUninstallRunning,
        appManagementBlockedApp,
        dismissAppManagementBlocked: () => setAppManagementBlockedApp(null),
        uninstallOp,
        revealRunningUninstall,
        handleUninstallPackage,
        requestFormulaUninstall,
        handleToggleZapUninstall,
        confirmUninstall,
        cancelUninstall,
        hideUninstallConfirm: () => setShowConfirm(false),
        closeUninstallLogs,
    };
}

export type UninstallOperation = ReturnType<typeof useUninstallOperation>;
