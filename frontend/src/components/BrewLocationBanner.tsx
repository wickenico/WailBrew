import { Browser } from "@wailsio/runtime";
import { useTranslation } from "react-i18next";
import type { BrewLocation } from "../hooks/useBrewLocation";

interface BrewLocationBannerProps {
    location: BrewLocation;
    onRetry: () => Promise<void>;
}

/** Explains that Homebrew is missing, or offers to switch to the one found elsewhere. */
export default function BrewLocationBanner({ location, onRetry }: BrewLocationBannerProps) {
    const { t } = useTranslation();
    const {
        brewLocationSuggestion,
        brewNotInstalled,
        switchingBrewPath,
        handleSwitchBrewPath,
        dismissBrewLocationSuggestion,
    } = location;
    return (
        <>
            {brewNotInstalled && !brewLocationSuggestion && (
                <section className="brew-location-banner" role="alert">
                    <div className="brew-location-banner-text">
                        <strong>{t("brewLocation.notInstalledTitle")}</strong>
                        <span>{t("brewLocation.notInstalledMessage")}</span>
                    </div>
                    <div className="brew-location-banner-actions">
                        <button
                            type="button"
                            className="brew-location-switch-btn"
                            onClick={() => Browser.OpenURL("https://brew.sh")}
                        >
                            {t("brewLocation.openBrewSh")}
                        </button>
                        <button type="button" className="brew-location-dismiss-btn" onClick={() => void onRetry()}>
                            {t("brewLocation.retry")}
                        </button>
                    </div>
                </section>
            )}
            {brewLocationSuggestion && (
                <div className="brew-location-banner">
                    <div className="brew-location-banner-text">
                        <strong>{t("brewLocation.title")}</strong>
                        <span>
                            {t("brewLocation.message", {
                                current: brewLocationSuggestion.current,
                                suggested: brewLocationSuggestion.suggested,
                            })}
                        </span>
                    </div>
                    <div className="brew-location-banner-actions">
                        <button
                            type="button"
                            className="brew-location-switch-btn"
                            onClick={handleSwitchBrewPath}
                            disabled={switchingBrewPath}
                        >
                            {switchingBrewPath ? t("brewLocation.switching") : t("brewLocation.switch")}
                        </button>
                        <button
                            type="button"
                            className="brew-location-dismiss-btn"
                            onClick={dismissBrewLocationSuggestion}
                            disabled={switchingBrewPath}
                        >
                            {t("brewLocation.dismiss")}
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}
