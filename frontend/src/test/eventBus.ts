/**
 * In-memory stand-in for `utils/events`, so tests can push backend events
 * (streamed brew output, completion, "trust required" ...) into hooks.
 *
 * Use it with:
 *   vi.mock("../../utils/events", async () => await import("../../test/eventBus"));
 */
const listeners = new Map<string, Set<(data: unknown) => void>>();

export function onEvent<T = unknown>(name: string, callback: (data: T) => void): () => void {
    const set = listeners.get(name) ?? new Set();
    const wrapped = callback as (data: unknown) => void;
    set.add(wrapped);
    listeners.set(name, set);
    return () => {
        set.delete(wrapped);
    };
}

/** Delivers an event to everything subscribed right now; resolves once async handlers settled. */
export async function emit(name: string, data?: unknown): Promise<void> {
    const handlers = [...(listeners.get(name) ?? [])];
    await Promise.all(handlers.map((handler) => handler(data)));
}

export function listenerCount(name: string): number {
    return listeners.get(name)?.size ?? 0;
}

export function resetEventBus(): void {
    listeners.clear();
}
