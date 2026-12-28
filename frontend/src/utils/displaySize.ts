import { Window } from "@wailsio/runtime";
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

/** Zooms the whole window, like the page zoom of a browser. */
export function applyDisplaySize(size: number) {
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
