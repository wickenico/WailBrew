import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

const MIN_COLUMN_WIDTH = 60;
const KEYBOARD_STEP = 10;
const LEADING_COLUMN_WIDTH = 50;
/** Room kept for columns without a fixed pixel width, which would otherwise shrink to nothing. */
const MIN_FLEXIBLE_WIDTH = 96;

interface Options {
    /** Keys of the data columns, in render order. */
    columnKeys: string[];
    getDefaultWidth: (key: string) => string;
    /** Header cells rendered before the first data column (e.g. a select-all checkbox). */
    leadingColumns?: number;
}

/**
 * Resizable columns for `table-layout: fixed` tables.
 *
 * Dragging a header border moves width between the column on its left and the
 * column on its right, so the sum of all widths never changes and the border
 * follows the pointer exactly. (Growing or shrinking a single column makes
 * the browser redistribute the leftover table width, so the border drifts
 * away from the cursor.)
 */
export function useColumnResize({ columnKeys, getDefaultWidth, leadingColumns = 0 }: Options) {
    const defaultWidths = () => Object.fromEntries(columnKeys.map((key) => [key, getDefaultWidth(key)]));
    const [columnWidths, setColumnWidths] = useState<Record<string, string>>(defaultWidths);
    const suppressNextClickRef = useRef(false);

    // Reset when the column set changes (e.g. switching views)
    const columnsKey = columnKeys.join(",");
    // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the column set changes
    useEffect(() => {
        setColumnWidths(defaultWidths());
    }, [columnsKey]);

    const keysRef = useRef(columnKeys);
    keysRef.current = columnKeys;

    /** Widths (px) of the rendered header cells, keyed by column order. */
    const measure = useCallback(
        (headerRow: Element) =>
            keysRef.current.map((_, i) => headerRow.children[i + leadingColumns]?.getBoundingClientRect().width ?? 0),
        [leadingColumns],
    );

    /** Moves `delta` px across the border right of column `index`, clamped to the minimum width. */
    const widthsAfterMove = useCallback((measured: number[], index: number, rawDelta: number) => {
        const keys = keysRef.current;
        const next: Record<string, string> = {};
        keys.forEach((key, i) => {
            next[key] = `${measured[i]}px`;
        });

        const hasNeighbor = index < keys.length - 1;
        if (hasNeighbor) {
            const delta = Math.min(
                Math.max(rawDelta, MIN_COLUMN_WIDTH - measured[index]),
                measured[index + 1] - MIN_COLUMN_WIDTH,
            );
            next[keys[index]] = `${measured[index] + delta}px`;
            next[keys[index + 1]] = `${measured[index + 1] - delta}px`;
        } else {
            next[keys[index]] = `${Math.max(MIN_COLUMN_WIDTH, measured[index] + rawDelta)}px`;
        }
        return next;
    }, []);

    const handleResizeMouseDown = useCallback(
        (e: React.MouseEvent, colKey: string) => {
            e.preventDefault();
            e.stopPropagation();
            const headerRow = (e.currentTarget as HTMLElement).parentElement?.parentElement;
            const index = keysRef.current.indexOf(colKey);
            if (!headerRow || index === -1) return;

            const measured = measure(headerRow);
            const startX = e.clientX;
            const direction = getComputedStyle(headerRow).direction === "rtl" ? -1 : 1;
            let didDrag = false;

            const onMouseMove = (moveEvent: MouseEvent) => {
                const delta = (moveEvent.clientX - startX) * direction;
                if (Math.abs(delta) > 2) didDrag = true;
                setColumnWidths(widthsAfterMove(measured, index, delta));
            };

            const onMouseUp = () => {
                document.removeEventListener("mousemove", onMouseMove);
                document.removeEventListener("mouseup", onMouseUp);
                document.body.style.cursor = "";
                document.body.style.userSelect = "";
                if (didDrag) {
                    // Ignore the synthetic click that follows a drag (it would re-sort)
                    suppressNextClickRef.current = true;
                    setTimeout(() => {
                        suppressNextClickRef.current = false;
                    }, 0);
                }
            };

            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";
            document.addEventListener("mousemove", onMouseMove);
            document.addEventListener("mouseup", onMouseUp);
        },
        [measure, widthsAfterMove],
    );

    const handleResizeKeyDown = useCallback(
        (e: React.KeyboardEvent, colKey: string) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            const headerRow = (e.currentTarget as HTMLElement).parentElement?.parentElement;
            const index = keysRef.current.indexOf(colKey);
            if (!headerRow || index === -1) return;
            const direction = getComputedStyle(headerRow).direction === "rtl" ? -1 : 1;
            const step = (e.key === "ArrowRight" ? KEYBOARD_STEP : -KEYBOARD_STEP) * direction;
            setColumnWidths(widthsAfterMove(measure(headerRow), index, step));
        },
        [measure, widthsAfterMove],
    );

    // Below this the table scrolls sideways instead of hiding its flexible columns.
    const minTableWidth = columnKeys.reduce((sum, key) => {
        const width = getDefaultWidth(key);
        return sum + (width.endsWith("px") ? parseInt(width, 10) : MIN_FLEXIBLE_WIDTH);
    }, leadingColumns * LEADING_COLUMN_WIDTH);

    return { columnWidths, minTableWidth, handleResizeMouseDown, handleResizeKeyDown, suppressNextClickRef };
}
