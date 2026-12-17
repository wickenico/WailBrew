import { act, renderHook } from "@testing-library/react";
import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSidebar } from "../useSidebar";

vi.mock("@wailsio/runtime", () => ({
    System: { Environment: () => Promise.resolve({ OS: "linux" }) },
}));

const key = (k: string) => ({ key: k, preventDefault: vi.fn() }) as unknown as React.KeyboardEvent;

describe("useSidebar keyboard resize", () => {
    beforeEach(() => localStorage.clear());

    it("resizes with the arrow keys and persists the width", async () => {
        const { result } = renderHook(() => useSidebar());
        await act(async () => {});
        expect(result.current.sidebarWidth).toBe(220);

        act(() => result.current.handleResizeKeyDown(key("ArrowRight")));
        expect(result.current.sidebarWidth).toBe(236);
        expect(localStorage.getItem("sidebarWidth")).toBe("236");

        act(() => result.current.handleResizeKeyDown(key("ArrowLeft")));
        expect(result.current.sidebarWidth).toBe(220);
    });

    it("jumps to the limits with Home/End and never leaves them", async () => {
        const { result } = renderHook(() => useSidebar());
        await act(async () => {});

        act(() => result.current.handleResizeKeyDown(key("End")));
        expect(result.current.sidebarWidth).toBe(result.current.maxWidth);
        act(() => result.current.handleResizeKeyDown(key("ArrowRight")));
        expect(result.current.sidebarWidth).toBe(result.current.maxWidth);

        act(() => result.current.handleResizeKeyDown(key("Home")));
        expect(result.current.sidebarWidth).toBe(result.current.minWidth);
        act(() => result.current.handleResizeKeyDown(key("ArrowLeft")));
        expect(result.current.sidebarWidth).toBe(result.current.minWidth);
    });

    it("ignores unrelated keys", async () => {
        const { result } = renderHook(() => useSidebar());
        await act(async () => {});
        const event = key("a");
        act(() => result.current.handleResizeKeyDown(event));
        expect(result.current.sidebarWidth).toBe(220);
        expect(event.preventDefault).not.toHaveBeenCalled();
    });
});
