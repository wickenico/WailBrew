import { useCallback, useEffect, useRef, useState } from "react";
import { onEvent } from "../utils/events";
import { type OperationStatus, parseOperationResult } from "../utils/operationResult";

/** How long progress lines are collected before the log re-renders. */
export const PROGRESS_FLUSH_MS = 100;

/**
 * Manages the "subscribe to progress + complete events, run, unsubscribe"
 * pattern around streaming brew commands.
 *
 * `listen` always drops any previous subscription first, so a second operation
 * can never receive events twice. The subscription also ends when the complete
 * handler finishes (even if it throws), on `stop`, and on unmount.
 *
 * Progress arrives as one event per output line. The first line of a burst is
 * shown at once; the following ones are handed over together every
 * PROGRESS_FLUSH_MS, so React renders the log once per batch instead of once
 * per line. An "upgrade all" with hundreds of packages stays responsive (#597).
 * Pending lines are always delivered before the complete handler runs.
 */
export function useOperationListeners() {
    const [status, setStatus] = useState<OperationStatus>();
    const unsubscribers = useRef<Array<() => void>>([]);
    const flushPending = useRef<() => void>(() => {});

    const stop = useCallback(() => {
        flushPending.current();
        for (const unsubscribe of unsubscribers.current) unsubscribe();
        unsubscribers.current = [];
    }, []);

    const listen = useCallback(
        (
            progressEvent: string,
            onProgress: (progress: string) => void,
            completeEvent: string,
            onComplete: (finalMessage: string, status: OperationStatus) => void | Promise<void>,
            /** Further events that live exactly as long as the operation (e.g. "trust required"). */
            extraEvents: Record<string, (data: string) => void> = {},
        ) => {
            stop();
            setStatus(undefined);
            const mine: Array<() => void> = [];
            unsubscribers.current = mine;

            let pending: string[] = [];
            let timer: ReturnType<typeof setTimeout> | null = null;
            const flush = () => {
                if (timer) clearTimeout(timer);
                timer = null;
                const lines = pending;
                pending = [];
                // Called back to back, so React batches them into one render.
                for (const line of lines) onProgress(line);
            };
            flushPending.current = flush;
            const handleProgress = (progress: string) => {
                if (timer === null) {
                    // Leading edge: show the line now, collect what follows.
                    onProgress(progress);
                    timer = setTimeout(flush, PROGRESS_FLUSH_MS);
                    return;
                }
                pending.push(progress);
            };

            mine.push(
                onEvent(progressEvent, handleProgress),
                ...Object.entries(extraEvents).map(([event, handler]) => onEvent(event, handler)),
                onEvent(completeEvent, async (payload: string) => {
                    flush();
                    const result = parseOperationResult(payload);
                    setStatus(result.status);
                    try {
                        await onComplete(result.message, result.status);
                    } finally {
                        // Not if the handler already stopped us and a newer operation
                        // (e.g. a retry started during a refresh) has subscribed since
                        if (unsubscribers.current === mine) stop();
                    }
                }),
            );
        },
        [stop],
    );

    useEffect(() => stop, [stop]);

    return {
        listen,
        stop,
        status,
        resetStatus: () => setStatus(undefined),
        fail: () => {
            setStatus("failed");
            stop();
        },
    };
}
