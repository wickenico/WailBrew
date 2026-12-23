import type React from "react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { mapToSupportedLanguage } from "../i18n/languageUtils";
import "./LanguageSwitcher.css";

export const LANGUAGE_OPTIONS = {
    en: { symbol: "🇬🇧", nameKey: "language.english" },
    de: { symbol: "🇩🇪", nameKey: "language.german" },
    fr: { symbol: "🇫🇷", nameKey: "language.french" },
    tr: { symbol: "🇹🇷", nameKey: "language.turkish" },
    zhCN: { symbol: "🇨🇳", nameKey: "language.simplified_chinese" },
    zhTW: { symbol: "繁", nameKey: "language.traditional_chinese" },
    pt_BR: { symbol: "🇧🇷", nameKey: "language.brazilian_portuguese" },
    ru: { symbol: "🇷🇺", nameKey: "language.russian" },
    ko: { symbol: "🇰🇷", nameKey: "language.korean" },
    he: { symbol: "🇮🇱", nameKey: "language.hebrew" },
    es: { symbol: "🇪🇸", nameKey: "language.spanish" },
    it: { symbol: "🇮🇹", nameKey: "language.italian" },
} as const;

const LanguageSwitcher: React.FC = () => {
    const { t, i18n } = useTranslation();
    const currentLanguage = mapToSupportedLanguage(i18n.resolvedLanguage ?? i18n.language);
    const [isOpen, setIsOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const popupId = useId();
    const containerRef = useRef<HTMLFieldSetElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener("mousedown", handleClickOutside);
            return () => {
                document.removeEventListener("mousedown", handleClickOutside);
            };
        }
    }, [isOpen]);

    const changeLanguage = async (lng: string) => {
        const normalized = mapToSupportedLanguage(lng);
        setIsOpen(false);
        triggerRef.current?.focus();
        if (normalized === currentLanguage) return;
        try {
            await i18n.changeLanguage(normalized);
        } catch (error) {
            console.error("Failed to change frontend language:", error);
        }
    };

    return (
        <fieldset
            className="language-switcher"
            aria-label={t("language.switchLanguage")}
            ref={containerRef}
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
            }}
            onKeyDown={(event) => {
                if (event.key === "Escape" && isOpen) {
                    event.preventDefault();
                    event.stopPropagation();
                    setIsOpen(false);
                    triggerRef.current?.focus();
                }
            }}
            style={{ "--wails-draggable": "no-drag" } as React.CSSProperties}
        >
            <button
                type="button"
                className="titlebar-action-btn"
                onClick={() => setIsOpen((prev) => !prev)}
                title={t("language.switchLanguage")}
                aria-label={t("language.switchLanguage")}
                aria-expanded={isOpen}
                aria-controls={isOpen ? popupId : undefined}
                ref={triggerRef}
            >
                <span className="language-switcher-symbol" aria-hidden="true">
                    {LANGUAGE_OPTIONS[currentLanguage].symbol}
                </span>
            </button>
            {isOpen && (
                <div className="language-switcher-menu" id={popupId}>
                    {Object.entries(LANGUAGE_OPTIONS).map(([code, { symbol, nameKey }]) => (
                        <button
                            type="button"
                            key={code}
                            className={`language-switcher-option${code === currentLanguage ? " active" : ""}`}
                            aria-pressed={code === currentLanguage}
                            onClick={() => changeLanguage(code)}
                        >
                            <span className="language-switcher-symbol" aria-hidden="true">
                                {symbol}
                            </span>
                            <span>{t(nameKey)}</span>
                        </button>
                    ))}
                </div>
            )}
        </fieldset>
    );
};

export default LanguageSwitcher;
