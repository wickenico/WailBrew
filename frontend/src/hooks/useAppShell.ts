import { Window } from "@wailsio/runtime";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    GetAppVersion,
    GetSessionLogEntries,
    SaveWindowGeometry,
    SetDockBadgeCount,
    SetDockBadgeCountSync,
    SetLanguage,
} from "../../bindings/WailBrew/app";
import { mapToSupportedLanguage } from "../i18n/languageUtils";

/**
 * Things that tie the window to the backend: persisted window geometry, backend
 * language, app version, the Dock badge, and the session log dialog.
 */
export function useAppShell(updatableCount: number) {
    const { i18n } = useTranslation();
    const [loadedAppVersion, setAppVersion] = useState<string | null>(null);
    const [showSessionLogs, setShowSessionLogs] = useState(false);
    const [sessionLogs, setSessionLogs] = useState<string[]>([]);
    const lastSyncedLanguage = useRef<string | null>(null);

    // Persist window geometry on resize/move so it survives force-quits and
    // crashes (where the Go shutdown hook may not run). Debounced to avoid
    // flooding the config writer during a drag.
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const persist = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(async () => {
                try {
                    const [size, pos, maximised] = await Promise.all([
                        Window.Size(),
                        Window.Position(),
                        Window.IsMaximised(),
                    ]);
                    await SaveWindowGeometry(size.width, size.height, pos.x, pos.y, maximised);
                } catch (err) {
                    console.error("Failed to persist window geometry:", err);
                }
            }, 500);
        };
        window.addEventListener("resize", persist);
        return () => {
            window.removeEventListener("resize", persist);
            if (timer) clearTimeout(timer);
        };
    }, []);

    useEffect(() => {
        GetAppVersion()
            .then(setAppVersion)
            .catch((err) => {
                console.error("Failed to get app version:", err);
            });
    }, []);

    useEffect(() => {
        const normalizedLanguage = mapToSupportedLanguage(i18n.resolvedLanguage ?? i18n.language);
        if (lastSyncedLanguage.current === normalizedLanguage) return;

        let cancelled = false;
        const syncLanguage = async () => {
            try {
                await SetLanguage(normalizedLanguage);
                if (!cancelled) lastSyncedLanguage.current = normalizedLanguage;
            } catch (err) {
                console.error("Failed to sync backend language:", err);
            }
        };

        void syncLanguage();
        return () => {
            cancelled = true;
        };
    }, [i18n.language, i18n.resolvedLanguage]);

    // Dock badge shows the number of updatable packages
    useEffect(() => {
        const updateBadge = async () => {
            console.log(`[WailBrew] Updating dock badge to: ${updatableCount}`);
            try {
                // Try async version first
                await SetDockBadgeCount(updatableCount);
                console.log("[WailBrew] Dock badge set successfully (async)");
            } catch (err) {
                console.error("[WailBrew] Failed to update dock badge (async):", err);

                // Try sync version as fallback
                try {
                    await SetDockBadgeCountSync(updatableCount);
                    console.log("[WailBrew] Dock badge set successfully (sync fallback)");
                } catch (error_) {
                    console.error("[WailBrew] Failed to update dock badge (sync):", error_);
                }
            }
        };
        void updateBadge();
    }, [updatableCount]);

    const openSessionLogs = async () => {
        try {
            const logs = await GetSessionLogEntries();
            setSessionLogs(logs || []);
        } catch (error) {
            console.error("Failed to get session logs:", error);
            setSessionLogs([i18n.t("errors.loadSessionLogs")]);
        }
        setShowSessionLogs(true);
    };

    return {
        appVersion: loadedAppVersion ?? "0.5.0",
        loadedAppVersion,
        showSessionLogs,
        sessionLogs,
        openSessionLogs,
        closeSessionLogs: () => {
            setShowSessionLogs(false);
            setSessionLogs([]);
        },
    };
}
