import { useTranslation } from "react-i18next";
import type { Snapshots } from "../../hooks/useSnapshots";
import ConfirmDialog from "../ConfirmDialog";
import SnapshotNameDialog from "../SnapshotNameDialog";

interface SnapshotDialogsProps {
    snapshots: Snapshots;
}

/** Naming a new snapshot and confirming to restore or delete one. */
export default function SnapshotDialogs({ snapshots }: SnapshotDialogsProps) {
    const { t } = useTranslation();
    const {
        showSnapshotNameDialog,
        snapshotToRestore,
        snapshotToDelete,
        restoreCleanup,
        setRestoreCleanup,
        handleConfirmNewSnapshot,
        handleConfirmRestoreSnapshot,
        handleConfirmDeleteSnapshot,
        cancelNewSnapshot,
        cancelRestoreSnapshot,
        cancelDeleteSnapshot,
    } = snapshots;
    return (
        <>
            <SnapshotNameDialog
                open={showSnapshotNameDialog}
                onConfirm={handleConfirmNewSnapshot}
                onCancel={cancelNewSnapshot}
            />
            <ConfirmDialog
                open={snapshotToRestore !== null}
                message={t("dialogs.confirmRestoreSnapshot", {
                    name: snapshotToRestore?.label || snapshotToRestore?.fileName,
                })}
                onConfirm={handleConfirmRestoreSnapshot}
                onCancel={cancelRestoreSnapshot}
                confirmLabel={t("snapshots.buttons.restoreConfirm")}
                checkboxLabel={t("snapshots.removeExtra")}
                checkboxHint={t("snapshots.removeExtraHint")}
                checkboxChecked={restoreCleanup}
                onCheckboxChange={setRestoreCleanup}
            />
            <ConfirmDialog
                open={snapshotToDelete !== null}
                message={t("dialogs.confirmDeleteSnapshot", {
                    name: snapshotToDelete?.label || snapshotToDelete?.fileName,
                })}
                onConfirm={handleConfirmDeleteSnapshot}
                onCancel={cancelDeleteSnapshot}
                confirmLabel={t("snapshots.buttons.deleteConfirm")}
                destructive={true}
            />
        </>
    );
}
