import { afterAll } from "vitest";

// The Wails runtime polls with an interval from the moment it is imported. If a
// test file finishes first, the poll runs without a `window` and fails the whole
// run, so stop what is left. This file has to load before the runtime does.
const intervals = new Set<ReturnType<typeof setInterval>>();
const startInterval = globalThis.setInterval;

globalThis.setInterval = ((...args: Parameters<typeof setInterval>) => {
    const id = startInterval(...args);
    intervals.add(id);
    return id;
}) as typeof setInterval;

afterAll(() => {
    for (const id of intervals) clearInterval(id);
});
