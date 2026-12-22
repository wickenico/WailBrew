import type React from "react";
import { createContext, useContext, useEffect, useState } from "react";
import { SetWindowTheme } from "../../bindings/WailBrew/app";

type Theme = "dark" | "light";
export type ThemePreference = Theme | "system";

interface ThemeContextType {
    theme: Theme;
    preference: ThemePreference;
    setPreference: (value: ThemePreference) => void;
    toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function systemTheme(): Theme {
    return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [preference, setPreference] = useState<ThemePreference>(() => {
        try {
            const saved = localStorage.getItem("theme");
            if (saved === "dark" || saved === "light" || saved === "system") return saved;
        } catch {
            // Retain the default theme when storage is unavailable.
        }
        return "dark";
    });
    const [osTheme, setOsTheme] = useState(systemTheme);
    const theme = preference === "system" ? osTheme : preference;

    useEffect(() => {
        const media = window.matchMedia?.("(prefers-color-scheme: dark)");
        if (!media) return;
        const update = () => setOsTheme(media.matches ? "dark" : "light");
        update();
        media.addEventListener("change", update);
        return () => media.removeEventListener("change", update);
    }, []);

    useEffect(() => {
        try {
            localStorage.setItem("theme", preference);
        } catch {
            // The session still retains the preference.
        }
    }, [preference]);

    useEffect(() => {
        document.documentElement.setAttribute("data-theme", theme);
        SetWindowTheme(theme === "dark").catch(() => {});
    }, [theme]);

    const toggleTheme = () => setPreference(theme === "dark" ? "light" : "dark");

    return (
        <ThemeContext.Provider value={{ theme, preference, setPreference, toggleTheme }}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => {
    const context = useContext(ThemeContext);
    if (context === undefined) {
        throw new Error("useTheme must be used within a ThemeProvider");
    }
    return context;
};
