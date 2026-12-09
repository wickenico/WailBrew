import { useTranslation } from "react-i18next";

// Homebrew leaves packages from untrusted taps out of `brew formulae` and
// `brew casks`, so the catalog views explain why they are missing.
export default function UntrustedTapsBanner({ taps, onTrust }: { taps: string[]; onTrust: (tap: string) => void }) {
    const { t } = useTranslation();
    if (taps.length === 0) return null;

    return (
        <section className="brew-location-banner" role="status">
            <div className="brew-location-banner-text">
                <strong>{t("untrustedTaps.title")}</strong>
                <span>{t("untrustedTaps.message")}</span>
            </div>
            <div className="brew-location-banner-actions">
                {taps.map((tap) => (
                    <button key={tap} type="button" className="brew-location-switch-btn" onClick={() => onTrust(tap)}>
                        {t("buttons.trustRepository", { name: tap })}
                    </button>
                ))}
            </div>
        </section>
    );
}
