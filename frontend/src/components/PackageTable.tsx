import { useVirtualizer } from "@tanstack/react-virtual";
import {
    AppWindow,
    ArrowDown,
    ArrowUp,
    ArrowUpCircle,
    CheckSquare,
    CircleCheckBig,
    CirclePlus,
    CircleX,
    Info,
    ListCheck,
    ListPlus,
    Package,
    Pin,
    PinOff,
    Square,
    Star,
    TriangleAlert,
} from "lucide-react";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { useTranslation } from "react-i18next";
import { useColumnResize } from "../hooks/useColumnResize";
import type { PackageEntry } from "../types";
import { packageTarget } from "../utils/packages";
import { formatShortcut } from "../utils/shortcuts";
import { compareSortValues, getFieldValue, toSortValue } from "../utils/tableSort";
import PackageCardIcon from "./PackageCardIcon";

// Estimated row height in px, used as a starting point before rows are measured.
const ESTIMATED_ROW_HEIGHT = 41;
const cardKey = (pkg: PackageEntry) => `${pkg.isCask ? "cask" : "formula"}:${packageTarget(pkg)}`;

interface PackageTableProps {
    cards?: boolean;
    packages: PackageEntry[];
    selectedPackage: PackageEntry | null;
    loading: boolean;
    onSelect: (pkg: PackageEntry) => void;
    columns: Array<{ key: string; label: string; sortable?: boolean }>;
    onUninstall?: (pkg: PackageEntry) => void;
    onShowInfo?: (pkg: PackageEntry) => void;
    onUpdate?: (pkg: PackageEntry) => void;
    /** An update is running: the update button queues the package instead (#664). */
    updateBusy?: boolean;
    /** Targets waiting in the upgrade queue; their button removes them again. */
    queuedTargets?: Set<string>;
    /** The package the running update is for; its button shows the log. */
    runningUpdateTarget?: string | null;
    onInstall?: (pkg: PackageEntry) => void;
    multiSelectMode?: boolean;
    selectedPackages?: Set<string>;
    onTogglePackageSelect?: (packageName: string) => void;
    onSelectAllPackages?: () => void;
    onDeselectAllPackages?: () => void;
    onToggleFavorite?: (pkg: PackageEntry) => void;
    sortFavoritesToTop?: boolean;
    onTogglePin?: (pkg: PackageEntry) => void;
}

export interface PackageTableRef {
    focus: () => void;
}

// Helper function to parse size strings for sorting (e.g., "10M", "2.5G", "1K")
const parseSizeToBytes = (size?: string): number => {
    if (!size || size === "Unknown" || size === "") return 0;

    const match = size.match(/^([\d.]+)([KMGT]?)B?$/i);
    if (!match) return 0;

    const value = parseFloat(match[1]);
    const unit = match[2].toUpperCase();

    const multipliers: Record<string, number> = {
        "": 1,
        K: 1024,
        M: 1024 * 1024,
        G: 1024 * 1024 * 1024,
        T: 1024 * 1024 * 1024 * 1024,
    };

    return value * (multipliers[unit] || 1);
};

interface WarningIconTooltipProps {
    warning: string;
}

const WarningIconTooltip: React.FC<WarningIconTooltipProps> = ({ warning }) => {
    const [showTooltip, setShowTooltip] = useState(false);
    const [tooltipStyle, setTooltipStyle] = useState<React.CSSProperties>({
        position: "fixed",
        top: -9999,
        left: 0,
        zIndex: 99999,
    });
    const iconRef = useRef<HTMLSpanElement>(null);
    const tooltipRef = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        if (!showTooltip || !iconRef.current || !tooltipRef.current) return;

        const rect = iconRef.current.getBoundingClientRect();
        const tipRect = tooltipRef.current.getBoundingClientRect();
        const gap = 8;
        const padding = 8;

        const placeAbove = rect.top >= tipRect.height + gap;
        let top = placeAbove ? rect.top - tipRect.height - gap : rect.bottom + gap;
        top = Math.max(padding, Math.min(top, window.innerHeight - tipRect.height - padding));

        let left = rect.left + rect.width / 2;
        const halfWidth = tipRect.width / 2;
        left = Math.max(padding + halfWidth, Math.min(left, window.innerWidth - padding - halfWidth));

        setTooltipStyle({
            position: "fixed",
            top,
            left,
            transform: "translateX(-50%)",
            zIndex: 99999,
        });
    }, [showTooltip, warning]);

    return (
        <>
            <span
                ref={iconRef}
                className="warning-icon-wrapper"
                style={{
                    display: "inline-flex",
                    alignItems: "center",
                    cursor: "help",
                }}
                onMouseEnter={() => setShowTooltip(true)}
                onMouseLeave={() => {
                    setShowTooltip(false);
                    setTooltipStyle({
                        position: "fixed",
                        top: -9999,
                        left: 0,
                        zIndex: 99999,
                    });
                }}
            >
                <TriangleAlert size={16} className="warning-icon" />
            </span>
            {showTooltip &&
                ReactDOM.createPortal(
                    <div ref={tooltipRef} className="warning-tooltip" style={tooltipStyle} role="tooltip">
                        {warning}
                    </div>,
                    document.body,
                )}
        </>
    );
};

const PackageTable = React.forwardRef<PackageTableRef, PackageTableProps>(
    (
        {
            cards = false,
            packages,
            selectedPackage,
            loading,
            onSelect,
            columns,
            onUninstall,
            onShowInfo,
            onUpdate,
            updateBusy = false,
            queuedTargets,
            runningUpdateTarget = null,
            onInstall,
            multiSelectMode = false,
            selectedPackages = new Set(),
            onTogglePackageSelect,
            onSelectAllPackages,
            onDeselectAllPackages,
            onToggleFavorite,
            sortFavoritesToTop = false,
            onTogglePin,
        },
        ref,
    ) => {
        const { t } = useTranslation();
        const selectedRowRef = useRef<HTMLTableRowElement>(null);
        const firstRowRef = useRef<HTMLTableRowElement>(null);
        const tableContainerRef = useRef<HTMLDivElement>(null);
        const scrollContainerRef = useRef<HTMLDivElement>(null);
        const rowRefs = useRef<Map<number, HTMLElement>>(new Map());
        const isKeyboardNavigating = useRef<boolean>(false);
        // Pending focus request for a row that may not be mounted yet (virtualized list)
        const pendingFocusIndexRef = useRef<number | null>(null);

        // Helper function to get column width based on key
        const getColumnWidth = (key: string): string => {
            if (key === "favorite") return "40px";
            if (key === "name") return "30%";
            if (key === "installedVersion") return "160px";
            if (key === "latestVersion") return "160px";
            if (key === "actions") return "150px";
            if (key === "size") return "100px";
            return "auto";
        };

        const [sortKey, setSortKey] = useState<string | null>("name"); // Default sort by name
        const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
        useEffect(() => {
            if (!cards && sortKey === "isCask") {
                setSortKey("name");
                setSortDirection("asc");
            }
        }, [cards, sortKey]);
        const [focusedRowIndex, setFocusedRowIndex] = useState<number | null>(null);

        // Column resizing (a border drag moves width between its two neighbours)
        const { columnWidths, handleResizeMouseDown, handleResizeKeyDown, suppressNextClickRef } = useColumnResize({
            columnKeys: columns.map((col) => col.key),
            getDefaultWidth: getColumnWidth,
            leadingColumns: multiSelectMode ? 1 : 0,
        });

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

        // Sort packages based on current sort state
        const sortedPackages = React.useMemo(() => {
            const sortWithinGroup = (list: PackageEntry[]) => {
                if (!sortKey) return list;

                return [...list].sort((a, b) => {
                    const aRaw = sortKey === "isCask" ? (a.isCask ? "Cask" : "Formula") : getFieldValue(a, sortKey);
                    const bRaw = sortKey === "isCask" ? (b.isCask ? "Cask" : "Formula") : getFieldValue(b, sortKey);

                    // Special handling for size column; undefined/null and boolean values are normalized
                    const aValue =
                        sortKey === "size" ? parseSizeToBytes(aRaw as string | undefined) : toSortValue(aRaw);
                    const bValue =
                        sortKey === "size" ? parseSizeToBytes(bRaw as string | undefined) : toSortValue(bRaw);

                    return compareSortValues(aValue, bValue, sortDirection);
                });
            };

            if (!sortFavoritesToTop) return sortWithinGroup(packages);

            const favorites = packages.filter((pkg) => pkg.isFavorite);
            const others = packages.filter((pkg) => !pkg.isFavorite);
            return [...sortWithinGroup(favorites), ...sortWithinGroup(others)];
        }, [packages, sortKey, sortDirection, sortFavoritesToTop]);
        const allVisibleSelected =
            multiSelectMode &&
            sortedPackages.length > 0 &&
            sortedPackages.every((pkg) => selectedPackages.has(pkg.name));

        const [compact, setCompact] = useState(false);
        useLayoutEffect(() => {
            const container = tableContainerRef.current;
            if (!cards || !container || typeof ResizeObserver === "undefined") return;
            const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 580));
            observer.observe(container);
            return () => observer.disconnect();
        }, [cards]);
        const perRow = cards && !compact ? 2 : 1;

        // Virtualize rows so only the visible slice of a potentially huge (thousands of
        // formulae) list is mounted in the DOM at any time.
        const rowVirtualizer = useVirtualizer({
            count: Math.ceil(sortedPackages.length / perRow),
            getItemKey: useCallback((index: number) => (cards ? `cards-${perRow}-${index}` : index), [cards, perRow]),
            getScrollElement: () => scrollContainerRef.current,
            estimateSize: () => (cards ? 146 : ESTIMATED_ROW_HEIGHT),
            paddingEnd: cards ? 10 : 0,
            overscan: cards ? 3 : 12,
        });

        // Focus a row by index, scrolling it into view first if it isn't mounted yet.
        // Virtualized rows may not exist in the DOM, so the actual .focus() call happens
        // either immediately (row already mounted) or from the row's ref callback once it mounts.
        const focusRow = useCallback(
            (index: number, align: "auto" | "center" | "start" | "end" = "auto") => {
                pendingFocusIndexRef.current = index;
                rowVirtualizer.scrollToIndex(Math.floor(index / perRow), { align });
                const row = rowRefs.current.get(index);
                if (row) {
                    row.focus();
                    pendingFocusIndexRef.current = null;
                }
            },
            [rowVirtualizer, perRow],
        );

        // Expose focus method via ref
        React.useImperativeHandle(
            ref,
            (): PackageTableRef => ({
                focus: () => {
                    if (sortedPackages.length > 0) {
                        setFocusedRowIndex(0);
                        focusRow(0, "center");
                    }
                },
            }),
        );

        // Handle arrow key navigation
        const handleArrowKeyNavigation = (currentIndex: number, direction: "up" | "down" | "left" | "right") => {
            const delta = { up: -perRow, down: perRow, left: -1, right: 1 };
            const newIndex = currentIndex + delta[direction];

            // Don't go beyond boundaries
            if (newIndex < 0 || newIndex >= sortedPackages.length) {
                return;
            }

            isKeyboardNavigating.current = true;
            setFocusedRowIndex(newIndex);
            focusRow(newIndex, "auto");
            // Reset flag after a short delay to allow scroll to complete
            setTimeout(() => {
                isKeyboardNavigating.current = false;
            }, 300);
        };

        // Scroll to selected row when selectedPackage changes (but not during keyboard navigation)
        const prevSelectedPackageRef = useRef<PackageEntry | null>(null);
        useEffect(() => {
            // Only scroll if selectedPackage actually changed (not just sortedPackages)
            const selectedPackageChanged =
                !prevSelectedPackageRef.current ||
                !selectedPackage ||
                cardKey(prevSelectedPackageRef.current) !== cardKey(selectedPackage);

            if (
                selectedPackage &&
                sortedPackages.length > 0 &&
                selectedPackageChanged &&
                !isKeyboardNavigating.current
            ) {
                const selectedIndex = sortedPackages.findIndex((pkg) => cardKey(pkg) === cardKey(selectedPackage));
                if (selectedIndex >= 0) {
                    setFocusedRowIndex(selectedIndex);
                    rowVirtualizer.scrollToIndex(Math.floor(selectedIndex / perRow), {
                        align: cards ? "auto" : "center",
                    });
                }
            }
            prevSelectedPackageRef.current = selectedPackage;
        }, [selectedPackage, sortedPackages, rowVirtualizer, perRow, cards]);

        const virtualRows = rowVirtualizer.getVirtualItems();
        const columnCount = multiSelectMode ? columns.length + 1 : columns.length;
        const bottomSpacerHeight =
            virtualRows.length > 0 ? rowVirtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end : 0;

        const renderCellContent = (pkg: PackageEntry, col: { key: string; label: string }) => {
            if (col.key === "favorite") {
                return (
                    <button
                        type="button"
                        className="action-button favorite-button"
                        style={pkg.isFavorite ? { color: "#ffc107" } : undefined}
                        onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite?.(pkg);
                        }}
                        title={
                            pkg.isFavorite
                                ? t("buttons.unfavorite", { name: pkg.name })
                                : t("buttons.favorite", { name: pkg.name })
                        }
                    >
                        <Star size={16} fill={pkg.isFavorite ? "currentColor" : "none"} />
                    </button>
                );
            }
            if (col.key === "actions") {
                return (
                    <div className="action-buttons">
                        {onUpdate &&
                            (() => {
                                const target = packageTarget(pkg);
                                const queued = queuedTargets?.has(target) ?? false;
                                const queueable = updateBusy && target !== runningUpdateTarget;
                                const label = queued
                                    ? t("upgradeQueue.removeButton", { name: pkg.name })
                                    : queueable
                                      ? t("upgradeQueue.addButton", { name: pkg.name })
                                      : t("buttons.update", { name: pkg.name });
                                return (
                                    <button
                                        type="button"
                                        className={`action-button update-button${queued ? " queued" : ""}`}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onUpdate(pkg);
                                        }}
                                        title={label}
                                        aria-label={label}
                                        aria-pressed={queued}
                                    >
                                        {queued ? (
                                            <ListCheck size={20} />
                                        ) : queueable ? (
                                            <ListPlus size={20} />
                                        ) : (
                                            <ArrowUpCircle size={20} />
                                        )}
                                    </button>
                                );
                            })()}
                        {onTogglePin && pkg.isInstalled !== false && (
                            <button
                                type="button"
                                className="action-button pin-button"
                                style={pkg.isPinned ? { color: "#FF7043" } : undefined}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onTogglePin(pkg);
                                }}
                                title={
                                    pkg.isPinned
                                        ? t("buttons.unpin", { name: pkg.name })
                                        : t("buttons.pin", { name: pkg.name })
                                }
                            >
                                {pkg.isPinned ? <PinOff size={20} /> : <Pin size={20} />}
                            </button>
                        )}
                        {onUninstall && (
                            <button
                                type="button"
                                className="action-button uninstall-button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onUninstall(pkg);
                                }}
                                title={t("buttons.uninstall", { name: pkg.name })}
                            >
                                <CircleX size={20} />
                            </button>
                        )}
                        {onInstall && !pkg.isInstalled && (
                            <button
                                type="button"
                                className="action-button install-button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onInstall(pkg);
                                }}
                                title={t("buttons.install", { name: pkg.name })}
                            >
                                <CirclePlus size={20} />
                            </button>
                        )}
                        {onShowInfo && (
                            <button
                                type="button"
                                className="action-button info-button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onShowInfo(pkg);
                                }}
                                title={t("buttons.showInfo", { name: pkg.name })}
                            >
                                <Info size={20} />
                            </button>
                        )}
                    </div>
                );
            }
            if (col.key === "isInstalled") {
                return pkg.isInstalled ? (
                    <span className="status-installed">
                        <CircleCheckBig size={16} />
                        {t("table.installedStatus")}
                    </span>
                ) : (
                    <span className="status-not-installed">{t("table.notInstalledStatus")}</span>
                );
            }
            if (col.key === "name") {
                const typeIcon =
                    pkg.isCask !== undefined ? (
                        <span title={pkg.isCask ? "Cask" : "Formula"} style={{ display: "inline-flex", flexShrink: 0 }}>
                            {pkg.isCask ? (
                                <AppWindow size={16} strokeWidth={1.75} />
                            ) : (
                                <Package size={16} strokeWidth={1.75} />
                            )}
                        </span>
                    ) : null;
                if (pkg.warning || typeIcon || pkg.vulnerabilityCount) {
                    return (
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                            {typeIcon}
                            <span>{pkg.name}</span>
                            {pkg.vulnerabilityCount ? (
                                <span
                                    className={`vuln-badge vuln-${pkg.vulnerabilitySeverity || "unknown"}`}
                                    title={t("security.badge", {
                                        count: pkg.vulnerabilityCount,
                                        severity: t(`security.severityName.${pkg.vulnerabilitySeverity || "unknown"}`),
                                    })}
                                >
                                    {pkg.vulnerabilityCount}
                                </span>
                            ) : null}
                            {pkg.warning && <WarningIconTooltip warning={pkg.warning} />}
                        </div>
                    );
                }
                return pkg.name;
            }
            if (col.key === "installedVersion" || col.key === "latestVersion" || col.key === "size") {
                const value = String(getFieldValue(pkg, col.key) ?? "");
                if (col.key === "size" && (!value || value === "Unknown")) {
                    return <span title={t("tableColumns.sizeUnavailable")}>—</span>;
                }
                return <span title={value}>{value}</span>;
            }
            return getFieldValue(pkg, col.key) as React.ReactNode;
        };

        const countBadge = (
            <span className="package-count-badge">
                {packages.length} {packages.length === 1 ? t("table.package") : t("table.packages")}
                <span>{formatShortcut("T")}</span>
            </span>
        );

        const renderCard = (pkg: PackageEntry, index: number) => {
            const selected = !!selectedPackage && cardKey(selectedPackage) === cardKey(pkg);
            const description = (selected && selectedPackage.desc) || pkg.desc;
            const cell = (key: string) => renderCellContent(pkg, { key, label: "" });
            return (
                <article key={cardKey(pkg)} className={`package-card${selected ? " selected" : ""}`}>
                    <button
                        type="button"
                        className="package-card-body"
                        aria-pressed={selected}
                        ref={(el) => {
                            if (!el) {
                                rowRefs.current.delete(index);
                                return;
                            }
                            rowRefs.current.set(index, el);
                            if (pendingFocusIndexRef.current === index) {
                                el.focus();
                                pendingFocusIndexRef.current = null;
                            }
                        }}
                        tabIndex={index === (focusedRowIndex ?? 0) ? 0 : -1}
                        onFocus={() => setFocusedRowIndex(index)}
                        onClick={() => onSelect(pkg)}
                        onKeyDown={(event) => {
                            const directions = {
                                ArrowUp: "up",
                                ArrowDown: "down",
                                ArrowLeft: "left",
                                ArrowRight: "right",
                            } as const;
                            const direction = directions[event.key as keyof typeof directions];
                            if (direction) {
                                event.preventDefault();
                                handleArrowKeyNavigation(index, direction);
                            }
                        }}
                    >
                        <span className="package-card-name" title={pkg.name}>
                            <PackageCardIcon pkg={pkg} />
                            <strong>{pkg.name}</strong>
                            <span className={`pi-type-badge ${pkg.isCask ? "cask" : "formula"}`}>
                                {pkg.isCask ? "Cask" : "Formula"}
                            </span>
                            {pkg.vulnerabilityCount ? (
                                <span className={`vuln-badge vuln-${pkg.vulnerabilitySeverity || "unknown"}`}>
                                    {pkg.vulnerabilityCount}
                                </span>
                            ) : null}
                            {pkg.warning && <WarningIconTooltip warning={pkg.warning} />}
                        </span>
                        <span className="package-card-desc" title={description || undefined}>
                            {description || t("buttons.showInfo", { name: pkg.name })}
                        </span>
                        <span className="package-card-meta">
                            {pkg.installedVersion ? cell("installedVersion") : cell("isInstalled")}
                            {pkg.size && pkg.size !== "Unknown" && <span>· {pkg.size}</span>}
                        </span>
                    </button>
                    {onToggleFavorite && cell("favorite")}
                    {cell("actions")}
                </article>
            );
        };

        const renderTable = () => (
            <table className="package-table">
                <colgroup>
                    {multiSelectMode && <col style={{ width: "50px" }} />}
                    {columns.map((col) => (
                        <col
                            key={`col-${col.key}`}
                            style={{ width: columnWidths[col.key] ?? getColumnWidth(col.key) }}
                        />
                    ))}
                </colgroup>
                <thead>
                    <tr>
                        {multiSelectMode && (
                            <th style={{ textAlign: "center" }}>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (allVisibleSelected) {
                                            onDeselectAllPackages?.();
                                        } else {
                                            onSelectAllPackages?.();
                                        }
                                    }}
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        background: "none",
                                        border: "none",
                                        cursor: "pointer",
                                        margin: "0 auto",
                                        padding: 0,
                                    }}
                                    title={allVisibleSelected ? t("buttons.deselectAll") : t("buttons.selectAll")}
                                >
                                    {allVisibleSelected ? (
                                        <CheckSquare size={16} />
                                    ) : (
                                        <Square size={16} style={{ opacity: 0.7 }} />
                                    )}
                                </button>
                            </th>
                        )}
                        {columns.map((col) => {
                            const isSortable =
                                col.sortable !== false && col.key !== "actions" && col.key !== "favorite";
                            const isCurrentSort = sortKey === col.key;

                            return (
                                <th
                                    key={col.key}
                                    onClick={() => handleSort(col.key, isSortable)}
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
                                    {col.key !== "actions" && col.key !== "favorite" && (
                                        <div
                                            className="col-resize-handle"
                                            onMouseDown={(e) => handleResizeMouseDown(e, col.key)}
                                            role="separator"
                                            aria-orientation="vertical"
                                            aria-label={t("tableColumns.resize", { column: col.label })}
                                            aria-valuenow={
                                                Number.parseFloat(columnWidths[col.key] ?? getColumnWidth(col.key)) ||
                                                150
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
                    {virtualRows.length > 0 && virtualRows[0].start > 0 && (
                        <tr className="virtual-row-spacer">
                            <td
                                colSpan={columnCount}
                                style={{ height: virtualRows[0].start, padding: 0, border: "none" }}
                            />
                        </tr>
                    )}
                    {virtualRows.map((virtualRow) => {
                        const index = virtualRow.index;
                        const pkg = sortedPackages[index];
                        const isSelected = multiSelectMode
                            ? selectedPackages.has(pkg.name)
                            : selectedPackage?.name === pkg.name;
                        const isFocused = focusedRowIndex === index;
                        return (
                            <tr
                                key={pkg.name}
                                data-index={index}
                                ref={(el) => {
                                    if (el) {
                                        rowVirtualizer.measureElement(el);
                                        rowRefs.current.set(index, el);
                                        if (index === 0) {
                                            firstRowRef.current = el;
                                        }
                                        if (!multiSelectMode && selectedPackage?.name === pkg.name) {
                                            selectedRowRef.current = el;
                                        }
                                        if (pendingFocusIndexRef.current === index) {
                                            el.focus();
                                            pendingFocusIndexRef.current = null;
                                        }
                                    } else {
                                        rowRefs.current.delete(index);
                                    }
                                }}
                                className={`${isSelected ? "selected" : ""} ${index % 2 === 1 ? "row-stripe" : ""}`.trim()}
                                onClick={() => {
                                    setFocusedRowIndex(index);
                                    onSelect(pkg);
                                }}
                                tabIndex={isFocused ? 0 : -1}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        setFocusedRowIndex(index);
                                        onSelect(pkg);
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
                                {multiSelectMode && (
                                    <td style={{ textAlign: "center" }}>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onTogglePackageSelect?.(pkg.name);
                                            }}
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                background: "none",
                                                border: "none",
                                                cursor: "pointer",
                                                margin: "0 auto",
                                                padding: 0,
                                            }}
                                            title={
                                                selectedPackages.has(pkg.name)
                                                    ? t("buttons.deselectAll")
                                                    : t("buttons.selectAll")
                                            }
                                        >
                                            {selectedPackages.has(pkg.name) ? (
                                                <CheckSquare size={20} color={isSelected ? "#ffffff" : "#4fc3f7"} />
                                            ) : (
                                                <Square
                                                    size={20}
                                                    color={isSelected ? "#ffffff" : undefined}
                                                    style={{ opacity: isSelected ? 0.8 : 0.6 }}
                                                />
                                            )}
                                        </button>
                                    </td>
                                )}
                                {columns.map((col) => (
                                    <td key={col.key}>{renderCellContent(pkg, col)}</td>
                                ))}
                            </tr>
                        );
                    })}
                    {virtualRows.length > 0 && bottomSpacerHeight > 0 && (
                        <tr className="virtual-row-spacer">
                            <td
                                colSpan={columnCount}
                                style={{ height: bottomSpacerHeight, padding: 0, border: "none" }}
                            />
                        </tr>
                    )}
                </tbody>
            </table>
        );

        return (
            <div className={cards ? "table-container card-container" : "table-container"} ref={tableContainerRef}>
                {loading && (
                    <div className="table-loading-overlay">
                        <div className="spinner"></div>
                        <div className="loading-text">{t("table.loadingFormulas")}</div>
                    </div>
                )}
                {packages.length > 0 && (
                    <div className="table-split-wrapper">
                        {cards && (
                            <div className="package-card-sort">
                                {[
                                    ...columns.filter(
                                        (col) =>
                                            col.sortable !== false && col.key !== "actions" && col.key !== "favorite",
                                    ),
                                    ...(packages.some((p) => p.isCask) && packages.some((p) => !p.isCask)
                                        ? [{ key: "isCask", label: t("trending.kindLabel") }]
                                        : []),
                                ].map((col) => (
                                    <button
                                        type="button"
                                        key={col.key}
                                        aria-pressed={sortKey === col.key}
                                        onClick={() => handleSort(col.key)}
                                    >
                                        {col.label}
                                        {sortKey === col.key && sortDirection === "desc" ? (
                                            <ArrowDown size={14} />
                                        ) : (
                                            <ArrowUp size={14} />
                                        )}
                                    </button>
                                ))}
                                {countBadge}
                            </div>
                        )}
                        <div className="table-scroll-x" ref={scrollContainerRef}>
                            {cards ? (
                                <div className="package-grid" style={{ height: rowVirtualizer.getTotalSize() }}>
                                    {virtualRows.map((row) => {
                                        const start = row.index * perRow;
                                        return (
                                            <div
                                                key={row.key}
                                                className="package-grid-row"
                                                style={{
                                                    transform: `translateY(${row.start}px)`,
                                                    gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))`,
                                                }}
                                            >
                                                {sortedPackages
                                                    .slice(start, start + perRow)
                                                    .map((pkg, offset) => renderCard(pkg, start + offset))}
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                renderTable()
                            )}
                        </div>
                        {!cards && countBadge}
                    </div>
                )}
                {!loading && packages.length === 0 && <div className="result">{t("table.noResults")}</div>}
            </div>
        );
    },
);

PackageTable.displayName = "PackageTable";

export default PackageTable;
