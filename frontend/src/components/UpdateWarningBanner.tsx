import { AlertTriangle, PartyPopper, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { UpdateCheckStatus, UpdateWarning } from "../hooks/useUpdateWarning";

/**
 * Shown when `brew update` failed: the update list may be incomplete. Names the
 * taps Homebrew could not reach and offers to remove them.
 */
export default function UpdateWarningBanner({
    warning,
    onUntap,
    repositories,
    onRetry,
    onManage,
}: {
    warning: UpdateWarning | null | undefined;
    repositories: { name: string }[];
    onRetry: () => void;
    onManage: () => void;
    onUntap: (tap: string) => void;
}) {
    const { t } = useTranslation();
    if (!warning) return null;

    return (
        <section className="brew-location-banner update-warning-banner" role="status">
            <div className="untrusted-taps-header">
                <AlertTriangle size={16} className="untrusted-taps-icon" />
                <div className="brew-location-banner-text">
                    <strong>{t("updateWarning.title")}</strong>
                    <span>{t("updateWarning.message")}</span>
                    {warning.brokenTaps.length === 0 && warning.message && (
                        <span className="update-warning-detail">{warning.message}</span>
                    )}
                </div>
            </div>
            {warning.brokenTaps.length > 0 && (
                <ul className="untrusted-taps-list">
                    {warning.brokenTaps.map((tap) => (
                        <li key={tap} className="untrusted-tap">
                            <span className="untrusted-tap-name" title={tap}>
                                {t("updateWarning.unreachableTap", { name: tap })}
                            </span>
                            {repositories.some((repo) => repo.name === tap) && (
                                <button
                                    type="button"
                                    className="update-warning-action"
                                    onClick={() => onUntap(tap)}
                                    title={t("buttons.untap", { name: tap })}
                                >
                                    <Trash2 size={12} />
                                    {t("updateWarning.untap")}
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            <div className="update-warning-actions">
                <button type="button" className="update-warning-action" onClick={onRetry}>
                    {t("brewLocation.retry")}
                </button>
                <button type="button" className="update-warning-action" onClick={onManage}>
                    {t("sidebar.repositories")}
                </button>
            </div>
        </section>
    );
}

/** Only an explicit success can give the all-clear, regardless of event order. */
export function OutdatedEmptyState({ status }: { status: UpdateCheckStatus }) {
    const { t } = useTranslation();
    if (status === "pending") {
        return (
            <div className="all-up-to-date" role="status">
                {t("backgroundCheck.checkingNow")}
            </div>
        );
    }
    const complete = status === "complete";
    return (
        <div className="all-up-to-date" role="status">
            {complete ? (
                <PartyPopper size={48} strokeWidth={1.5} />
            ) : (
                <AlertTriangle size={48} strokeWidth={1.5} style={{ color: "#f59e0b" }} />
            )}
            <p>{t(complete ? "table.allUpToDate" : "table.updateCheckIncomplete")}</p>
        </div>
    );
}
