import { act, renderHook } from "@testing-library/react";
import { Window } from "@wailsio/runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    applyDisplaySize,
    changeDisplaySize,
    displaySizes,
    loadDisplaySize,
    saveDisplaySize,
    useDisplaySize,
} from "../displaySize";

vi.mock("@wailsio/runtime", () => ({ Window: { SetZoom: vi.fn(() => Promise.resolve()) } }));

const onPlatform = (userAgent: string) => vi.stubGlobal("navigator", { userAgent });

describe("display size", () => {
    beforeEach(() => {
        localStorage.clear();
        onPlatform("Macintosh; Intel Mac OS X");
    });
    afterEach(() => vi.unstubAllGlobals());

    it("zooms the window and exposes the scale to CSS", () => {
        applyDisplaySize(150);
        expect(Window.SetZoom).toHaveBeenLastCalledWith(1.5);
        expect(document.documentElement.style.getPropertyValue("--display-scale")).toBe("1.5");
    });

    it("remembers the saved size", () => {
        expect(loadDisplaySize()).toBe(100);
        saveDisplaySize(75);
        expect(loadDisplaySize()).toBe(75);
    });

    it.each(["huge", "0", "500"])("falls back to 100%% for the unknown value %s", (saved) => {
        localStorage.setItem("displaySize", saved);
        expect(loadDisplaySize()).toBe(100);
    });

    it("steps through the sizes, stops at both ends and resets", () => {
        saveDisplaySize(175);
        changeDisplaySize("in");
        changeDisplaySize("in");
        expect(loadDisplaySize()).toBe(200);
        changeDisplaySize("reset");
        expect(loadDisplaySize()).toBe(100);
        for (let i = 0; i < 4; i++) changeDisplaySize("out");
        expect(loadDisplaySize()).toBe(75);
        expect(Window.SetZoom).toHaveBeenLastCalledWith(0.75);
    });

    it("keeps an open size picker in step with the menu", () => {
        saveDisplaySize(100);
        const { result } = renderHook(() => useDisplaySize());
        act(() => changeDisplaySize("in"));
        expect(result.current).toBe(110);
    });

    it("offers no sizes below 100% on Linux", () => {
        onPlatform("X11; Linux x86_64");
        localStorage.setItem("displaySize", "75");
        expect(displaySizes()[0]).toBe(100);
        expect(loadDisplaySize()).toBe(100);
    });
});
