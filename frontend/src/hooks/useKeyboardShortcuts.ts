import { type RefObject, useEffect, useState } from "react";

/** Cmd/Ctrl+Shift+S toggles the shortcuts dialog; Cmd/Ctrl+T focuses the package table. */
export function useKeyboardShortcuts(tableRef: RefObject<{ focus: () => void } | null>) {
    const [showShortcuts, setShowShortcuts] = useState(false);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key === "S") {
                event.preventDefault();
                setShowShortcuts((prev) => !prev);
            }
            if ((event.metaKey || event.ctrlKey) && event.key === "t") {
                // Don't trigger if user is typing in an input field
                const target = event.target as HTMLElement;
                if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
                    return;
                }
                event.preventDefault();
                tableRef.current?.focus();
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
