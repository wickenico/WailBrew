import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emit, listenerCount, resetEventBus } from "../../test/eventBus";
import { PROGRESS_FLUSH_MS, useOperationListeners } from "../useOperationListeners";

vi.mock("../../utils/events", async () => await import("../../test/eventBus"));

describe("useOperationListeners", () => {
    beforeEach(() => resetEventBus());

    it("delivers progress and unsubscribes after completion", async () => {
        const { result } = renderHook(() => useOperationListeners());
        const progress = vi.fn();
        const complete = vi.fn();
        result.current.listen("p", progress, "c", complete);

        await emit("p", "line 1");
        await emit("c", JSON.stringify({ message: "done", status: "completed" }));
        expect(progress).toHaveBeenCalledWith("line 1");
        expect(complete).toHaveBeenCalledWith("done", "completed");

        await emit("p", "late");
        expect(progress).toHaveBeenCalledTimes(1);
        expect(listenerCount("c")).toBe(0);
    });

    it("batches progress lines and flushes them before completion", async () => {
        vi.useFakeTimers();
        try {
            const { result } = renderHook(() => useOperationListeners());
            const progress = vi.fn();
            const complete = vi.fn(() => {
                // Every line arrived before the complete handler runs
                expect(progress).toHaveBeenCalledTimes(5);
            });
            result.current.listen("p", progress, "c", complete);

            await emit("p", "1");
            expect(progress).toHaveBeenCalledTimes(1); // first line at once
            await emit("p", "2");
            await emit("p", "3");
            expect(progress).toHaveBeenCalledTimes(1); // the rest is collected
            vi.advanceTimersByTime(PROGRESS_FLUSH_MS);
            expect(progress.mock.calls.map(([line]) => line)).toEqual(["1", "2", "3"]);

            await emit("p", "4");
            await emit("p", "5");
            await emit("c", JSON.stringify({ message: "done", status: "completed" }));
            expect(progress.mock.calls.map(([line]) => line)).toEqual(["1", "2", "3", "4", "5"]);
            expect(complete).toHaveBeenCalledWith("done", "completed");
        } finally {
            vi.useRealTimers();
        }
    });

    it("drops the previous subscription when a new operation starts", async () => {
        const { result } = renderHook(() => useOperationListeners());
        const first = vi.fn();
        const second = vi.fn();
        result.current.listen("p", first, "c", vi.fn());
        result.current.listen("p", second, "c", vi.fn());

        await emit("p", "x");
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledWith("x");
    });

    it("keeps a newer subscription when the old complete handler stops first and a retry subscribes meanwhile", async () => {
        const { result } = renderHook(() => useOperationListeners());
        const retryProgress = vi.fn();
        result.current.listen("p", vi.fn(), "c", async () => {
            result.current.stop();
            // a retry started during the refresh
            result.current.listen("p", retryProgress, "c", vi.fn());
        });

        await emit("c", JSON.stringify({ message: "first done", status: "completed" }));
        await emit("p", "retry output");
        expect(retryProgress).toHaveBeenCalledWith("retry output");
    });

    it("unsubscribes everything on unmount", () => {
        const { result, unmount } = renderHook(() => useOperationListeners());
        result.current.listen("p", vi.fn(), "c", vi.fn(), { extra: vi.fn() });
        expect(listenerCount("extra")).toBe(1);
        unmount();
        expect(listenerCount("p")).toBe(0);
        expect(listenerCount("extra")).toBe(0);
    });
});
