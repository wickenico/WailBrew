import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

// Beyond this many taps the list collapses, so the banner never pushes the
// package list out of view (#658).
const COLLAPSED_LIMIT = 4;

// Homebrew leaves packages from untrusted taps out of `brew formulae` and
// `brew casks`, so the catalog views explain why they are missing.
export default function UntrustedTapsBanner({ taps, onTrust }: { taps: string[]; onTrust: (tap: string) => void }) {
    const { t } = useTranslation();
    const [expanded, setExpanded] = useState(false);
    if (taps.length === 0) return null;

    const visible = expanded ? taps : taps.slice(0, COLLAPSED_LIMIT);
    const hiddenCount = taps.length - visible.length;

    return (
        <section className="brew-location-banner untrusted-taps-banner" role="status">
            <div className="brew-location-banner-text">
                <strong>{t("untrustedTaps.title")}</strong>
                <span>{t("untrustedTaps.message")}</span>
            </div>
            <ul className="untrusted-taps-list">
                {visible.map((tap) => (
                    <li key={tap} className="untrusted-tap">
                        <span className="untrusted-tap-name" title={tap}>
                            {tap}
                        </span>
                        <button
                            type="button"
                            className="untrusted-tap-trust"
                            onClick={() => onTrust(tap)}
                            title={t("buttons.trustRepository", { name: tap })}
                        >
                            <ShieldCheck size={14} />
                            {t("buttons.trust")}
                        </button>
                    </li>
                ))}
                {(hiddenCount > 0 || expanded) && taps.length > COLLAPSED_LIMIT && (
                    <li>
                        <button
                            type="button"
                            className="untrusted-taps-toggle"
                            aria-expanded={expanded}
                            onClick={() => setExpanded((value) => !value)}
                        >
                            {expanded
                                ? t("untrustedTaps.showLess")
                                : t("untrustedTaps.showMore", { count: hiddenCount })}
                        </button>
                    </li>
                )}
            </ul>
        </section>
    );
}
