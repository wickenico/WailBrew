import { type RefObject, useEffect, useState } from "react";

/** Cmd/Ctrl+Shift+S toggles the shortcuts dialog; Cmd/Ctrl+T focuses the package list or grid. */
export function useKeyboardShortcuts(tableRef: RefObject<{ focus: () => void } | null>) {
    const [showShortcuts, setShowShortcuts] = useState(false);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
            if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key === "S") {
                event.preventDefault();
                setShowShortcuts((prev) => !prev);
            }
            if (
                (event.metaKey || event.ctrlKey) &&
                !event.shiftKey &&
                !event.altKey &&
                event.key.toLowerCase() === "t"
            ) {
                if (!tableRef.current) return;
                // The package search is a sibling of the list/grid: allow the
                // shortcut to move focus back to results without clearing it.
                // Keep other text inputs and editable fields untouched.
                const target = event.target;
                if (
                    target instanceof HTMLElement &&
                    (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) &&
                    !target.matches("input.search-input")
                ) {
                    return;
                }
                event.preventDefault();
                tableRef.current.focus();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [tableRef]);

    return {
        showShortcuts,
        toggleShortcuts: () => setShowShortcuts((prev) => !prev),
        closeShortcuts: () => setShowShortcuts(false),
    };
}
