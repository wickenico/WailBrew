import { ArrowDown, ArrowUp, CircleCheckBig, CircleX, Info, ShieldAlert, ShieldCheck } from "lucide-react";
import type React from "react";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useColumnResize } from "../hooks/useColumnResize";
import type { RepositoryEntry } from "../types";
import { compareSortValues, getFieldValue, toSortValue } from "../utils/tableSort";

interface RepositoryTableProps {
    repositories: RepositoryEntry[];
    selectedRepository: RepositoryEntry | null;
    loading: boolean;
    onSelect: (repo: RepositoryEntry) => void;
    onUntap?: (repo: RepositoryEntry) => void;
    onShowInfo?: (repo: RepositoryEntry) => void;
    onTrust?: (repo: RepositoryEntry) => void;
    onUntrust?: (repo: RepositoryEntry) => void;
}

const RepositoryTable: React.FC<RepositoryTableProps> = ({
    repositories,
    selectedRepository,
    loading,
    onSelect,
    onUntap,
    onShowInfo,
    onTrust,
    onUntrust,
}) => {
    const { t } = useTranslation();
    const [sortKey, setSortKey] = useState<string | null>("name"); // Default sort by name
    const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
    // Starts at 0 (roving tabindex) so the table is Tab-reachable before any row is clicked.
    const [focusedRowIndex, setFocusedRowIndex] = useState<number>(0);
    const rowRefs = useRef<Map<number, HTMLTableRowElement>>(new Map());

    const columns = [
        { key: "name", label: t("tableColumns.name"), sortable: true },
        { key: "status", label: t("tableColumns.status"), sortable: false },
    ];

    if (onUntap || onShowInfo) {
        columns.push({ key: "actions", label: t("tableColumns.actions"), sortable: false });
    }

    const getColumnWidth = (key: string): string => {
        if (key === "name") return "auto";
        if (key === "status") return "280px";
        if (key === "actions") return "110px";
        return "auto";
    };

    // Column resizing (a border drag moves width between its two neighbours)
    const { columnWidths, handleResizeMouseDown, handleResizeKeyDown, suppressNextClickRef } = useColumnResize({
        columnKeys: columns.map((col) => col.key),
        getDefaultWidth: getColumnWidth,
    });

    // Handle arrow key navigation between rows
    const handleArrowKeyNavigation = (currentIndex: number, direction: "up" | "down") => {
        const newIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
        if (newIndex < 0 || newIndex >= sortedRepositories.length) return;

        setFocusedRowIndex(newIndex);
        const targetRow = rowRefs.current.get(newIndex);
        targetRow?.focus();
        targetRow?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };

    // Handle column header click for sorting
    const handleSort = (key: string, sortable: boolean = true) => {
        // Don't sort on non-sortable columns
        if (!sortable) return;
        // Ignore the synthetic click that follows a column-resize drag
        if (suppressNextClickRef.current) return;

        if (sortKey === key) {
            // Toggle direction if same column
            setSortDirection(sortDirection === "asc" ? "desc" : "asc");
        } else {
            // New column, default to ascending
            setSortKey(key);
            setSortDirection("asc");
        }
    };

    // Sort repositories based on current sort state
    const sortedRepositories = useMemo(() => {
        if (!sortKey) return repositories;

        return [...repositories].sort((a, b) => {
            const aValue = toSortValue(getFieldValue(a, sortKey));
            const bValue = toSortValue(getFieldValue(b, sortKey));

            return compareSortValues(aValue, bValue, sortDirection);
        });
    }, [repositories, sortKey, sortDirection]);

    const renderCellContent = (repo: RepositoryEntry, col: { key: string; label: string }) => {
        if (col.key === "actions") {
            return (
                <div className="action-buttons">
                    {onShowInfo && (
                        <button
                            type="button"
                            className="action-button info-button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onShowInfo(repo);
                            }}
                            title={t("buttons.showInfo", { name: repo.name })}
                        >
                            <Info size={20} />
                        </button>
                    )}
                    {onUntap && (
                        <button
                            type="button"
                            className="action-button uninstall-button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onUntap(repo);
                            }}
                            title={t("buttons.untap", { name: repo.name })}
                        >
                            <CircleX size={20} />
                        </button>
                    )}
                </div>
            );
        }
        if (col.key === "status") {
            return (
                <span className="repo-status">
                    <span className="repo-status-active">
                        <CircleCheckBig size={16} />
                        {t("repository.active")}
                    </span>
                    {repo.trusted === false && (
                        <>
                            <span className="repo-trust-badge untrusted" title={t("repository.untrustedHint")}>
                                <ShieldAlert size={14} />
                                {t("repository.untrusted")}
                            </span>
                            {onTrust && (
                                <button
                                    type="button"
                                    className="repo-trust-button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onTrust(repo);
                                    }}
                                    title={t("buttons.trustRepository", { name: repo.name })}
                                >
                                    {t("buttons.trust")}
                                </button>
                            )}
                        </>
                    )}
                    {repo.trusted === true && (
                        <span className="repo-trust-badge trusted" title={t("repository.trustedHint")}>
                            <ShieldCheck size={14} />
                            {t("repository.trusted")}
                        </span>
                    )}
                    {repo.trusted === true && onUntrust && (
                        <button
                            type="button"
                            className="repo-untrust-button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onUntrust(repo);
                            }}
                            title={t("buttons.revokeTrustRepository", { name: repo.name })}
                        >
                            {t("buttons.revokeTrust")}
                        </button>
                    )}
                </span>
            );
        }
        return getFieldValue(repo, col.key) as React.ReactNode;
    };

    return (
        <div className="table-container">
            {loading && (
                <div className="table-loading-overlay">
                    <div className="spinner"></div>
                    <div className="loading-text">{t("table.loadingRepositories")}</div>
                </div>
            )}
            {repositories.length > 0 && (
                <div className="table-split-wrapper">
                    <div className="table-scroll-x">
                        <table className="package-table">
                            <colgroup>
                                {columns.map((col) => (
                                    <col
                                        key={`col-${col.key}`}
                                        style={{ width: columnWidths[col.key] ?? getColumnWidth(col.key) }}
                                    />
                                ))}
                            </colgroup>
                            <thead>
                                <tr>
                                    {columns.map((col) => {
                                        const isSortable = col.sortable !== false && col.key !== "actions";
                                        const isCurrentSort = sortKey === col.key;

                                        return (
                                            <th
                                                key={col.key}
                                                onClick={() => handleSort(col.key, isSortable)}
                                                tabIndex={isSortable ? 0 : undefined}
                                                onKeyDown={
                                                    isSortable
                                                        ? (e) => {
                                                              if (e.key === "Enter" || e.key === " ") {
                                                                  e.preventDefault();
                                                                  handleSort(col.key, isSortable);
                                                              }
                                                          }
                                                        : undefined
                                                }
                                                aria-sort={
                                                    isSortable
                                                        ? isCurrentSort
                                                            ? sortDirection === "asc"
                                                                ? "ascending"
                                                                : "descending"
                                                            : "none"
                                                        : undefined
                                                }
                                                style={{
                                                    cursor: isSortable ? "pointer" : "default",
                                                    userSelect: "none",
                                                }}
                                            >
                                                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                                                    {col.label}
                                                    {isSortable && !isCurrentSort && (
                                                        <div style={{ opacity: 0.3 }}>
                                                            <ArrowUp size={14} />
                                                        </div>
                                                    )}
                                                    {isSortable && isCurrentSort && sortDirection === "asc" && (
                                                        <ArrowUp size={14} />
                                                    )}
                                                    {isSortable && isCurrentSort && sortDirection === "desc" && (
                                                        <ArrowDown size={14} />
                                                    )}
                                                </div>
                                                {col.key !== "actions" && (
                                                    // biome-ignore lint/a11y/useSemanticElements: a focusable separator with aria-valuenow is the ARIA window-splitter pattern; <hr> cannot be focusable or adjustable
                                                    <div
                                                        className="col-resize-handle"
                                                        onMouseDown={(e) => handleResizeMouseDown(e, col.key)}
                                                        role="separator"
                                                        aria-orientation="vertical"
                                                        aria-label={t("tableColumns.resize", { column: col.label })}
                                                        aria-valuenow={
                                                            Number.parseFloat(
                                                                columnWidths[col.key] ?? getColumnWidth(col.key),
                                                            ) || 150
                                                        }
                                                        tabIndex={0}
                                                        onKeyDown={(e) => handleResizeKeyDown(e, col.key)}
                                                    />
                                                )}
                                            </th>
                                        );
                                    })}
                                </tr>
                            </thead>
                            <tbody>
                                {sortedRepositories.map((repo, index) => {
                                    const isFocused = focusedRowIndex === index;
                                    return (
                                        <tr
                                            key={repo.name}
                                            ref={(el) => {
                                                if (el) rowRefs.current.set(index, el);
                                                else rowRefs.current.delete(index);
                                            }}
                                            aria-selected={selectedRepository?.name === repo.name}
                                            className={selectedRepository?.name === repo.name ? "selected" : ""}
                                            onClick={() => {
                                                setFocusedRowIndex(index);
                                                onSelect(repo);
                                            }}
                                            tabIndex={isFocused ? 0 : -1}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    setFocusedRowIndex(index);
                                                    onSelect(repo);
                                                } else if (e.key === "ArrowDown") {
                                                    e.preventDefault();
                                                    handleArrowKeyNavigation(index, "down");
                                                } else if (e.key === "ArrowUp") {
                                                    e.preventDefault();
                                                    handleArrowKeyNavigation(index, "up");
                                                }
                                            }}
                                            onFocus={() => setFocusedRowIndex(index)}
                                        >
                                            {columns.map((col) => (
                                                <td key={col.key}>{renderCellContent(repo, col)}</td>
                                            ))}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    <div className="table-footer">
                        <div className="table-footer-content">
                            {repositories.length}{" "}
                            {repositories.length === 1 ? t("table.repository") : t("table.repositories")}
                        </div>
                    </div>
                </div>
            )}
            {!loading && repositories.length === 0 && <div className="result">{t("table.noResults")}</div>}
        </div>
    );
};

export default RepositoryTable;
