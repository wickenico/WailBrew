import { AlertTriangle, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { UpdateWarning } from "../hooks/useUpdateWarning";

/**
 * Shown when `brew update` failed: the update list may be incomplete. Names the
 * taps Homebrew could not reach and offers to remove them.
 */
export default function UpdateWarningBanner({
    warning,
    onUntap,
}: {
    warning: UpdateWarning | null;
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
                            <button
                                type="button"
                                className="untrusted-tap-trust"
                                onClick={() => onUntap(tap)}
                                title={t("buttons.untapRepository", { name: tap })}
                            >
                                <Trash2 size={12} />
                                {t("updateWarning.untap")}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
