import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import {
    CancelRunningOperations,
    OpenAppManagementSettings,
    OpenFullDiskAccessSettings,
} from "../../../bindings/WailBrew/app";
import type { UninstallOperation } from "../../hooks/useUninstallOperation";
import type { PackageEntry } from "../../types";
import { packageTarget } from "../../utils/packages";
import ConfirmDialog from "../ConfirmDialog";
import LogDialog from "../LogDialog";
import PermissionDialog from "../PermissionDialog";

interface UninstallDialogsProps {
    uninstall: UninstallOperation;
    selectedPackage: PackageEntry | null;
    /** Opens a package that blocks the uninstall. */
    onSelectDependency: (name: string) => void;
}

/** Confirmation, macOS permission help and log of an uninstall. */
export default function UninstallDialogs({ uninstall, selectedPackage, onSelectDependency }: UninstallDialogsProps) {
    const { t } = useTranslation();
    const {
        uninstallStatus,
        blockingPackages,
        fullDiskAccessRequired,
        diskAccessPaths,
        dismissFullDiskAccess,
        retryUninstall,
        showConfirm,
        uninstallDependents,
        uninstallIsCask,
        uninstallIsPinned,
        zapUninstall,
        uninstallLogs,
        uninstallLogTitle,
        isUninstallRunning,
        appManagementBlockedApp,
        dismissAppManagementBlocked,
        uninstallOp,
        handleToggleZapUninstall,
        confirmUninstall,
        cancelUninstall,
        closeUninstallLogs,
    } = uninstall;
    return (
        <>
            <ConfirmDialog
                open={showConfirm}
                message={t(uninstallIsPinned ? "dialogs.confirmUninstallPinned" : "dialogs.confirmUninstall", {
                    name: selectedPackage?.name,
                })}
                onConfirm={confirmUninstall}
                onCancel={cancelUninstall}
                confirmLabel={t(uninstallIsPinned ? "buttons.yesUnpinUninstall" : "buttons.yesUninstall")}
                destructive={true}
                dependents={uninstallDependents}
                checkboxLabel={uninstallIsCask ? t("dialogs.zapUninstall") : undefined}
                checkboxHint={uninstallIsCask ? t("dialogs.zapUninstallHint") : undefined}
                checkboxChecked={zapUninstall}
                onCheckboxChange={uninstallIsCask ? handleToggleZapUninstall : undefined}
                commandSpec={{
                    action: uninstallIsPinned ? "uninstall-pinned" : "uninstall",
                    targets: selectedPackage ? [packageTarget(selectedPackage)] : [],
                    isCask: uninstallIsCask,
                    zap: uninstallIsCask && zapUninstall,
                }}
            />
            <PermissionDialog
                open={appManagementBlockedApp !== null || fullDiskAccessRequired}
                kind={fullDiskAccessRequired ? "disk" : "uninstall"}
                app={appManagementBlockedApp ?? undefined}
                paths={diskAccessPaths}
                onConfirm={() => {
                    dismissAppManagementBlocked();
                    dismissFullDiskAccess();
                    void (fullDiskAccessRequired ? OpenFullDiskAccessSettings() : OpenAppManagementSettings()).catch(
                        (err) => toast.error(String(err)),
                    );
                }}
                onCancel={() => {
                    dismissAppManagementBlocked();
                    dismissFullDiskAccess();
                }}
            />
            <LogDialog
                open={
                    uninstallLogs !== null &&
                    !uninstallOp.isHidden &&
                    !appManagementBlockedApp &&
                    !fullDiskAccessRequired
                }
                title={uninstallLogTitle ?? t("dialogs.uninstallLogs")}
                log={uninstallLogs}
                isRunning={isUninstallRunning}
                status={uninstallStatus}
                onCancel={() => CancelRunningOperations()}
                canHideWhileRunning
                onClose={closeUninstallLogs}
            >
                {!isUninstallRunning && uninstallStatus === "failed" && (
                    <>
                        {blockingPackages.length > 0 && (
                            <div className="confirm-dependents-warning">
                                <span className="confirm-dependents-title">
                                    {t("packageInfo.installedDependentsTitle")}
                                </span>
                                <div className="confirm-dependents-chips">
                                    {blockingPackages.map((name) => (
                                        <button
                                            type="button"
                                            className="confirm-dependent-chip"
                                            key={name}
                                            onClick={() => {
                                                closeUninstallLogs();
                                                void onSelectDependency(name);
                                            }}
                                        >
                                            {name}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        <button type="button" className="log-dialog-btn" onClick={retryUninstall}>
                            {t("brewLocation.retry")}
                        </button>
                    </>
                )}
            </LogDialog>
        </>
    );
}
