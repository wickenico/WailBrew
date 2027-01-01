import { CancelRunningOperations } from "../../../bindings/WailBrew/app";
import type { BrewfileImport } from "../../hooks/useBrewfileImport";
import BrewfileImportDialog from "../BrewfileImportDialog";
import LogDialog from "../LogDialog";

interface BrewfileDialogsProps {
    brewfile: BrewfileImport;
}

/** Preview and log of a Brewfile import or snapshot restore. */
export default function BrewfileDialogs({ brewfile }: BrewfileDialogsProps) {
    const {
        brewfileStatus,
        brewfilePreview,
        brewfileCleanup,
        setBrewfileCleanup,
        brewfileLogs,
        brewfileLogTitle,
        brewfileLogOpen,
        isBrewfileImportRunning,
        handleConfirmBrewfileImport,
        handleCloseBrewfileLog,
        cancelBrewfilePreview,
    } = brewfile;
    return (
        <>
            <BrewfileImportDialog
                preview={brewfilePreview}
                cleanup={brewfileCleanup}
                onCleanupChange={setBrewfileCleanup}
                onConfirm={handleConfirmBrewfileImport}
                onCancel={cancelBrewfilePreview}
            />
            <LogDialog
                open={brewfileLogs !== null && brewfileLogOpen}
                title={brewfileLogTitle}
                log={brewfileLogs}
                isRunning={isBrewfileImportRunning}
                status={brewfileStatus}
                onCancel={() => CancelRunningOperations()}
                canHideWhileRunning
                onClose={handleCloseBrewfileLog}
            />
        </>
    );
}
