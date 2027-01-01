import { useVirtualizer } from "@tanstack/react-virtual";
import {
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
    Pin,
    PinOff,
    Square,
    Star,
    TriangleAlert,
} from "lucide-react";
import React, { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { useTranslation } from "react-i18next";
import { useColumnResize } from "../hooks/useColumnResize";
import type { PackageEntry } from "../types";
import { packageTarget } from "../utils/packages";
import { formatShortcut } from "../utils/shortcuts";
import { compareSortValues, getFieldValue, toSortValue } from "../utils/tableSort";
import { Highlight, MatchReason } from "./Highlight";
import PackageGrid from "./PackageGrid";
import { PackageIcon, useCaskAppDir } from "./PackageIcon";

// Estimated row height in px, used as a starting point before rows are measured.
const ESTIMATED_ROW_HEIGHT = 41;
const ESTIMATED_DESCRIBED_ROW_HEIGHT = 60;

export interface PackageTableProps {
    packages: PackageEntry[];
    cards?: boolean;
    packageMetadata?: ReadonlyMap<string, PackageEntry>;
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
    /** Show each description below the name, not only where the search matched it. */
    showDescriptions?: boolean;
    /** The rows are the results of this search, best first. */
    searchQuery?: string;
    /** Replaces the message for an empty list. */
    noResults?: ReactNode;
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
    const iconRef = useRef<HTMLButtonElement>(null);
    const tooltipRef = useRef<HTMLDivElement>(null);

    const showTip = () => setShowTooltip(true);
    const hideTip = () => {
        setShowTooltip(false);
        setTooltipStyle({
            position: "fixed",
            top: -9999,
            left: 0,
            zIndex: 99999,
        });
    };

    // biome-ignore lint/correctness/useExhaustiveDependencies: warning text changes the tooltip dimensions.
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
            <button
                type="button"
                ref={iconRef}
                className="warning-icon-wrapper"
                aria-label={warning}
                style={{
                    display: "inline-flex",
                    alignItems: "center",
                    cursor: "help",
                    background: "none",
                    border: "none",
                    padding: 0,
                    color: "inherit",
                    font: "inherit",
                }}
                onMouseEnter={showTip}
                onMouseLeave={hideTip}
                onFocus={showTip}
                onBlur={hideTip}
                onKeyDown={(e) => {
                    if (e.key === "Escape" && showTooltip) {
                        e.stopPropagation();
                        hideTip();
                    }
                }}
            >
                <TriangleAlert size={16} className="warning-icon" />
            </button>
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
            packages,
            cards = false,
            packageMetadata,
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
            showDescriptions = false,
            searchQuery = "",
            noResults,
        },
        ref,
    ) => {
        const { t } = useTranslation();
        const appDir = useCaskAppDir(
            packages.some(
                (pkg) =>
                    !!pkg.isCask &&
                    !!pkg.isInstalled &&
                    !!(pkg.appBundle || packageMetadata?.get(packageTarget(pkg))?.appBundle),
            ),
        );
        const gridRef = useRef<PackageTableRef>(null);
        const selectedRowRef = useRef<HTMLTableRowElement>(null);
        const firstRowRef = useRef<HTMLTableRowElement>(null);
        const tableContainerRef = useRef<HTMLDivElement>(null);
        const scrollContainerRef = useRef<HTMLDivElement>(null);
        const rowRefs = useRef<Map<number, HTMLTableRowElement>>(new Map());
        const isKeyboardNavigating = useRef<boolean>(false);
        // Pending focus request for a row that may not be mounted yet (virtualized list)
        const pendingFocusIndexRef = useRef<number | null>(null);

        // Helper function to get column width based on key
        const getColumnWidth = (key: string): string => {
            if (key === "favorite") return "40px";
            if (key === "name") return showDescriptions ? "48%" : "30%";
            if (key === "installedVersion" || key === "latestVersion") return "22%";
            // The outdated list shows four buttons per row, the other lists at most three.
            if (key === "actions") return onUpdate && onTogglePin ? "180px" : "150px";
            if (key === "size") return "100px";
            return "auto";
        };

        const [chosenSortKey, setSortKey] = useState<string | null>("name"); // Default sort by name
        // Search results come best first, until a column is clicked
        const [sortsResults, setSortsResults] = useState(false);
        const isSearching = searchQuery !== "";
        if (!isSearching && sortsResults) setSortsResults(false);
        const byRelevance = isSearching && !sortsResults;
        const sortKey = byRelevance ? null : chosenSortKey;
        const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
        const [focusedRowIndex, setFocusedRowIndex] = useState<number | null>(null);

        // Column resizing (a border drag moves width between its two neighbours)
        const { columnWidths, minTableWidth, handleResizeMouseDown, handleResizeKeyDown, suppressNextClickRef } =
            useColumnResize({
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
            setSortsResults(isSearching);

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
                    const aRaw = getFieldValue(a, sortKey);
                    const bRaw = getFieldValue(b, sortKey);

                    // Special handling for size column; undefined/null and boolean values are normalized
                    const aValue =
                        sortKey === "size" ? parseSizeToBytes(aRaw as string | undefined) : toSortValue(aRaw);
                    const bValue =
                        sortKey === "size" ? parseSizeToBytes(bRaw as string | undefined) : toSortValue(bRaw);

                    return compareSortValues(aValue, bValue, sortDirection);
                });
            };

            if (!sortFavoritesToTop || byRelevance) return sortWithinGroup(packages);

            const favorites = packages.filter((pkg) => pkg.isFavorite);
            const others = packages.filter((pkg) => !pkg.isFavorite);
            return [...sortWithinGroup(favorites), ...sortWithinGroup(others)];
        }, [packages, sortKey, sortDirection, sortFavoritesToTop, byRelevance]);
        const allVisibleSelected =
            multiSelectMode &&
            sortedPackages.length > 0 &&
            sortedPackages.every((pkg) => selectedPackages.has(pkg.name));

        // Virtualize rows so only the visible slice of a potentially huge (thousands of
        // formulae) list is mounted in the DOM at any time.
        const rowVirtualizer = useVirtualizer({
            enabled: !cards || multiSelectMode,
            count: sortedPackages.length,
            getScrollElement: () => scrollContainerRef.current,
            estimateSize: () => (showDescriptions ? ESTIMATED_DESCRIBED_ROW_HEIGHT : ESTIMATED_ROW_HEIGHT),
            overscan: 12,
        });

        // Focus a row by index, scrolling it into view first if it isn't mounted yet.
        // Virtualized rows may not exist in the DOM, so the actual .focus() call happens
        // either immediately (row already mounted) or from the row's ref callback once it mounts.
        const focusRow = useCallback(
            (index: number, align: "auto" | "center" | "start" | "end" = "auto") => {
                pendingFocusIndexRef.current = index;
                rowVirtualizer.scrollToIndex(index, { align });
                const row = rowRefs.current.get(index);
                if (row) {
                    row.focus();
                    pendingFocusIndexRef.current = null;
                }
            },
            [rowVirtualizer],
        );

        // Expose focus method via ref
        React.useImperativeHandle(
            ref,
            (): PackageTableRef => ({
                focus: () => {
                    if (cards && !multiSelectMode) {
                        gridRef.current?.focus();
                        return;
                    }
                    if (sortedPackages.length > 0) {
                        setFocusedRowIndex(0);
                        focusRow(0, "center");
                    }
                },
            }),
        );

        // Handle arrow key navigation
        const handleArrowKeyNavigation = (currentIndex: number, direction: "up" | "down") => {
            const newIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;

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
        const previousCardsRef = useRef(cards);
        useEffect(() => {
            // Only scroll if selectedPackage actually changed (not just sortedPackages)
            const selectedPackageChanged =
                prevSelectedPackageRef.current?.name !== selectedPackage?.name || previousCardsRef.current !== cards;
            previousCardsRef.current = cards;

            if (
                !cards &&
                selectedPackage &&
                sortedPackages.length > 0 &&
                selectedPackageChanged &&
                !isKeyboardNavigating.current
            ) {
                const selectedIndex = sortedPackages.findIndex((pkg) => pkg.name === selectedPackage.name);
                if (selectedIndex >= 0) {
                    setFocusedRowIndex(selectedIndex);
                    rowVirtualizer.scrollToIndex(selectedIndex, { align: "center" });
                }
            }
            prevSelectedPackageRef.current = selectedPackage;
        }, [cards, selectedPackage, sortedPackages, rowVirtualizer]);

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
                        aria-pressed={!!pkg.isFavorite}
                        style={pkg.isFavorite ? { color: "var(--favorite-color)" } : undefined}
                        onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite?.(pkg);
                        }}
                        title={
                            pkg.isFavorite
                                ? t("buttons.unfavorite", { name: pkg.name })
                                : t("buttons.favorite", { name: pkg.name })
                        }
                        aria-label={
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
                                aria-pressed={!!pkg.isPinned}
                                style={pkg.isPinned ? { color: "var(--warning)" } : undefined}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onTogglePin(pkg);
                                }}
                                title={
                                    pkg.isPinned
                                        ? t("buttons.unpin", { name: pkg.name })
                                        : t("buttons.pin", { name: pkg.name })
                                }
                                aria-label={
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
                                aria-label={t("buttons.uninstall", { name: pkg.name })}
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
                                aria-label={t("buttons.install", { name: pkg.name })}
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
                                aria-label={t("buttons.showInfo", { name: pkg.name })}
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
                const installed = pkg.isCask && pkg.isInstalled ? packageMetadata?.get(packageTarget(pkg)) : undefined;
                const typeIcon =
                    pkg.isCask !== undefined ? (
                        <PackageIcon
                            pkg={pkg}
                            version={pkg.installedVersion || installed?.installedVersion || ""}
                            bundle={pkg.appBundle || installed?.appBundle}
                            appDir={appDir}
                            variant="list"
                        />
                    ) : null;
                const name = <Highlight text={pkg.name} query={searchQuery} />;
                const desc = showDescriptions || pkg.match?.kind === "description" ? pkg.desc : undefined;
                const note = (desc || pkg.match) && (
                    <div className="package-name-note" title={desc}>
                        <MatchReason match={pkg.match} query={searchQuery} />
                        {desc && <Highlight text={desc} query={searchQuery} wordStart />}
                    </div>
                );
                if (pkg.warning || typeIcon || pkg.vulnerabilityCount) {
                    return (
                        <>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                                {typeIcon}
                                <span>{name}</span>
                                {pkg.vulnerabilityCount ? (
                                    <span
                                        className={`vuln-badge vuln-${pkg.vulnerabilitySeverity || "unknown"}`}
                                        title={t("security.badge", {
                                            count: pkg.vulnerabilityCount,
                                            severity: t(
                                                `security.severityName.${pkg.vulnerabilitySeverity || "unknown"}`,
                                            ),
                                        })}
                                    >
                                        {pkg.vulnerabilityCount}
                                    </span>
                                ) : null}
                                {pkg.warning && <WarningIconTooltip warning={pkg.warning} />}
                            </div>
                            {note}
                        </>
                    );
                }
                return (
                    <>
                        {name}
                        {note}
                    </>
                );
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

        return (
            <div className="table-container" ref={tableContainerRef}>
                {loading && (
                    <div className="table-loading-overlay" role="status">
                        <div className="spinner"></div>
                        <div className="loading-text">{t("table.loadingFormulas")}</div>
                    </div>
                )}
                {packages.length > 0 && (
                    <div className="table-split-wrapper">
                        {cards && !multiSelectMode ? (
                            <PackageGrid
                                ref={gridRef}
                                packages={sortedPackages}
                                selectedPackage={selectedPackage}
                                onSelect={onSelect}
                                columns={columns}
                                sortKey={sortKey}
                                sortDirection={sortDirection}
                                onSort={handleSort}
                                renderCell={renderCellContent}
                                metadata={packageMetadata}
                                appDir={appDir}
                                searchQuery={searchQuery}
                            />
                        ) : (
                            <div className="table-scroll-x" ref={scrollContainerRef}>
                                <table
                                    className="package-table"
                                    style={{ minWidth: minTableWidth }}
                                    aria-rowcount={sortedPackages.length + 1}
                                >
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
                                        <tr aria-rowindex={1}>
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
                                                        title={
                                                            allVisibleSelected
                                                                ? t("buttons.deselectAll")
                                                                : t("buttons.selectAll")
                                                        }
                                                        aria-pressed={allVisibleSelected}
                                                        aria-label={
                                                            allVisibleSelected
                                                                ? t("buttons.deselectAll")
                                                                : t("buttons.selectAll")
                                                        }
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
                                                    col.sortable !== false &&
                                                    col.key !== "actions" &&
                                                    col.key !== "favorite";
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
                                                        <div
                                                            style={{
                                                                display: "flex",
                                                                alignItems: "center",
                                                                gap: "4px",
                                                            }}
                                                        >
                                                            {col.label}
                                                            {isSortable && !isCurrentSort && (
                                                                <div style={{ opacity: 0.3 }}>
                                                                    <ArrowUp size={14} />
                                                                </div>
                                                            )}
                                                            {isSortable && isCurrentSort && sortDirection === "asc" && (
                                                                <ArrowUp size={14} />
                                                            )}
                                                            {isSortable &&
                                                                isCurrentSort &&
                                                                sortDirection === "desc" && <ArrowDown size={14} />}
                                                        </div>
                                                        {col.key !== "actions" && col.key !== "favorite" && (
                                                            // biome-ignore lint/a11y/useSemanticElements: a focusable separator with aria-valuenow is the ARIA window-splitter pattern; <hr> cannot be focusable or adjustable
                                                            <div
                                                                className="col-resize-handle"
                                                                onMouseDown={(e) => handleResizeMouseDown(e, col.key)}
                                                                role="separator"
                                                                aria-orientation="vertical"
                                                                aria-label={t("tableColumns.resize", {
                                                                    column: col.label,
                                                                })}
                                                                aria-valuenow={
                                                                    Number.parseFloat(
                                                                        columnWidths[col.key] ??
                                                                            getColumnWidth(col.key),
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
                                                    aria-rowindex={index + 2}
                                                    aria-selected={isSelected}
                                                    ref={(el) => {
                                                        if (el) {
                                                            rowVirtualizer.measureElement(el);
                                                            rowRefs.current.set(index, el);
                                                            if (index === 0) {
                                                                firstRowRef.current = el;
                                                            }
                                                            if (
                                                                !multiSelectMode &&
                                                                selectedPackage?.name === pkg.name
                                                            ) {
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
                                                        if (e.target !== e.currentTarget) return;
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
                                                                aria-label={pkg.name}
                                                                aria-pressed={selectedPackages.has(pkg.name)}
                                                            >
                                                                {selectedPackages.has(pkg.name) ? (
                                                                    <CheckSquare
                                                                        size={20}
                                                                        color={isSelected ? "#ffffff" : "#4fc3f7"}
                                                                    />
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
                            </div>
                        )}
                        <div className="table-footer">
                            <div className="table-footer-content">
                                <span>
                                    {packages.length} {packages.length === 1 ? t("table.package") : t("table.packages")}
                                </span>
                                {packages.length > 0 && (
                                    <span className="table-footer-shortcut">{formatShortcut("T")}</span>
                                )}
                            </div>
                        </div>
                    </div>
                )}
                {!loading &&
                    packages.length === 0 &&
                    (noResults ?? <div className="result">{t("table.noResults")}</div>)}
            </div>
        );
    },
);

PackageTable.displayName = "PackageTable";

export default PackageTable;
