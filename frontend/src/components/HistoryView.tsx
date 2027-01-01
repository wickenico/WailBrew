import { ArrowUp, ChevronRight, CircleX, Layers, Plus, Trash2, X } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { ClearHistory, GetHistory } from "../../bindings/WailBrew/app";
import type { Change, Entry } from "../../bindings/WailBrew/backend/history/models";
import { toIntlLocale } from "../i18n/languageUtils";
import type { PackageEntry } from "../types";
import { errorMessage } from "../utils/errors";
import { onEvent } from "../utils/events";
import { filterHistory, groupByDay, HISTORY_KINDS, type HistoryKind } from "../utils/history";
import ConfirmDialog from "./ConfirmDialog";
import HeaderRow from "./HeaderRow";
import "./HistoryView.css";

/** Entries shown at first and added by "show more"; the whole history can be thousands. */
const PAGE_SIZE = 100;
const PREVIEW_NAMES = 4;

const ICONS = {
    installed: <Plus size={16} />,
    updated: <ArrowUp size={16} />,
    removed: <Trash2 size={16} />,
};

interface HistoryViewProps {
    onShowInfo: (pkg: PackageEntry) => void;
    onClose: () => void;
}

const versionText = ({ from, to }: Change) => [from, to].filter(Boolean).join(" → ");

/** What was installed, updated and removed, by WailBrew or outside of it. */
export default function HistoryView({ onShowInfo, onClose }: HistoryViewProps) {
    const { t, i18n } = useTranslation();
    const locale = toIntlLocale(i18n.resolvedLanguage ?? i18n.language);
    const [entries, setEntries] = useState<Entry[] | null>(null);
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [kind, setKind] = useState<HistoryKind | null>(null);
    const [outsideOnly, setOutsideOnly] = useState(false);
    const [limit, setLimit] = useState(PAGE_SIZE);
    const [confirmClear, setConfirmClear] = useState(false);

    const load = useEffectEvent(async () => {
        try {
            setEntries((await GetHistory()) ?? []);
            setError("");
        } catch (e) {
            setError(errorMessage(e));
        }
    });
    useEffect(() => {
        void load();
        return onEvent("historyChanged", () => void load());
    }, []);

    useEffect(() => {
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || event.repeat || event.defaultPrevented) return;
            // Dialogs handle Escape themselves.
            if (document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden])')) return;
            event.preventDefault();
            onClose();
        };
        window.addEventListener("keydown", handleEscape);
        return () => window.removeEventListener("keydown", handleEscape);
    }, [onClose]);

    const clear = async () => {
        setConfirmClear(false);
        try {
            await ClearHistory();
            setEntries([]);
        } catch (e) {
            setError(errorMessage(e));
        }
    };

    const filtering = Boolean(query.trim() || kind || outsideOnly);
    const matches = filterHistory(entries ?? [], { query, kind, outsideOnly });

    return (
        <div className="history-view">
            <HeaderRow
                title={t("history.title")}
                searchQuery={query}
                onSearchChange={setQuery}
                onClearSearch={() => setQuery("")}
                resultCount={matches.length}
                actions={
                    <button
                        type="button"
                        className="doctor-button"
                        onClick={() => setConfirmClear(true)}
                        disabled={!entries?.length}
                    >
                        <Trash2 size={14} />
                        {t("history.clear")}
                    </button>
                }
            />
            <div className="history-toolbar">
                <div className="installed-filter-pills-row">
                    {HISTORY_KINDS.map((id) => (
                        <button
                            key={id}
                            type="button"
                            className={`installed-filter-pill ${kind === id ? "active" : ""}`}
                            aria-pressed={kind === id}
                            onClick={() => setKind(kind === id ? null : id)}
                        >
                            {t(`history.${id}`)}
                        </button>
                    ))}
                    <button
                        type="button"
                        className={`installed-filter-pill ${outsideOnly ? "active" : ""}`}
                        aria-pressed={outsideOnly}
                        onClick={() => setOutsideOnly(!outsideOnly)}
                    >
                        {t("history.outside")}
                    </button>
                </div>
                <button
                    type="button"
                    className="settings-close-button"
                    onClick={onClose}
                    aria-label={t("buttons.close")}
                    aria-keyshortcuts="Escape"
                    title={`${t("buttons.close")} (Esc)`}
                >
                    <X size={18} />
                </button>
            </div>
            {error && (
                <div className="result error" role="alert">
                    {error}
                </div>
            )}
            <div className="history-list">
                {entries && !error && matches.length === 0 && (
                    <div className="result">{t(filtering ? "table.noResults" : "history.empty")}</div>
                )}
                {groupByDay(matches.slice(0, limit), locale).map(({ day, entries: ofDay }) => (
                    <section key={day} className="settings-group history-day">
                        <h3 className="settings-group-title">{day}</h3>
                        <ul className="settings-group-rows">
                            {ofDay.map(({ entry, key }) => (
                                <HistoryEntry
                                    key={key}
                                    entry={entry}
                                    locale={locale}
                                    expanded={filtering}
                                    onShowInfo={onShowInfo}
                                />
                            ))}
                        </ul>
                    </section>
                ))}
                {matches.length > limit && (
                    <button
                        type="button"
                        className="doctor-button history-more"
                        onClick={() => setLimit(limit + PAGE_SIZE)}
                    >
                        {t("history.showMore")}
                    </button>
                )}
            </div>
            <ConfirmDialog
                open={confirmClear}
                message={t("history.confirmClear")}
                confirmLabel={t("history.clear")}
                onConfirm={() => void clear()}
                onCancel={() => setConfirmClear(false)}
                destructive
            />
        </div>
    );
}

interface HistoryEntryProps {
    entry: Entry;
    locale: string;
    /** Shows the packages of a large operation without a click, e.g. while searching. */
    expanded: boolean;
    onShowInfo: (pkg: PackageEntry) => void;
}

function HistoryEntry({ entry, locale, expanded, onShowInfo }: HistoryEntryProps) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const { changes } = entry;
    const time = new Date(entry.time).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
    const when = (
        <span className="history-when">
            {entry.outside && <span className="history-outside">{t("history.outside")}</span>}
            {/* Nobody knows when it happened, only when WailBrew saw it. */}
            <time dateTime={entry.time}>{entry.outside ? t("history.noticedAt", { time }) : time}</time>
        </span>
    );

    const packageRow = (change: Change, end: ReactNode) => (
        <>
            <span className={`history-icon ${change.action}`} aria-hidden="true">
                {ICONS[change.action as keyof typeof ICONS]}
            </span>
            <span className="history-text">
                <button
                    type="button"
                    className="history-name"
                    title={t("buttons.showInfo", { name: change.name })}
                    onClick={() =>
                        onShowInfo({
                            name: change.name,
                            isCask: change.isCask,
                            installedVersion: change.to ?? "",
                            isInstalled: change.action !== "removed",
                        })
                    }
                >
                    {change.name}
                </button>
                <span className="history-detail">
                    {t(`history.${change.action}`)} · {versionText(change)}
                </span>
            </span>
            {end}
        </>
    );

    if (entry.error) {
        return (
            <li className="history-row">
                <span className="history-icon failed" aria-hidden="true">
                    <CircleX size={16} />
                </span>
                <span className="history-text">
                    <span className="history-error">{entry.error}</span>
                </span>
                {when}
            </li>
        );
    }
    if (changes.length === 1) return <li className="history-row">{packageRow(changes[0], when)}</li>;

    const names = changes.slice(0, PREVIEW_NAMES).map((change) => change.name);
    if (changes.length > names.length) names.push(t("toast.andMore", { count: changes.length - names.length }));
    const isOpen = open || expanded;
    return (
        <li>
            <button
                type="button"
                className="history-row history-group"
                aria-expanded={isOpen}
                disabled={expanded}
                onClick={() => setOpen(!open)}
            >
                <span className="history-icon" aria-hidden="true">
                    <Layers size={16} />
                </span>
                <span className="history-text">
                    <span>{t("history.packages", { count: changes.length })}</span>
                    <span className="history-detail">{names.join(", ")}</span>
                </span>
                {when}
                <ChevronRight className={`settings-card-chevron ${isOpen ? "rotated" : ""}`} size={18} />
            </button>
            {isOpen && (
                <ul className="history-packages">
                    {changes.map((change) => (
                        <li key={`${change.isCask}:${change.name}`} className="history-row">
                            {packageRow(change, null)}
                        </li>
                    ))}
                </ul>
            )}
        </li>
    );
}
