import { ArrowDown, ArrowUp, Bug, Info, Play, RotateCw, Square } from "lucide-react";
import type React from "react";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useColumnResize } from "../hooks/useColumnResize";
import { compareSortValues, getFieldValue, toSortValue } from "../utils/tableSort";

export interface ServiceEntry {
    name: string;
    status: string;
    user?: string;
    pid?: number;
}

interface ServicesTableProps {
    services: ServiceEntry[];
    selectedService: ServiceEntry | null;
    loading: boolean;
    onSelect: (service: ServiceEntry) => void;
    onStart?: (service: ServiceEntry) => void;
    onStop?: (service: ServiceEntry) => void;
    onRestart?: (service: ServiceEntry) => void;
    onRun?: (service: ServiceEntry) => void;
    onShowInfo?: (service: ServiceEntry) => void;
}

// Map a Homebrew service status to a dot color.
const statusColor = (status: string): string => {
    switch (status) {
        case "started":
            return "#3ba55d";
        case "error":
            return "#e53935";
        case "scheduled":
            return "#3B82F6";
        case "stopped":
        case "none":
            return "#9aa0a6";
        default:
            return "#e0a000";
    }
};

const ServicesTable: React.FC<ServicesTableProps> = ({
    services,
    selectedService,
    loading,
    onSelect,
    onStart,
    onStop,
    onRestart,
    onRun,
    onShowInfo,
}) => {
    const { t } = useTranslation();
    const [sortKey, setSortKey] = useState<string | null>("name");
    const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
    // Starts at 0 (roving tabindex) so the table is Tab-reachable before any row is clicked.
    const [focusedRowIndex, setFocusedRowIndex] = useState<number>(0);
    const rowRefs = useRef<Map<number, HTMLTableRowElement>>(new Map());

    const hasActions = !!(onStart || onStop || onRestart || onRun || onShowInfo);

    const columns = [
        { key: "name", label: t("tableColumns.name"), sortable: true },
        { key: "status", label: t("tableColumns.status"), sortable: true },
        { key: "user", label: t("services.user"), sortable: true },
    ];

    if (hasActions) {
        columns.push({ key: "actions", label: t("tableColumns.actions"), sortable: false });
    }

    const getColumnWidth = (key: string): string => {
        if (key === "name") return "auto";
        if (key === "status") return "160px";
        if (key === "user") return "140px";
        if (key === "actions") return "180px";
        return "auto";
    };

    // Column resizing (a border drag moves width between its two neighbours)
    const { columnWidths, minTableWidth, handleResizeMouseDown, handleResizeKeyDown, suppressNextClickRef } =
        useColumnResize({
            columnKeys: columns.map((col) => col.key),
            getDefaultWidth: getColumnWidth,
        });

    // Handle arrow key navigation between rows
    const handleArrowKeyNavigation = (currentIndex: number, direction: "up" | "down") => {
        const newIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
        if (newIndex < 0 || newIndex >= sortedServices.length) return;

        setFocusedRowIndex(newIndex);
        const targetRow = rowRefs.current.get(newIndex);
        targetRow?.focus();
        targetRow?.scrollIntoView({
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
            block: "nearest",
        });
    };

    const handleSort = (key: string, sortable: boolean = true) => {
        if (!sortable) return;
        if (suppressNextClickRef.current) return;

        if (sortKey === key) {
            setSortDirection(sortDirection === "asc" ? "desc" : "asc");
        } else {
            setSortKey(key);
            setSortDirection("asc");
        }
    };

    const sortedServices = useMemo(() => {
        if (!sortKey) return services;

        return [...services].sort((a, b) => {
            const aValue = toSortValue(getFieldValue(a, sortKey));
            const bValue = toSortValue(getFieldValue(b, sortKey));

            return compareSortValues(aValue, bValue, sortDirection);
        });
    }, [services, sortKey, sortDirection]);

    const statusLabel = (status: string): string => {
        const known = ["started", "stopped", "error", "scheduled", "none", "other", "unknown"];
        return known.includes(status) ? t(`services.status.${status}`) : status;
    };

    const renderCellContent = (service: ServiceEntry, col: { key: string; label: string }) => {
        if (col.key === "status") {
            return (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                    <span
                        style={{
                            width: "10px",
                            height: "10px",
                            borderRadius: "50%",
                            backgroundColor: statusColor(service.status),
                            display: "inline-block",
                            flexShrink: 0,
                        }}
                    />
                    {statusLabel(service.status)}
                </span>
            );
        }
        if (col.key === "user") {
            return service.user || t("common.notAvailable");
        }
        if (col.key === "actions") {
            const isStarted = service.status === "started";
            // A service that is started, errored, or scheduled is registered
            // with launchd and can therefore be stopped (booted out) — this is
            // how an error state gets cleared.
            const canStop = isStarted || service.status === "error" || service.status === "scheduled";
            const canRestart = isStarted || service.status === "error";
            return (
                <div className="action-buttons">
                    {onStart && !isStarted && (
                        <button
                            type="button"
                            className="action-button install-button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onStart(service);
                            }}
                            title={t("services.buttons.start", { name: service.name })}
                            aria-label={t("services.buttons.start", { name: service.name })}
                        >
                            <Play size={20} />
                        </button>
                    )}
                    {onStop && canStop && (
                        <button
                            type="button"
                            className="action-button uninstall-button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onStop(service);
                            }}
                            title={t("services.buttons.stop", { name: service.name })}
                            aria-label={t("services.buttons.stop", { name: service.name })}
                        >
                            <Square size={20} />
                        </button>
                    )}
                    {onRestart && canRestart && (
                        <button
                            type="button"
                            className="action-button info-button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onRestart(service);
                            }}
                            title={t("services.buttons.restart", { name: service.name })}
                            aria-label={t("services.buttons.restart", { name: service.name })}
                        >
                            <RotateCw size={20} />
                        </button>
                    )}
                    {onRun && (
                        <button
                            type="button"
                            className="action-button info-button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onRun(service);
                            }}
                            title={t("services.buttons.run", { name: service.name })}
                            aria-label={t("services.buttons.run", { name: service.name })}
                        >
                            <Bug size={20} />
                        </button>
                    )}
                    {onShowInfo && (
                        <button
                            type="button"
                            className="action-button info-button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onShowInfo(service);
                            }}
                            title={t("services.buttons.info", { name: service.name })}
                            aria-label={t("services.buttons.info", { name: service.name })}
                        >
                            <Info size={20} />
                        </button>
                    )}
                </div>
            );
        }
        return getFieldValue(service, col.key) as React.ReactNode;
    };

    return (
        <div className="table-container">
            {loading && (
                <div className="table-loading-overlay" role="status">
                    <div className="spinner"></div>
                    <div className="loading-text">{t("table.loadingServices")}</div>
                </div>
            )}
            {services.length > 0 && (
                <div className="table-split-wrapper">
                    <div className="table-scroll-x">
                        <table className="package-table" style={{ minWidth: minTableWidth }}>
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
                                {sortedServices.map((service, index) => {
                                    const isFocused = focusedRowIndex === index;
                                    return (
                                        <tr
                                            key={service.name}
                                            ref={(el) => {
                                                if (el) rowRefs.current.set(index, el);
                                                else rowRefs.current.delete(index);
                                            }}
                                            aria-selected={selectedService?.name === service.name}
                                            className={selectedService?.name === service.name ? "selected" : ""}
                                            onClick={() => {
                                                setFocusedRowIndex(index);
                                                onSelect(service);
                                            }}
                                            tabIndex={isFocused ? 0 : -1}
                                            onKeyDown={(e) => {
                                                if (e.target !== e.currentTarget) return;
                                                if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    setFocusedRowIndex(index);
                                                    onSelect(service);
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
                                                <td key={col.key}>{renderCellContent(service, col)}</td>
                                            ))}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    <div className="table-footer">
                        <div className="table-footer-content">
                            {services.length} {services.length === 1 ? t("table.service") : t("table.services")}
                        </div>
                    </div>
                </div>
            )}
            {!loading && services.length === 0 && <div className="result">{t("table.noServices")}</div>}
        </div>
    );
};

export default ServicesTable;
