/**
 * jsdom has no layout, so the real virtualizer mounts no rows. This stand-in
 * "virtualizes" everything: every row is visible.
 *
 * Use it with:
 *   vi.mock("@tanstack/react-virtual", async () => await import("../../test/virtualizer"));
 */
const ROW_HEIGHT = 41;

export function useVirtualizer({ count }: { count: number }) {
    return {
        getVirtualItems: () =>
            Array.from({ length: count }, (_, index) => ({
                index,
                key: index,
                start: index * ROW_HEIGHT,
                end: (index + 1) * ROW_HEIGHT,
                size: ROW_HEIGHT,
            })),
        getTotalSize: () => count * ROW_HEIGHT,
        measureElement: () => {},
        measure: () => {},
        scrollToIndex: () => {},
    };
}
