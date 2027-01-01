import { useCallback, useEffect, useRef, useState } from "react";
import { GetLandingTab } from "../../bindings/WailBrew/app";
import type { View } from "../types";

/** Views outside the sidebar. Closing one returns to the page behind it. */
type TemporaryView = "settings" | "history";
export const isTemporaryView = (view: View): view is TemporaryView => view === "settings" || view === "history";

/** The open view. Starts on the configured start view, and remembers the page behind a temporary view. */
export function useNavigation() {
    const [{ view, lastPage }, setNavigation] = useState<{
        view: View;
        lastPage: Exclude<View, TemporaryView>;
    }>({ view: "installed", lastPage: "installed" });
    const navigatedRef = useRef(false);

    const open = useCallback((next: View) => {
        setNavigation((previous) => ({
            view: next,
            lastPage: isTemporaryView(next) ? previous.lastPage : next,
        }));
    }, []);

    const setView = useCallback(
        (next: View) => {
            navigatedRef.current = true;
            open(next);
        },
        [open],
    );

    const closeTemporaryView = useCallback(() => {
        setNavigation((previous) =>
            isTemporaryView(previous.view) ? { ...previous, view: previous.lastPage } : previous,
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

    return { view, lastPage, setView, closeTemporaryView };
}
