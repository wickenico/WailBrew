import { useTranslation } from "react-i18next";
import { CancelRunningOperations } from "../../../bindings/WailBrew/app";
import type { PackageSelection } from "../../hooks/usePackageSelection";
import type { UpdateOperations } from "../../hooks/useUpdateOperations";
import type { PackageEntry } from "../../types";
import { packageTarget } from "../../utils/packages";
import ConfirmDialog from "../ConfirmDialog";
import LogDialog from "../LogDialog";
import UpgradeQueueList from "../UpgradeQueueList";

interface UpdateDialogsProps {
    update: UpdateOperations;
    selectedPackage: PackageEntry | null;
    selection: PackageSelection;
}

/** Confirmations of the update kinds, and the log with the upgrade queue. */
export default function UpdateDialogs({ update, selectedPackage, selection }: UpdateDialogsProps) {
    const { t } = useTranslation();
    const {
        updateStatus,
        showUpdateConfirm,
        showUpdateAllConfirm,
        showUpdateSelectedConfirm,
        affectedPackages,
        updateLogs,
        isUpdateRunning,
        updateOp,
        getUpdateLogTitle,
        handleUpdateConfirmed,
        handleUpdateAllConfirmed,
        handleUpdateSelectedConfirmed,
        handleUpdateAffectedConfirmed,
        closeUpdateLogs,
        hideUpdateConfirm,
        hideUpdateAllConfirm,
        hideUpdateSelectedConfirm,
        hideUpdateAffectedConfirm,
        upgradeQueue,
        removeFromUpgradeQueue,
        clearUpgradeQueue,
    } = update;
    return (
        <>
            <ConfirmDialog
                open={showUpdateConfirm}
                message={t("dialogs.confirmUpdate", { name: selectedPackage?.name })}
                onConfirm={handleUpdateConfirmed}
                onCancel={hideUpdateConfirm}
                confirmLabel={t("buttons.yesUpdate")}
                commandSpec={{
                    action: "upgrade",
                    targets: selectedPackage ? [packageTarget(selectedPackage)] : [],
                    isCask: selectedPackage?.isCask ?? false,
                }}
            />
            <ConfirmDialog
                open={showUpdateAllConfirm}
                message={t("dialogs.confirmUpdateAll")}
                onConfirm={handleUpdateAllConfirmed}
                onCancel={hideUpdateAllConfirm}
                confirmLabel={t("buttons.yesUpdateAll")}
                commandSpec={{ action: "upgrade-all", targets: [] }}
            />
            <ConfirmDialog
                open={showUpdateSelectedConfirm}
                message={t("dialogs.confirmUpdateSelected", { count: selection.selectedTargets.length })}
                onConfirm={handleUpdateSelectedConfirmed}
                onCancel={hideUpdateSelectedConfirm}
                confirmLabel={t("buttons.yesUpdateSelected", { count: selection.selectedTargets.length })}
                commandSpec={{
                    action: "upgrade-selected",
                    targets: selection.selectedFormulaTargets,
                    caskTargets: selection.selectedCaskTargets,
                }}
            />
            <ConfirmDialog
                open={affectedPackages !== null}
                message={t("dialogs.confirmUpdateAffected")}
                onConfirm={handleUpdateAffectedConfirmed}
                onCancel={hideUpdateAffectedConfirm}
                confirmLabel={t("buttons.yesUpdate")}
                commandSpec={{
                    action: "upgrade-selected",
                    targets: (affectedPackages ?? []).map(packageTarget),
                }}
            />
            <LogDialog
                open={updateLogs !== null && !updateOp.isHidden}
                title={getUpdateLogTitle()}
                log={updateLogs}
                isRunning={isUpdateRunning}
                status={updateStatus}
                onCancel={() => {
                    // Cancelling stops the whole batch, not just the running package.
                    clearUpgradeQueue();
                    return CancelRunningOperations();
                }}
                canHideWhileRunning
                onClose={closeUpdateLogs}
            >
                <UpgradeQueueList queue={upgradeQueue} onRemove={removeFromUpgradeQueue} onClear={clearUpgradeQueue} />
            </LogDialog>
        </>
    );
}
