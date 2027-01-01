import { onEvent } from "./events";
import { type OperationResult, parseOperationResult } from "./operationResult";

/** How long progress lines are collected before the log re-renders. */
export const PROGRESS_FLUSH_MS = 100;

/**
 * Runs a backend call that reports its output as `progressEvent` lines and
 * resolves with its result. Lines are handed over in batches, so a long log
 * does not re-render once per line.
 */
export async function streamCommand(
    progressEvent: string,
    run: () => PromiseLike<string>,
    onOutput: (text: string) => void,
): Promise<OperationResult> {
    let pending: string[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
        if (timer) clearTimeout(timer);
        timer = null;
        if (pending.length > 0) onOutput(pending.join("\n"));
        pending = [];
    };
    const unlisten = onEvent(progressEvent, (line: string) => {
        pending.push(line);
        timer ??= setTimeout(flush, PROGRESS_FLUSH_MS);
    });
    try {
        return parseOperationResult(await run());
    } finally {
        unlisten();
        flush();
    }
}
