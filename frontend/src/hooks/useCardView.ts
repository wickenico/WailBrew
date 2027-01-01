import { useState } from "react";

const STORAGE_KEY = "wailbrew_package_view";

/** Whether package lists show cards instead of a table; remembered across launches. */
export function useCardView() {
    const [cards, setCards] = useState(() => {
        try {
            return localStorage.getItem(STORAGE_KEY) === "cards";
        } catch {
            return false;
        }
    });
    const changeCards = (value: boolean) => {
        setCards(value);
        try {
            localStorage.setItem(STORAGE_KEY, value ? "cards" : "list");
        } catch {
            // The current session still retains the preference.
        }
    };
    return [cards, changeCards] as const;
}
