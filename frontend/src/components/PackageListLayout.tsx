import { LayoutGrid, List, Pin, RefreshCw, Star } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import HeaderRow from "./HeaderRow";

interface PackageListLayoutProps {
    title: string;
    /** Buttons next to the search field. */
    actions?: ReactNode;
    searchQuery: string;
    onSearchChange: (value: string) => void;
    /** Names the list in the search field, e.g. "Search Installed". */
    searchPlaceholder: string;
    /** How many rows the current search leaves. */
    resultCount: number;
    /** Filters between the header and the error messages. */
    toolbar?: ReactNode;
    /** Error messages, shown in order. */
    errors?: Array<string | null | undefined>;
    /** Banners below the errors. */
    notices?: ReactNode;
    /** The table, or an empty state. */
    content: ReactNode;
    /** The details panel and footer below the table. */
    infoFooter?: ReactNode;
}

/** Header, filters, errors, table and details footer shared by all package list views. */
export function PackageListLayout({
    title,
    actions,
    searchQuery,
    onSearchChange,
    searchPlaceholder,
    resultCount,
    toolbar,
    errors = [],
    notices,
    content,
    infoFooter,
}: PackageListLayoutProps) {
    return (
        <>
            <HeaderRow
                title={title}
                actions={actions}
                searchQuery={searchQuery}
                onSearchChange={onSearchChange}
                onClearSearch={() => onSearchChange("")}
                placeholder={searchPlaceholder}
                resultCount={resultCount}
            />
            {toolbar}
            {Array.from(new Set(errors)).map(
                (message) =>
                    message && (
                        <div key={message} className="result error" role="alert">
                            {message}
                        </div>
                    ),
            )}
            {notices}
            {content}
            {infoFooter}
        </>
    );
}

/** Keep related actions together, even when the toolbar wraps at small widths. */
export function PackageToolbarGroup({ children }: { children: ReactNode }) {
    return <div className="package-toolbar-group">{children}</div>;
}

interface ToggleButtonProps {
    active: boolean;
    onToggle: () => void;
}

export function FavoritesFilterButton({ active, onToggle }: ToggleButtonProps) {
    const { t } = useTranslation();
    return (
        <button
            type="button"
            className={`package-toolbar-button package-filter-button${active ? " active" : ""}`}
            onClick={onToggle}
            title={t("buttons.toggleFavoritesOnly")}
            aria-label={t("buttons.toggleFavoritesOnly")}
            aria-pressed={active}
        >
            <Star size={18} fill={active ? "currentColor" : "none"} />
        </button>
    );
}

export function PinnedFilterButton({ active, onToggle }: ToggleButtonProps) {
    const { t } = useTranslation();
    return (
        <button
            type="button"
            className={`package-toolbar-button package-filter-button${active ? " active" : ""}`}
            onClick={onToggle}
            title={t("buttons.togglePinnedOnly")}
            aria-label={t("buttons.togglePinnedOnly")}
            aria-pressed={active}
        >
            <Pin size={18} fill={active ? "currentColor" : "none"} />
        </button>
    );
}

interface PausedPackagesLinksProps {
    formulae: number;
    casks: number;
    onShow: (view: "installed" | "casks") => void;
}

/** Shows in the outdated list how many packages are pinned and so left out of it. */
export function PausedPackagesLinks({ formulae, casks, onShow }: PausedPackagesLinksProps) {
    const { t } = useTranslation();
    if (formulae + casks === 0) return null;
    return (
        <div className="paused-packages-links">
            {formulae > 0 && (
                <button type="button" className="installed-filter-pill" onClick={() => onShow("installed")}>
                    <Pin size={12} aria-hidden="true" />
                    {t("filters.pausedFormulae", { count: formulae })}
                </button>
            )}
            {casks > 0 && (
                <button type="button" className="installed-filter-pill" onClick={() => onShow("casks")}>
                    <Pin size={12} aria-hidden="true" />
                    {t("filters.pausedCasks", { count: casks })}
                </button>
            )}
        </div>
    );
}

export function RefreshButton({
    onClick,
    disabled,
    spinning,
}: {
    onClick: () => void;
    disabled?: boolean;
    spinning?: boolean;
}) {
    const { t } = useTranslation();
    return (
        <PackageToolbarGroup>
            <button
                type="button"
                className="package-toolbar-button refresh-button"
                onClick={onClick}
                disabled={disabled}
                title={t("buttons.refresh")}
                aria-label={t("buttons.refresh")}
                aria-busy={!!spinning || !!disabled}
            >
                <RefreshCw size={18} />
            </button>
        </PackageToolbarGroup>
    );
}

/** Presentation only: does not change the active view or its filters. */
export function PackageViewToggle({ cards, onChange }: { cards: boolean; onChange: (value: boolean) => void }) {
    const { t } = useTranslation();
    return (
        <div className="package-view-toggle">
            <button
                type="button"
                className="package-view-button"
                aria-pressed={!cards}
                title={t("buttons.listView")}
                aria-label={t("buttons.listView")}
                onClick={() => onChange(false)}
            >
                <List size={18} />
            </button>
            <button
                type="button"
                className="package-view-button"
                aria-pressed={cards}
                title={t("buttons.cardView")}
                aria-label={t("buttons.cardView")}
                onClick={() => onChange(true)}
            >
                <LayoutGrid size={18} />
            </button>
        </div>
    );
}
