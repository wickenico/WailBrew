import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, TriangleAlert } from "lucide-react";
import { forwardRef, type ReactNode, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PackageEntry } from "../types";
import { packageTarget } from "../utils/packages";
import { Highlight, MatchReason } from "./Highlight";
import { PackageIcon } from "./PackageIcon";
import type { PackageTableRef } from "./PackageTable";
import "./PackageGrid.css";

type Column = { key: string; label: string; sortable?: boolean };
interface Props {
    packages: PackageEntry[];
    selectedPackage: PackageEntry | null;
    onSelect: (pkg: PackageEntry) => void;
    columns: Column[];
    sortKey: string | null;
    sortDirection: "asc" | "desc";
    onSort: (key: string) => void;
    renderCell: (pkg: PackageEntry, column: Column) => ReactNode;
    metadata?: ReadonlyMap<string, PackageEntry>;
    appDir: string;
    searchQuery: string;
}

/** Responsive, virtualized presentation of the table's existing sorted rows. */
const PackageGrid = forwardRef<PackageTableRef, Props>(function PackageGrid(
    {
        packages,
        selectedPackage,
        onSelect,
        columns,
        sortKey,
        sortDirection,
        onSort,
        renderCell,
        metadata,
        appDir,
        searchQuery,
    },
    ref,
) {
    const { t } = useTranslation();
    const scrollRef = useRef<HTMLDivElement>(null);
    const [columnCount, setColumnCount] = useState(1);
    const [focusedIndex, setFocusedIndex] = useState(0);
    const buttons = useRef(new Map<number, HTMLButtonElement>());
    const pendingFocus = useRef<number | null>(null);
    const selectedTarget = selectedPackage ? packageTarget(selectedPackage) : null;
    const selectedIndex = selectedTarget ? packages.findIndex((pkg) => packageTarget(pkg) === selectedTarget) : -1;

    useLayoutEffect(() => {
        const element = scrollRef.current;
        if (!element) return;
        // Keep cards compact on wider windows while leaving enough room for
        // text and all package actions at narrow widths.
        const resize = () => {
            const availableWidth = element.clientWidth - 16;
            setColumnCount(Math.max(1, Math.min(4, Math.floor((availableWidth + 8) / 258))));
        };
        resize();
        const observer = new ResizeObserver(resize);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const virtualizer = useVirtualizer({
        count: Math.ceil(packages.length / columnCount),
        getScrollElement: () => scrollRef.current,
        estimateSize: () => 112,
        overscan: 3,
    });
    // Re-measure when a resize changes the grouping of cards into rows.
    // biome-ignore lint/correctness/useExhaustiveDependencies: grouping changes require a fresh measurement
    useLayoutEffect(() => {
        virtualizer.measure();
    }, [columnCount, virtualizer]);

    const focusCard = (index: number, align: "auto" | "start" = "auto") => {
        if (index < 0 || index >= packages.length) return;
        setFocusedIndex(index);
        pendingFocus.current = index;
        virtualizer.scrollToIndex(Math.floor(index / columnCount), { align });
        const button = buttons.current.get(index);
        if (button) {
            button.focus({ preventScroll: true });
            pendingFocus.current = null;
        }
    };
    useImperativeHandle(ref, () => ({ focus: () => focusCard(0, "start") }));

    useEffect(() => {
        if (selectedIndex < 0) return;
        setFocusedIndex(selectedIndex);
        virtualizer.scrollToIndex(Math.floor(selectedIndex / columnCount));
    }, [selectedIndex, columnCount, virtualizer]);

    const actions = columns.filter((col) => col.key === "actions" || col.key === "favorite");
    const status = columns.find((col) => col.key === "isInstalled");

    return (
        <>
            <div className="package-grid-sort">
                {columns
                    .filter((col) => col.sortable)
                    .map((col) => (
                        <button
                            type="button"
                            key={col.key}
                            aria-pressed={sortKey === col.key}
                            aria-label={
                                sortKey === col.key
                                    ? t("cardView.sorted", {
                                          column: col.label,
                                          direction: t(
                                              sortDirection === "asc" ? "cardView.ascending" : "cardView.descending",
                                          ),
                                      })
                                    : col.label
                            }
                            onClick={() => onSort(col.key)}
                        >
                            {col.label}
                            {sortKey === col.key &&
                                (sortDirection === "asc" ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
                        </button>
                    ))}
            </div>
            <div className="table-scroll-x package-grid-scroll" ref={scrollRef}>
                <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                    {virtualizer.getVirtualItems().map((row) => (
                        <div
                            key={row.key}
                            data-index={row.index}
                            ref={virtualizer.measureElement}
                            className="package-grid-row"
                            style={{
                                transform: `translateY(${row.start}px)`,
                                gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
                            }}
                        >
                            {packages
                                .slice(row.index * columnCount, (row.index + 1) * columnCount)
                                .map((pkg, offset) => {
                                    const index = row.index * columnCount + offset;
                                    const target = packageTarget(pkg);
                                    const installed = pkg.isInstalled ? metadata?.get(target) : undefined;
                                    const version = pkg.installedVersion || installed?.installedVersion || "";
                                    const size = pkg.size || installed?.size;
                                    const desc = pkg.desc || installed?.desc;
                                    const selected = target === selectedTarget;
                                    return (
                                        <div key={target} className={`package-grid-card${selected ? " selected" : ""}`}>
                                            <button
                                                type="button"
                                                className="package-card-select"
                                                aria-pressed={selected}
                                                tabIndex={
                                                    index === Math.min(focusedIndex, packages.length - 1) ? 0 : -1
                                                }
                                                ref={(button) => {
                                                    if (button) {
                                                        buttons.current.set(index, button);
                                                        if (pendingFocus.current === index) {
                                                            button.focus({ preventScroll: true });
                                                            pendingFocus.current = null;
                                                        }
                                                    } else buttons.current.delete(index);
                                                }}
                                                onFocus={() => setFocusedIndex(index)}
                                                onClick={() => onSelect(pkg)}
                                                onKeyDown={(event) => {
                                                    const step = {
                                                        ArrowLeft: document.documentElement.dir === "rtl" ? 1 : -1,
                                                        ArrowRight: document.documentElement.dir === "rtl" ? -1 : 1,
                                                        ArrowUp: -columnCount,
                                                        ArrowDown: columnCount,
                                                    }[event.key];
                                                    if (
                                                        step === undefined &&
                                                        event.key !== "Home" &&
                                                        event.key !== "End"
                                                    )
                                                        return;
                                                    event.preventDefault();
                                                    focusCard(
                                                        event.key === "Home"
                                                            ? 0
                                                            : event.key === "End"
                                                              ? packages.length - 1
                                                              : index + (step ?? 0),
                                                    );
                                                }}
                                            >
                                                <PackageIcon
                                                    pkg={pkg}
                                                    version={version}
                                                    bundle={pkg.appBundle || installed?.appBundle}
                                                    appDir={appDir}
                                                />
                                                <span className="package-card-details">
                                                    <strong className="package-card-name">
                                                        <span>
                                                            <Highlight text={pkg.name} query={searchQuery} />
                                                        </span>
                                                        {!!pkg.vulnerabilityCount && (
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
                                                        )}
                                                    </strong>
                                                    {desc && (
                                                        <span className="package-card-description" title={desc}>
                                                            <MatchReason match={pkg.match} query={searchQuery} />
                                                            <Highlight text={desc} query={searchQuery} wordStart />
                                                        </span>
                                                    )}
                                                    <span className="package-card-meta">
                                                        {version && (
                                                            <span>
                                                                <span className="package-card-label">
                                                                    {t("tableColumns.version")}:
                                                                </span>{" "}
                                                                {version}
                                                            </span>
                                                        )}
                                                        {size && size !== "Unknown" && (
                                                            <span>
                                                                <span className="package-card-label">
                                                                    {t("tableColumns.size")}:
                                                                </span>{" "}
                                                                {size}
                                                            </span>
                                                        )}
                                                        {status && renderCell(pkg, status)}
                                                    </span>
                                                    {pkg.warning && (
                                                        <span className="package-card-warning">
                                                            <TriangleAlert size={14} />
                                                            {pkg.warning}
                                                        </span>
                                                    )}
                                                </span>
                                            </button>
                                            <div className="package-card-actions">
                                                {actions.map((col) => (
                                                    <div key={col.key}>{renderCell(pkg, col)}</div>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })}
                        </div>
                    ))}
                </div>
            </div>
        </>
    );
});

export default PackageGrid;
