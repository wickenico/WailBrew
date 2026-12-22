import { Browser } from "@wailsio/runtime";
import { ArrowRight, BookOpen, ChevronDown, ExternalLink, Heart, Home, MessageCircle, Star } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GetLandingTab, SetLandingTab } from "../../bindings/WailBrew/app";
import appIcon from "../assets/images/appicon_256.png";
import { useModalA11y } from "../hooks/useModalA11y";
import type { Announcement } from "../utils/announcements";
import { isLandingTab, LANDING_TABS, type LandingTab } from "../utils/landingTabs";
import "./AnnouncementDialog.css";

interface AnnouncementDialogProps {
    announcement: Announcement;
    isPreview: boolean;
    onClose: () => void;
    onNavigate: (tab: LandingTab) => void;
}

const linkIcons = {
    notes: BookOpen,
    star: Star,
    community: MessageCircle,
    heart: Heart,
};

const bursts = [
    { id: "gold", x: 22, y: 38, delay: 140, radius: 49, colors: ["#ffd183", "#ffae6a", "#ffe4a8"] },
    { id: "blue", x: 78, y: 28, delay: 340, radius: 54, colors: ["#55c8fa", "#8ddcff", "#a5b4fc"] },
    { id: "rose", x: 84, y: 70, delay: 650, radius: 34, colors: ["#f3a5cc", "#fcc78b", "#d0b1fa"] },
] as const;

/** Small, decorative bursts. CSS animates them once and disables them for reduced motion. */
function AnnouncementFireworks() {
    return (
        <div className="announcement-fireworks" aria-hidden="true">
            {bursts.map((burst) => (
                <div
                    key={burst.id}
                    className="announcement-burst"
                    style={
                        {
                            left: `${burst.x}%`,
                            top: `${burst.y}%`,
                            "--burst-delay": `${burst.delay}ms`,
                            "--burst-color": burst.colors[0],
                        } as CSSProperties
                    }
                >
                    {Array.from({ length: 10 }, (_, index) => {
                        const angle = (index / 10) * Math.PI * 2 + 0.19;
                        const radius = burst.radius * (index % 2 === 0 ? 1 : 0.72);
                        return {
                            id: `${burst.id}-${index}`,
                            x: Math.cos(angle) * radius,
                            y: Math.sin(angle) * radius,
                            color: burst.colors[index % burst.colors.length],
                            angle,
                        };
                    }).map((particle) => (
                        <span
                            className="announcement-particle"
                            key={particle.id}
                            style={
                                {
                                    "--particle-x": `${particle.x}px`,
                                    "--particle-y": `${particle.y}px`,
                                    "--particle-angle": `${particle.angle + Math.PI / 2}rad`,
                                    "--particle-color": particle.color,
                                } as CSSProperties
                            }
                        />
                    ))}
                </div>
            ))}
        </div>
    );
}

/** Reusable release/news dialog. Only announcements that request it offer a start-view setting. */
export default function AnnouncementDialog({ announcement, isPreview, onClose, onNavigate }: AnnouncementDialogProps) {
    const { t } = useTranslation();
    const dialogRef = useRef<HTMLDivElement>(null);
    const [savedTab, setSavedTab] = useState<LandingTab | null>(null);
    const [selectedTab, setSelectedTab] = useState<LandingTab | null>(null);
    const [loadingTab, setLoadingTab] = useState(Boolean(announcement.offerLandingTab));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<"load" | "save" | null>(null);

    useEffect(() => {
        if (!announcement.offerLandingTab) return;
        let cancelled = false;
        GetLandingTab()
            .then((value) => {
                if (cancelled) return;
                const tab = isLandingTab(value) ? value : "installed";
                setSavedTab(tab);
                setSelectedTab(tab);
            })
            .catch(() => {
                if (!cancelled) setError("load");
            })
            .finally(() => {
                if (!cancelled) setLoadingTab(false);
            });
        return () => {
            cancelled = true;
        };
    }, [announcement.offerLandingTab]);

    const close = () => {
        if (!saving) onClose();
    };
    useModalA11y(true, close, dialogRef);

    const acknowledge = async () => {
        if (saving || loadingTab) return;
        if (!announcement.offerLandingTab || !selectedTab) {
            onClose();
            return;
        }
        if (selectedTab === savedTab || isPreview) {
            onNavigate(selectedTab);
            onClose();
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await SetLandingTab(selectedTab);
            onNavigate(selectedTab);
            onClose();
        } catch {
            // Keep the dialog and pending selection intact if config persistence fails.
            setError("save");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="about-overlay announcement-overlay">
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="announcement-title"
                aria-describedby="announcement-description"
                tabIndex={-1}
                className={`about-dialog announcement-dialog${announcement.celebration ? " announcement-celebratory" : ""}`}
            >
                <div className="announcement-content">
                    <header className="announcement-hero">
                        {isPreview && <span className="announcement-preview">{t("announcements.preview")}</span>}
                        <div className="announcement-icon-stage">
                            {announcement.celebration === "fireworks" && <AnnouncementFireworks />}
                            <img className="announcement-icon" src={appIcon} alt="" width={92} height={92} />
                        </div>
                        <h2 id="announcement-title">{t(announcement.titleKey)}</h2>
                        <p id="announcement-description">{t(announcement.descriptionKey)}</p>
                    </header>
                    <div className="announcement-body">
                        {announcement.offerLandingTab && (
                            <section className="announcement-settings" aria-labelledby="announcement-settings-title">
                                <div className="announcement-setting-heading">
                                    <span className="announcement-setting-icon">
                                        <Home size={21} aria-hidden="true" />
                                    </span>
                                    <div>
                                        <h3 id="announcement-settings-title">{t("settings.landingTab.title")}</h3>
                                        <p>{t("settings.landingTab.description")}</p>
                                    </div>
                                </div>
                                <div className="announcement-landing-field">
                                    <label htmlFor="announcement-landing-tab">{t("settings.landingTab.label")}</label>
                                    <div className="announcement-select-control">
                                        <select
                                            id="announcement-landing-tab"
                                            value={selectedTab ?? ""}
                                            disabled={loadingTab || saving || savedTab === null}
                                            onChange={(event) => {
                                                if (isLandingTab(event.target.value))
                                                    setSelectedTab(event.target.value);
                                            }}
                                        >
                                            {selectedTab === null && (
                                                <option value="">{loadingTab ? t("settings.loading") : "—"}</option>
                                            )}
                                            {LANDING_TABS.map(({ id, labelKey }) => (
                                                <option value={id} key={id}>
                                                    {t(labelKey)}
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown
                                            className="announcement-select-chevron"
                                            size={16}
                                            aria-hidden="true"
                                        />
                                    </div>
                                </div>
                                {error && (
                                    <p className="announcement-error" role="alert">
                                        {t(
                                            error === "load"
                                                ? "announcements.loadError"
                                                : "settings.errors.failedToSetLandingTab",
                                        )}
                                    </p>
                                )}
                            </section>
                        )}

                        {announcement.links && (
                            <div className="announcement-links">
                                {announcement.links.map(({ url, labelKey, icon }) => {
                                    const Icon = linkIcons[icon];
                                    return (
                                        <a
                                            href={url}
                                            key={url}
                                            onClick={(event) => {
                                                event.preventDefault();
                                                Browser.OpenURL(url);
                                            }}
                                        >
                                            <span className={`announcement-link-icon announcement-link-${icon}`}>
                                                <Icon size={17} aria-hidden="true" />
                                            </span>
                                            <span className="announcement-link-label">{t(labelKey)}</span>
                                            <ExternalLink
                                                className="announcement-external-icon"
                                                size={12}
                                                aria-hidden="true"
                                            />
                                        </a>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
                <div className="about-footer announcement-footer">
                    {announcement.offerLandingTab && (
                        <button type="button" className="btn btn-secondary" disabled={saving} onClick={close}>
                            {t("announcements.keepSettings")}
                        </button>
                    )}
                    <button
                        type="button"
                        className="btn btn-primary"
                        disabled={saving || loadingTab}
                        onClick={() => void acknowledge()}
                    >
                        {saving ? t("announcements.saving") : t("announcements.continue")}
                        {!saving && <ArrowRight size={17} aria-hidden="true" />}
                    </button>
                </div>
            </div>
        </div>
    );
}
