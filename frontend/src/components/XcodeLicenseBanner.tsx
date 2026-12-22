import { useTranslation } from "react-i18next";
import { XCODE_LICENSE_COMMAND } from "../utils/xcodeLicense";
import ClipboardButton from "./ClipboardButton";

export default function XcodeLicenseBanner({ onRetry, loading }: { onRetry: () => void; loading: boolean }) {
    const { t } = useTranslation();

    return (
        <section className="brew-location-banner xcode-license-banner" role="alert">
            <div className="brew-location-banner-text">
                <strong>{t("xcodeLicense.title")}</strong>
                <span>{t("xcodeLicense.message")}</span>
                <div className="confirm-command-row">
                    <code className="confirm-command-text" dir="ltr">
                        {XCODE_LICENSE_COMMAND}
                    </code>
                    <ClipboardButton
                        value={XCODE_LICENSE_COMMAND}
                        className="confirm-command-copy"
                        label={t("dialogs.copyCommand")}
                        successLabel={t("dialogs.commandCopied")}
                        size={16}
                    />
                </div>
                <span>{t("xcodeLicense.retryHint")}</span>
            </div>
            <div className="brew-location-banner-actions">
                <button type="button" className="brew-location-switch-btn" onClick={onRetry} disabled={loading}>
                    {t("xcodeLicense.retry")}
                </button>
            </div>
        </section>
    );
}
