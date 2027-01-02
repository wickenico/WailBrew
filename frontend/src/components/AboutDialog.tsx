import { Browser } from "@wailsio/runtime";
import type React from "react";
import { useRef } from "react";
import { Trans, useTranslation } from "react-i18next";
import appIcon from "../assets/images/appicon_256.png";
import { useModalA11y } from "../hooks/useModalA11y";
import { RELEASE_ANNOUNCEMENTS } from "../utils/announcements";

interface AboutDialogProps {
    open: boolean;
    onClose: () => void;
    appVersion: string;
    onPreviewAnnouncement?: (id: string) => void;
}

const AboutDialog: React.FC<AboutDialogProps> = ({ open, onClose, appVersion, onPreviewAnnouncement }) => {
    const { t } = useTranslation();
    const dialogRef = useRef<HTMLDivElement>(null);

    useModalA11y(open, onClose, dialogRef);

    const handleLinkClick = (url: string) => {
        Browser.OpenURL(url);
    };

    const projectLink = (url: string) => (
        // biome-ignore lint/a11y/useAnchorContent: Trans supplies the translated link text.
        <a
            className="clickable-link"
            href={url}
            onClick={(e) => {
                e.preventDefault();
                handleLinkClick(url);
            }}
        />
    );

    if (!open) return null;

    return (
        // biome-ignore lint/a11y/noStaticElementInteractions: backdrop click is a pointer convenience, keyboard users close the dialog with Escape (useModalA11y)
        <div
            className="about-overlay"
            role="presentation"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div
                className="about-dialog"
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="about-dialog-title"
                tabIndex={-1}
            >
                <div className="about-header">
                    <h2 id="about-dialog-title">{t("about.title")}</h2>
                </div>

                <div className="about-content">
                    <div className="about-app-section">
                        <h1>{t("about.appName")}</h1>
                        <p className="about-version">{appVersion && `v${appVersion}`}</p>

                        <div className="about-icon">
                            <img src={appIcon} alt="WailBrew" />
                        </div>

                        <div className="about-description">
                            <h3>{t("about.subtitle")}</h3>
                            <p>{t("about.createdBy")}</p>
                            <p>
                                <Trans
                                    i18nKey="about.developedWith"
                                    components={{ wails: projectLink("https://wails.io") }}
                                />
                            </p>
                        </div>

                        <div className="about-info">
                            <p>{t("about.description")}</p>
                        </div>

                        <div className="about-links">
                            <h4>{t("about.links")}</h4>
                            <ul>
                                <li>
                                    <a
                                        className="clickable-link"
                                        href={"https://wailbrew.app"}
                                        onClick={(e) => {
                                            e.preventDefault();
                                            handleLinkClick("https://wailbrew.app");
                                        }}
                                    >
                                        {t("about.wailbrewWebsite")}
                                    </a>
                                </li>
                                <li>
                                    <a
                                        className="clickable-link"
                                        href={"https://github.com/wickenico/WailBrew"}
                                        onClick={(e) => {
                                            e.preventDefault();
                                            handleLinkClick("https://github.com/wickenico/WailBrew");
                                        }}
                                    >
                                        {t("about.githubRepo")}
                                    </a>
                                </li>
                                <li>
                                    <a
                                        className="clickable-link"
                                        href={"https://brew.sh"}
                                        onClick={(e) => {
                                            e.preventDefault();
                                            handleLinkClick("https://brew.sh");
                                        }}
                                    >
                                        {t("about.homebrewWebsite")}
                                    </a>
                                </li>
                            </ul>
                        </div>

                        <div className="about-acknowledgments">
                            <h4>{t("about.acknowledgments")}</h4>
                            <p>
                                <Trans
                                    i18nKey="about.inspiredBy"
                                    components={{ cakebrew: projectLink("https://github.com/brunophilipe/Cakebrew") }}
                                />
                                <br />
                                {t("about.thanks")}
                            </p>
                        </div>

                        <div className="about-translations">
                            <h4>{t("about.translationTitle")}</h4>
                            <p>{t("about.translationThanks")}</p>
                            <p className="about-contributors">
                                egesucu, ultrazg, viniciusmi00, appleboy, moseoh, EliShteinman, jferdi24
                            </p>
                            <p style={{ marginTop: "12px" }}>
                                <a
                                    className="clickable-link"
                                    href={"https://github.com/wickenico/WailBrew/discussions/129"}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        handleLinkClick("https://github.com/wickenico/WailBrew/discussions/129");
                                    }}
                                >
                                    {t("about.improveTranslations")}
                                </a>
                            </p>
                        </div>

                        <div className="about-copyright">
                            <p>{t("about.copyright", { year: new Date().getFullYear() })}</p>
                        </div>
                    </div>
                </div>

                <div className="about-footer">
                    {import.meta.env.DEV &&
                        onPreviewAnnouncement &&
                        RELEASE_ANNOUNCEMENTS.map(({ id }) => (
                            <button
                                type="button"
                                className="btn btn-secondary"
                                key={id}
                                onClick={() => onPreviewAnnouncement(id)}
                            >
                                {t("announcements.preview")}: {id}
                            </button>
                        ))}
                    <button type="button" onClick={onClose} className="about-close-button">
                        {t("buttons.close")}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default AboutDialog;
