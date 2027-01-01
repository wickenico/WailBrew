import { useTranslation } from "react-i18next";
import type { Taps } from "../../hooks/useTaps";
import ConfirmDialog from "../ConfirmDialog";
import LogDialog from "../LogDialog";
import TapInputDialog from "../TapInputDialog";

interface TapDialogsProps {
    taps: Taps;
    /** Opens an installed package that blocks the untap. */
    onShowPackage: (name: string) => void;
}

/** Adding and removing repositories, with their logs and the repository details. */
export default function TapDialogs({ taps, onShowPackage }: TapDialogsProps) {
    const { t } = useTranslation();
    const {
        tapStatus,
        selectedRepository,
        showUntapConfirm,
        cancelUntap,
        handleUntapConfirmed,
        untapLogs,
        untapLogPackages,
        untapStatus,
        handleForceUntap,
        closeUntapLogs,
        showTapInput,
        closeTapInput,
        handleTapConfirmed,
        tapLogs,
        tappingRepository,
        closeTapLogs,
        infoRepository,
        repositoryInfoLogs,
        isRepositoryInfoRunning,
        closeRepositoryInfo,
    } = taps;
    return (
        <>
            <ConfirmDialog
                open={showUntapConfirm}
                message={t("dialogs.confirmUntap", { name: selectedRepository?.name })}
                onConfirm={handleUntapConfirmed}
                onCancel={cancelUntap}
                confirmLabel={t("buttons.yesUntap")}
                destructive={true}
                commandSpec={{
                    action: "untap",
                    targets: selectedRepository ? [selectedRepository.name] : [],
                }}
            />
            <LogDialog
                open={untapLogs !== null}
                title={
                    selectedRepository
                        ? t("dialogs.untapLogs", { name: selectedRepository.name })
                        : t("dialogs.untapLogs")
                }
                log={untapLogs}
                isRunning={untapStatus === undefined}
                status={untapStatus}
                clickablePackages={untapLogPackages}
                onPackageClick={(name) => {
                    closeUntapLogs();
                    onShowPackage(name);
                }}
                onClose={closeUntapLogs}
                destructiveAction={
                    untapStatus === "failed" && untapLogPackages.length > 0
                        ? { label: t("buttons.forceUntap"), onClick: handleForceUntap }
                        : undefined
                }
            >
                {untapStatus === "failed" && untapLogPackages.length > 0 && (
                    <p className="log-dialog-hint">{t("dialogs.untapBlockedHint")}</p>
                )}
            </LogDialog>
            <LogDialog
                open={tapLogs !== null}
                title={tappingRepository ? t("dialogs.tapLogs", { name: tappingRepository }) : t("dialogs.tapLogs")}
                log={tapLogs}
                isRunning={tapStatus === undefined}
                status={tapStatus}
                onClose={closeTapLogs}
            />
            <TapInputDialog open={showTapInput} onConfirm={handleTapConfirmed} onCancel={closeTapInput} />
            <LogDialog
                open={infoRepository !== null}
                title={t("dialogs.repositoryInfo", { name: infoRepository?.name || "" })}
                log={repositoryInfoLogs}
                status={null}
                onClose={closeRepositoryInfo}
                isRunning={isRepositoryInfoRunning}
            />
        </>
    );
}
