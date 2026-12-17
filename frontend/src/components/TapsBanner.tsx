import { ChevronDown, ChevronUp, CircleX, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { RepositoryEntry } from "../types";

// Beyond this many taps the list collapses, so the banner never pushes the
// package list out of view (#658).
const COLLAPSED_LIMIT = 4;

// Whether the user minimised the banner to a single line. Remembered, so it
// stays out of the way until they choose to look at it again.
function readMinimised(key: string): boolean {
    try {
        return localStorage.getItem(key) === "1";
    } catch {
        return false;
    }
}

// Homebrew leaves packages from untrusted taps out of `brew formulae` and
// `brew casks`, so the catalog views explain why they are missing.
export function UntrustedTapsBanner({ taps, onTrust }: { taps: string[]; onTrust: (tap: string) => void }) {
    const { t } = useTranslation();
    return (
        <TapsBanner
            kind="untrustedTaps"
            taps={taps}
            action={(tap) => (
                <button
                    type="button"
                    className="untrusted-tap-trust"
                    onClick={() => onTrust(tap)}
                    title={t("buttons.trustRepository", { name: tap })}
                >
                    <ShieldCheck size={12} />
                    {t("buttons.trust")}
                </button>
            )}
        />
    );
}

export function MissingTapsBanner({
    taps,
    repositories,
    onUntap,
}: {
    taps: string[];
    repositories: RepositoryEntry[];
    onUntap: (repo: RepositoryEntry) => void;
}) {
    const { t } = useTranslation();
    return (
        <TapsBanner
            kind="missingTaps"
            taps={taps}
            action={(tap) => {
                const repo = repositories.find((entry) => entry.name === tap);
                if (!repo) return null;
                return (
                    <button
                        type="button"
                        className="repo-untrust-button"
                        onClick={() => onUntap(repo)}
                        aria-label={t("buttons.untap", { name: tap })}
                        title={t("buttons.untap", { name: tap })}
                    >
                        <CircleX size={12} />
                        {t("missingTaps.untap")}
                    </button>
                );
            }}
        />
    );
}

function TapsBanner({
    kind,
    taps,
    action,
}: {
    kind: "untrustedTaps" | "missingTaps";
    taps: string[];
    action: (tap: string) => ReactNode;
}) {
    const { t } = useTranslation();
    const key = `wailbrew.${kind}Banner.minimised`;
    const [expanded, setExpanded] = useState(false);
    const [minimised, setMinimised] = useState(() => readMinimised(key));
    if (taps.length === 0) return null;
    const icon =
        kind === "missingTaps" ? (
            <TriangleAlert size={16} className="warning-icon" />
        ) : (
            <ShieldAlert size={16} className="untrusted-taps-icon" />
        );

    const toggleMinimised = () => {
        const next = !minimised;
        setMinimised(next);
        try {
            localStorage.setItem(key, next ? "1" : "0");
        } catch {
            // Storage unavailable: the choice just lasts for this session.
        }
    };

    if (minimised) {
        return (
            <section
                className="brew-location-banner untrusted-taps-banner untrusted-taps-banner-minimised"
                role="status"
            >
                <div className="untrusted-taps-header">
                    {icon}
                    <span className="untrusted-taps-summary">{t(`${kind}.summary`, { count: taps.length })}</span>
                    <button
                        type="button"
                        className="untrusted-taps-minimise"
                        aria-expanded={false}
                        onClick={toggleMinimised}
                    >
                        <ChevronDown size={14} />
                        {t("untrustedTaps.expand")}
                    </button>
                </div>
            </section>
        );
    }

    const visible = expanded ? taps : taps.slice(0, COLLAPSED_LIMIT);
    const hiddenCount = taps.length - visible.length;

    return (
        <section className="brew-location-banner untrusted-taps-banner" role="status">
            <div className="untrusted-taps-header">
                {icon}
                <div className="brew-location-banner-text">
                    <strong>{t(`${kind}.title`)}</strong>
                    <span>{t(`${kind}.message`)}</span>
                </div>
                <button type="button" className="untrusted-taps-minimise" aria-expanded onClick={toggleMinimised}>
                    <ChevronUp size={14} />
                    {t("untrustedTaps.collapse")}
                </button>
            </div>
            <ul className="untrusted-taps-list">
                {visible.map((tap) => (
                    <li key={tap} className="untrusted-tap">
                        <span className="untrusted-tap-name" title={tap}>
                            {tap}
                        </span>
                        {action(tap)}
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
