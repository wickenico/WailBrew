import { HardDrive, LoaderCircle, PackageMinus, Sparkles, Square } from "lucide-react";
import type React from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import type { OperationStatus } from "../utils/operationResult";
import "./CleanupView.css";

interface CleanupViewProps {
    cleanupLog: string;
    cleanupEstimate: string;
    isRunning: boolean;
    status?: OperationStatus;
    /** Stops the running command; the log then shows that it was cancelled. */
    onCancel: () => Promise<unknown>;
    onClearLog: () => void;
    onRunDryRun: () => void;
    onRunCleanup: () => void;
    onRunAutoremoveDryRun: () => void;
    onRunAutoremove: () => void;
    onCheckEstimate: () => void;
}

const CleanupView: React.FC<CleanupViewProps> = ({
    cleanupLog,
    cleanupEstimate,
    isRunning,
    status,
    onCancel,
    onClearLog,
    onRunDryRun,
    onRunCleanup,
    onRunAutoremoveDryRun,
    onRunAutoremove,
    onCheckEstimate,
}) => {
    const { t } = useTranslation();

    const checkEstimate = useEffectEvent(onCheckEstimate);
    // Check estimate when component mounts
    useEffect(() => {
        checkEstimate();
    }, []);

    const logRef = useRef<HTMLPreElement>(null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: new output scrolls the same element.
    useEffect(() => {
        if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
    }, [cleanupLog]);

    const [stopping, setStopping] = useState(false);
    useEffect(() => {
        if (!isRunning) setStopping(false);
    }, [isRunning]);

    const handleStop = async () => {
        setStopping(true);
        try {
            await onCancel();
        } catch (error) {
            console.error("Failed to stop operation:", error);
            setStopping(false);
            toast.error(t("logDialog.cancelFailed"));
        }
    };

    const hasEstimate = !!cleanupEstimate && cleanupEstimate !== "0B";
    const displaySize = hasEstimate ? cleanupEstimate : "0 MB";

    return (
        <div className="cleanup-view">
            <div className="header-row cleanup-header">
                <div className="header-title">
                    <h3>{t("headers.homebrewCleanup")}</h3>
                </div>
                <span className={`cleanup-estimate${hasEstimate ? " has-space" : ""}`}>
                    <HardDrive size={15} aria-hidden="true" />
                    {t("cleanup.spaceToFree", { size: displaySize })}
                </span>
            </div>

            <div className="cleanup-cards">
                <section className="cleanup-card" aria-labelledby="cleanup-card-cleanup">
                    <div className="cleanup-card-head">
                        <span className="cleanup-card-icon" aria-hidden="true">
                            <Sparkles size={18} />
                        </span>
                        <h4 id="cleanup-card-cleanup">{t("sidebar.cleanup")}</h4>
                    </div>
                    <p className="cleanup-card-text">{t("footers.cleanup")}</p>
                    <div className="cleanup-card-actions">
                        <button type="button" className="cleanup-btn" disabled={isRunning} onClick={onRunDryRun}>
                            {t("buttons.runDryRun")}
                        </button>
                        <button
                            type="button"
                            className="cleanup-btn cleanup-btn-primary"
                            disabled={isRunning}
                            onClick={onRunCleanup}
                        >
                            {t("buttons.runCleanup")}
                        </button>
                    </div>
                </section>

                <section className="cleanup-card" aria-labelledby="cleanup-card-autoremove">
                    <div className="cleanup-card-head">
                        <span className="cleanup-card-icon" aria-hidden="true">
                            <PackageMinus size={18} />
                        </span>
                        <h4 id="cleanup-card-autoremove">{t("buttons.runAutoremove")}</h4>
                    </div>
                    <p className="cleanup-card-text">{t("footers.autoremove")}</p>
                    <div className="cleanup-card-actions">
                        <button
                            type="button"
                            className="cleanup-btn"
                            disabled={isRunning}
                            onClick={onRunAutoremoveDryRun}
                        >
                            {t("buttons.runDryRun")}
                        </button>
                        <button
                            type="button"
                            className="cleanup-btn cleanup-btn-primary"
                            disabled={isRunning}
                            onClick={onRunAutoremove}
                        >
                            {t("buttons.runAutoremove")}
                        </button>
                    </div>
                </section>
            </div>

            <div className="cleanup-log-wrap">
                <pre className="doctor-log cleanup-log" ref={logRef}>
                    {cleanupLog || t("dialogs.noCleanupOutput")}
                </pre>
                {(isRunning || cleanupLog) && (
                    <div className="cleanup-log-bar">
                        {(isRunning || status) && (
                            <span
                                role="status"
                                className={`log-dialog-badge ${isRunning ? (stopping ? "stopping" : "running") : status}`}
                            >
                                {isRunning && <LoaderCircle className="spin" size={14} aria-hidden="true" />}
                                {t(`logDialog.${isRunning ? (stopping ? "cancelling" : "running") : status}`)}
                            </span>
                        )}
                        {isRunning ? (
                            <button type="button" className="cleanup-clear" disabled={stopping} onClick={handleStop}>
                                <Square size={12} aria-hidden="true" />
                                {t("logDialog.cancel")}
                            </button>
                        ) : (
                            <button type="button" className="cleanup-clear" onClick={onClearLog}>
                                {t("buttons.clearLog")}
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default CleanupView;
