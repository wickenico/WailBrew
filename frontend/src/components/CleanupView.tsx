import { HardDrive, PackageMinus, Sparkles } from "lucide-react";
import type React from "react";
import { useEffect, useEffectEvent } from "react";
import { useTranslation } from "react-i18next";
import "./CleanupView.css";

interface CleanupViewProps {
    cleanupLog: string;
    cleanupEstimate: string;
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
                        <button type="button" className="cleanup-btn" onClick={onRunDryRun}>
                            {t("buttons.runDryRun")}
                        </button>
                        <button type="button" className="cleanup-btn cleanup-btn-primary" onClick={onRunCleanup}>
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
                        <button type="button" className="cleanup-btn" onClick={onRunAutoremoveDryRun}>
                            {t("buttons.runDryRun")}
                        </button>
                        <button type="button" className="cleanup-btn cleanup-btn-primary" onClick={onRunAutoremove}>
                            {t("buttons.runAutoremove")}
                        </button>
                    </div>
                </section>
            </div>

            <div className="cleanup-log-wrap">
                <pre className="doctor-log cleanup-log">{cleanupLog || t("dialogs.noCleanupOutput")}</pre>
                {cleanupLog && (
                    <button type="button" className="cleanup-clear" onClick={onClearLog}>
                        {t("buttons.clearLog")}
                    </button>
                )}
            </div>
        </div>
    );
};

export default CleanupView;
