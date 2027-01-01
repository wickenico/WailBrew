import { Clock, Search, Trash2, X } from "lucide-react";
import type React from "react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { forgetSearch, loadSearchHistory, rememberSearch } from "../utils/searchHistory";
import { formatShortcut } from "../utils/shortcuts";

interface HeaderRowProps {
    title: string;
    actions?: ReactNode;
    searchQuery: string;
    onSearchChange: (value: string) => void;
    onClearSearch: () => void;
    placeholder?: string;
    /** How many rows the current search leaves. */
    resultCount?: number;
}

const HeaderRow: React.FC<HeaderRowProps> = ({
    title,
    actions,
    searchQuery,
    onSearchChange,
    onClearSearch,
    placeholder,
    resultCount,
}) => {
    const { t, i18n } = useTranslation();
    const searchInputRef = useRef<HTMLInputElement>(null);
    const [showHistory, setShowHistory] = useState<boolean>(false);
    const [searchHistory, setSearchHistory] = useState<string[]>([]);
    const containerRef = useRef<HTMLDivElement>(null);
    const shortcutKey = formatShortcut("F");

    const searchPlaceholder = placeholder || t("search.placeholder");

    // Recent searches are only offered while the field is empty; otherwise they would cover the results.
    const historyOpen = showHistory && !searchQuery && searchHistory.length > 0;

    const openHistory = () => {
        setSearchHistory(loadSearchHistory());
        setShowHistory(true);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        // Enter and Escape also confirm or cancel the composition of e.g. Chinese characters.
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
            rememberSearch(searchQuery);
        } else if (e.key === "Escape") {
            e.preventDefault();
            if (searchQuery) {
                onClearSearch();
                openHistory();
            } else {
                setShowHistory(false);
                searchInputRef.current?.blur();
            }
        } else if (e.key === "ArrowDown" && historyOpen) {
            e.preventDefault();
            // Focus first history item
            const firstItem = containerRef.current?.querySelector(".search-history-select") as HTMLElement;
            firstItem?.focus();
        }
    };

    // Handle selecting a history item
    const handleSelectHistory = (item: string) => {
        onSearchChange(item);
        rememberSearch(item);
        setShowHistory(false);
        searchInputRef.current?.focus();
    };

    // Handle removing a history item
    const handleRemoveHistory = (e: React.SyntheticEvent, item: string) => {
        e.stopPropagation(); // Prevent selecting the item
        e.preventDefault(); // Prevent any default behavior
        setSearchHistory(forgetSearch(item));
    };

    // Handle blur (with delay to allow clicking on history items)
    const handleBlur = (_e: React.FocusEvent) => {
        // Use setTimeout to allow click events on history items to fire
        setTimeout(() => {
            if (!containerRef.current?.contains(document.activeElement)) {
                setShowHistory(false);
            }
        }, 200);
    };

    // Global keyboard shortcut handler
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
            // Cmd+F, and Cmd+S from before; with Shift it opens the shortcuts dialog
            const key = event.key.toLowerCase();
            if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && (key === "f" || key === "s")) {
                event.preventDefault(); // Prevent browser's search bar and save dialog
                searchInputRef.current?.focus();
                searchInputRef.current?.select();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, []);

    // Close history when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setShowHistory(false);
            }
        };

        if (showHistory) {
            document.addEventListener("mousedown", handleClickOutside);
            return () => {
                document.removeEventListener("mousedown", handleClickOutside);
            };
        }
    }, [showHistory]);

    return (
        <div className="header-row header-row--search">
            <div className="header-title">
                <h3>{title}</h3>
            </div>
            <div className="header-tools">
                {actions && <div className="header-actions">{actions}</div>}
                {/* biome-ignore lint/a11y/noStaticElementInteractions: observe focus leaving the group, not an interactive wrapper */}
                <div className="search-container-wrapper" ref={containerRef} onBlur={handleBlur}>
                    <div className="search-container">
                        <span className="search-icon">
                            <Search size={16} />
                        </span>
                        <input
                            ref={searchInputRef}
                            type="text"
                            className="search-input"
                            placeholder={searchPlaceholder}
                            aria-label={searchPlaceholder}
                            value={searchQuery}
                            onChange={(e) => onSearchChange(e.target.value)}
                            onFocus={openHistory}
                            onKeyDown={handleKeyDown}
                        />
                        {!searchQuery && <span className="search-shortcut-hint">{shortcutKey}</span>}
                        {searchQuery && resultCount !== undefined && (
                            <span
                                className="search-result-count"
                                role="status"
                                title={t("search.results", { count: resultCount })}
                                aria-label={t("search.results", { count: resultCount })}
                            >
                                {resultCount.toLocaleString(i18n.language.replace("_", "-"))}
                            </span>
                        )}
                        {searchQuery && (
                            <button
                                type="button"
                                className="clear-icon"
                                onClick={onClearSearch}
                                title={t("search.clearSearch")}
                                aria-label={t("search.clearSearch")}
                            >
                                <X size={16} />
                            </button>
                        )}
                    </div>
                    {historyOpen && (
                        <div className="search-history-dropdown">
                            <div className="search-history-header">
                                <Clock size={14} />
                                <span>{t("search.recentSearches")}</span>
                            </div>
                            {searchHistory.map((item) => (
                                <div key={item} className="search-history-item">
                                    <button
                                        type="button"
                                        className="search-history-select"
                                        onClick={() => handleSelectHistory(item)}
                                        onKeyDown={(e) => {
                                            const row = e.currentTarget.parentElement;
                                            if (e.key === "ArrowDown") {
                                                e.preventDefault();
                                                row?.nextElementSibling
                                                    ?.querySelector<HTMLButtonElement>(".search-history-select")
                                                    ?.focus();
                                            } else if (e.key === "ArrowUp") {
                                                e.preventDefault();
                                                const previous =
                                                    row?.previousElementSibling?.querySelector<HTMLButtonElement>(
                                                        ".search-history-select",
                                                    );
                                                (previous ?? searchInputRef.current)?.focus();
                                            } else if (e.key === "Escape") {
                                                searchInputRef.current?.focus();
                                                setShowHistory(false);
                                            }
                                        }}
                                    >
                                        <Search size={14} />
                                        <span className="search-history-item-text">{item}</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="search-history-remove"
                                        onClick={(e) => {
                                            const row = e.currentTarget.parentElement;
                                            const next =
                                                row?.nextElementSibling?.querySelector<HTMLButtonElement>(
                                                    ".search-history-select",
                                                );
                                            const previous =
                                                row?.previousElementSibling?.querySelector<HTMLButtonElement>(
                                                    ".search-history-select",
                                                );
                                            (next ?? previous ?? searchInputRef.current)?.focus();
                                            handleRemoveHistory(e, item);
                                        }}
                                        title={t("search.removeFromHistory", { item })}
                                        aria-label={t("search.removeFromHistory", { item })}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default HeaderRow;
