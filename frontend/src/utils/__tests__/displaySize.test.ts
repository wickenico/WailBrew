import { Window } from "@wailsio/runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyDisplaySize, displaySizes, loadDisplaySize, saveDisplaySize } from "../displaySize";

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

    it("offers no sizes below 100% on Linux", () => {
        onPlatform("X11; Linux x86_64");
        localStorage.setItem("displaySize", "75");
        expect(displaySizes()[0]).toBe(100);
        expect(loadDisplaySize()).toBe(100);
    });
});
