import React from "react";
import { createRoot } from "react-dom/client";
import WailBrewApp from "./App";
import { ThemeProvider } from "./context/ThemeContext";
import { i18nReady } from "./i18n";
import "./style.css";

const container = document.getElementById("root");

if (!container) {
    throw new Error("Root element #root not found");
}

const root = createRoot(container);

const render = () =>
    root.render(
        <React.StrictMode>
            <ThemeProvider>
                <WailBrewApp />
            </ThemeProvider>
        </React.StrictMode>,
    );

// A missing translation chunk must not keep the window blank: English still works.
i18nReady.then(render, (error: unknown) => {
    console.error("Failed to load translations:", error);
    render();
});
