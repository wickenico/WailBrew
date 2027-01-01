import { useCallback, useEffect, useRef, useState } from "react";
import { GetLandingTab } from "../../bindings/WailBrew/app";
import type { View } from "../types";

/** The open view. Starts on the configured start view, and remembers the page behind the settings. */
export function useNavigation() {
    const [{ view, lastPage }, setNavigation] = useState<{
        view: View;
        lastPage: Exclude<View, "settings">;
    }>({ view: "installed", lastPage: "installed" });
    const navigatedRef = useRef(false);

    const open = useCallback((next: View) => {
        setNavigation((previous) => ({
            view: next,
            lastPage: next === "settings" ? previous.lastPage : next,
        }));
    }, []);

    const setView = useCallback(
        (next: View) => {
            navigatedRef.current = true;
            open(next);
        },
        [open],
    );

    const closeSettings = useCallback(() => {
        setNavigation((previous) =>
            previous.view === "settings" ? { ...previous, view: previous.lastPage } : previous,
        );
    }, []);

    useEffect(() => {
        let cancelled = false;
        GetLandingTab()
            .then((tab) => {
                // The user may have navigated before the setting was read.
                if (!cancelled && !navigatedRef.current && tab) open(tab as View);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [open]);

    return { view, lastPage, setView, closeSettings };
}
