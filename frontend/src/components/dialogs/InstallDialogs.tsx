import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { CancelRunningOperations, OpenAppManagementSettings } from "../../../bindings/WailBrew/app";
import type { InstallOperation } from "../../hooks/useInstallOperation";
import type { PackageEntry } from "../../types";
import ConfirmDialog from "../ConfirmDialog";
import LogDialog from "../LogDialog";
import PermissionDialog from "../PermissionDialog";

interface InstallDialogsProps {
    install: InstallOperation;
    selectedPackage: PackageEntry | null;
}

/** Confirmation, macOS permission help and log of an install or adoption. */
export default function InstallDialogs({ install, selectedPackage }: InstallDialogsProps) {
    const { t } = useTranslation();
    const {
        installStatus,
        showInstallConfirm,
        installLogs,
        installLogTitle,
        isInstallRunning,
        installOp,
        adoptPrompt,
        appManagementBlockedApp,
        handleInstallConfirmed,
        handleAdoptConfirmed,
        adoptPromptMessage,
        closeInstallLogs,
        hideInstallConfirm,
        dismissAdoptPrompt,
        dismissAppManagementBlocked,
    } = install;
    return (
        <>
            <ConfirmDialog
                open={showInstallConfirm}
                message={t("dialogs.confirmInstall", { name: selectedPackage?.name })}
                onConfirm={() => handleInstallConfirmed()}
                onCancel={hideInstallConfirm}
                confirmLabel={t("buttons.yesInstall")}
                commandSpec={{
                    action: "install",
                    targets: selectedPackage ? [selectedPackage.name] : [],
                    isCask: selectedPackage?.isCask ?? false,
                }}
            />
            <PermissionDialog
                open={appManagementBlockedApp !== null}
                kind="adopt"
                app={appManagementBlockedApp ?? undefined}
                onConfirm={() => {
                    dismissAppManagementBlocked();
                    void OpenAppManagementSettings().catch((err) => toast.error(String(err)));
                }}
                onCancel={dismissAppManagementBlocked}
            />
            <ConfirmDialog
                open={adoptPrompt !== null}
                message={adoptPromptMessage()}
                onConfirm={() => void handleAdoptConfirmed()}
                onCancel={dismissAdoptPrompt}
                confirmLabel={adoptPrompt?.replace ? t("buttons.yesReplace") : t("buttons.yesAdopt")}
                destructive={adoptPrompt?.replace}
                commandSpec={{
                    action: adoptPrompt?.replace ? "adopt-replace" : "adopt",
                    targets: adoptPrompt ? [adoptPrompt.candidate.token] : [],
                    isCask: true,
                }}
            />
            <LogDialog
                open={installLogs !== null && !installOp.isHidden}
                title={installLogTitle ?? t("dialogs.installLogs")}
                log={installLogs}
                isRunning={isInstallRunning}
                status={installStatus}
                onCancel={() => CancelRunningOperations()}
                canHideWhileRunning
                onClose={closeInstallLogs}
            />
        </>
    );
}
