import { Window } from "@wailsio/runtime";
import { useSyncExternalStore } from "react";
import { isMacPlatform } from "./shortcuts";

const STORAGE_KEY = "displaySize";
const DEFAULT_SIZE = 100;
const ALL_SIZES = [75, 90, DEFAULT_SIZE, 110, 125, 150, 175, 200];

/** Selectable display sizes in percent. Wails keeps the frameless Linux window at 100% or above. */
export const displaySizes = () => (isMacPlatform() ? ALL_SIZES : ALL_SIZES.filter((size) => size >= DEFAULT_SIZE));

export function loadDisplaySize(): number {
    try {
        const saved = Number(localStorage.getItem(STORAGE_KEY));
        if (displaySizes().includes(saved)) return saved;
    } catch {
        // Retain the default size when storage is unavailable.
    }
    return DEFAULT_SIZE;
}

/** The size in use; it can differ from the saved one when storage is unavailable. */
let current: number | null = null;
const listeners = new Set<() => void>();
const currentDisplaySize = () => current ?? loadDisplaySize();

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** The size in use, also when it is changed from the menu. */
export const useDisplaySize = () => useSyncExternalStore(subscribe, currentDisplaySize);

/** Zooms the whole window, like the page zoom of a browser. */
export function applyDisplaySize(size: number) {
    current = size;
    for (const listener of listeners) listener();
    const scale = size / 100;
    // Lets styles next to the native traffic lights, which don't zoom, undo the scale.
    document.documentElement.style.setProperty("--display-scale", String(scale));
    Window.SetZoom(scale).catch((error: unknown) => console.error("Failed to set the display size:", error));
}

export function saveDisplaySize(size: number) {
    applyDisplaySize(size);
    try {
        localStorage.setItem(STORAGE_KEY, String(size));
    } catch {
        // The session still retains the size.
    }
}

export type DisplaySizeChange = "in" | "out" | "reset";

/** Goes to the next larger or smaller size, or back to 100%. */
export function changeDisplaySize(change: DisplaySizeChange) {
    if (change === "reset") {
        saveDisplaySize(DEFAULT_SIZE);
        return;
    }
    const sizes = displaySizes();
    const next = sizes[sizes.indexOf(currentDisplaySize()) + (change === "in" ? 1 : -1)];
    if (next !== undefined) saveDisplaySize(next);
}
