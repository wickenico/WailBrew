import type { RefObject } from "react";
import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Dialogs can overlap (for example a confirmation over a running log).
// Only the visually topmost modal may own Escape or the focus trap.
const activeModals = new Set<HTMLElement>();

function topModal() {
    return [...activeModals]
        .filter((modal) => modal.isConnected)
        .sort((a, b) => {
            const z = (el: HTMLElement) => Number(getComputedStyle(el.parentElement ?? el).zIndex) || 0;
            return z(a) - z(b) || (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
        })
        .at(-1);
}

/**
 * Wires up the a11y behavior expected of a modal dialog: Escape-to-close,
 * a focus trap cycling Tab/Shift+Tab within the dialog, initial focus on
 * open, and restoring focus to the previously focused element on close.
 */
export function useModalA11y(open: boolean, onClose: () => void, containerRef: RefObject<HTMLElement | null>) {
    const previouslyFocused = useRef<HTMLElement | null>(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (!open) return;

        previouslyFocused.current = document.activeElement as HTMLElement | null;

        const container = containerRef.current;
        if (!container) return;
        activeModals.add(container);
        const getFocusable = (): HTMLElement[] =>
            container
                ? Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
                      (item) =>
                          !item.closest("[inert], [hidden]") &&
                          item.tabIndex >= 0 &&
                          !item.matches(":disabled") &&
                          item.getClientRects().length > 0 &&
                          getComputedStyle(item).visibility !== "hidden",
                  )
                : [];

        const focusFirst = () => {
            const items = getFocusable();
            (container.querySelector<HTMLElement>("[data-initial-focus]") ?? items[0] ?? container).focus({
                preventScroll: true,
            });
        };
        if (topModal() === container) focusFirst();

        const handleFocusIn = (event: FocusEvent) => {
            if (topModal() === container && event.target instanceof Node && !container.contains(event.target)) {
                focusFirst();
            }
        };
        document.addEventListener("focusin", handleFocusIn);

        const handleKeyDown = (e: KeyboardEvent) => {
            if (topModal() !== container) return;
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopImmediatePropagation();
                onCloseRef.current();
                return;
            }
            if (e.key !== "Tab") return;

            const items = getFocusable();
            if (items.length === 0) {
                e.preventDefault();
                return;
            }

            // Always move focus ourselves rather than falling back to the
            // browser's native Tab handling: on macOS, buttons are excluded
            // from the native tab order unless "Full Keyboard Access" is
            // enabled, so a native fallback silently does nothing for most
            // dialogs here (they're all-button).
            e.preventDefault();
            const active = document.activeElement as HTMLElement | null;
            const currentIndex = active ? items.indexOf(active) : -1;
            let nextIndex: number;
            if (e.shiftKey) {
                nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
            } else {
                nextIndex = currentIndex === -1 || currentIndex === items.length - 1 ? 0 : currentIndex + 1;
            }
            items[nextIndex].focus();
        };

        document.addEventListener("keydown", handleKeyDown, true);
        return () => {
            document.removeEventListener("keydown", handleKeyDown, true);
            document.removeEventListener("focusin", handleFocusIn);
            // The DOM may already have removed the closing modal; do not steal
            // focus from another modal that remains open.
            activeModals.delete(container);
            const remaining = topModal();
            const previous = previouslyFocused.current;
            if (!remaining?.contains(document.activeElement)) {
                if (previous?.isConnected && (!remaining || remaining.contains(previous))) {
                    previous.focus({ preventScroll: true });
                } else {
                    remaining?.focus({ preventScroll: true });
                }
            }
        };
        // Only re-run when `open` changes — `onClose` is read via a ref so an
        // identity change on every parent render doesn't tear down and
        // re-arm the trap (which was stealing focus back mid-interaction).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, containerRef]);
}
