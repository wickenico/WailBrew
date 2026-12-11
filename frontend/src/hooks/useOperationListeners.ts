import { useCallback, useEffect, useRef } from "react";
import { onEvent } from "../utils/events";

/**
 * Manages the "subscribe to progress + complete events, run, unsubscribe"
 * pattern around streaming brew commands.
 *
 * `listen` always drops any previous subscription first, so a second operation
 * can never receive events twice. The subscription also ends when the complete
 * handler finishes (even if it throws), on `stop`, and on unmount.
 */
export function useOperationListeners() {
    const unsubscribers = useRef<Array<() => void>>([]);

    const stop = useCallback(() => {
        for (const unsubscribe of unsubscribers.current) unsubscribe();
        unsubscribers.current = [];
    }, []);

    const listen = useCallback(
        (
            progressEvent: string,
            onProgress: (progress: string) => void,
            completeEvent: string,
            onComplete: (finalMessage: string) => void | Promise<void>,
            /** Further events that live exactly as long as the operation (e.g. "trust required"). */
            extraEvents: Record<string, (data: string) => void> = {},
        ) => {
            stop();
            unsubscribers.current = [
                onEvent(progressEvent, onProgress),
                ...Object.entries(extraEvents).map(([event, handler]) => onEvent(event, handler)),
                onEvent(completeEvent, async (finalMessage: string) => {
                    try {
                        await onComplete(finalMessage);
                    } finally {
                        stop();
                    }
                }),
            ];
        },
        [stop],
    );

    useEffect(() => stop, [stop]);

    return { listen, stop };
}
