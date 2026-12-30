import { fireEvent, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { changeDisplaySize } from "../../utils/displaySize";
import { useKeyboardShortcuts } from "../useKeyboardShortcuts";

vi.mock("../../utils/displaySize");

beforeEach(() => {
    vi.clearAllMocks();
    renderHook(() => useKeyboardShortcuts({ current: null }));
});

it("zooms in with Cmd+= and keeps the menu from handling it again", () => {
    // fireEvent returns false when the default action was prevented.
    expect(fireEvent.keyDown(window, { key: "=", metaKey: true })).toBe(false);
    expect(changeDisplaySize).toHaveBeenCalledExactlyOnceWith("in");
});

it("leaves Cmd++ to the menu and = to text fields", () => {
    expect(fireEvent.keyDown(window, { key: "+", metaKey: true, shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(window, { key: "=" })).toBe(true);
    expect(changeDisplaySize).not.toHaveBeenCalled();
});
