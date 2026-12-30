import { AlertTriangle } from "lucide-react";
import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { NewPackagesToast, showAppToast, ToastCard } from "../components/AppToast";
import { changeDisplaySize, type DisplaySizeChange } from "../utils/displaySize";
import { onEvent } from "../utils/events";
import { isXcodeLicenseError } from "../utils/xcodeLicense";

const refreshErrorToast = "session-log-refresh-error";

interface BackendEventOptions {
    inOutdatedView: boolean;
    setView: (view: string) => void;
    clearSelection: () => void;
    refreshPackages: () => Promise<void>;
    requestTrust: (tap: string, retry: () => void | Promise<void>) => void;
    showAbout: () => void;
    showUpdate: () => void;
    showRestart: () => void;
    toggleShortcuts: () => void;
    openSessionLogs: () => void | Promise<void>;
    /** "New packages" toasts only belong to the first load, not to manual refreshes. */
    isInitialLoad: () => boolean;
}

/** Events the Go backend pushes: menu actions, tap trust, session log errors, new packages. */
export function useBackendEvents(options: BackendEventOptions) {
    const { t } = useTranslation();
    const optionsRef = useRef(options);
    optionsRef.current = options;

    // A refresh error can arrive before the list or while changing views.
    // The Outdated view explains it inline. Keep unrelated log alerts visible.
    useEffect(() => {
        if (options.inOutdatedView) toast.dismiss(refreshErrorToast);
    }, [options.inOutdatedView]);

    // biome-ignore lint/correctness/useExhaustiveDependencies: subscribed once; handlers read the latest options
    useEffect(() => {
        const o = () => optionsRef.current;
        const unsubscribers = [
            onEvent("setView", (data: string) => {
                o().setView(data);
                if (data !== "settings") o().clearSelection();
            }),
            onEvent("refreshPackages", () => {
                window.location.reload();
            }),
            onEvent("refreshPackagesData", () => {
                void o().refreshPackages();
            }),
            // Homebrew 5.1.15+: a list failed because a tap is not trusted. The
            // backend only emits this when `brew trust` actually exists, so the
            // prompt is never offered where it could not be carried out.
            onEvent("packageListTrustRequired", (payload: string) => {
                let tap = "";
                try {
                    tap = (JSON.parse(payload) as { tap?: string }).tap || "";
                } catch {
                    tap = "";
                }
                if (tap) o().requestTrust(tap, () => o().refreshPackages());
            }),
            onEvent("showAbout", () => o().showAbout()),
            onEvent("checkForUpdates", () => o().showUpdate()),
            onEvent("wailbrewUpdated", () => o().showRestart()),
            onEvent("changeDisplaySize", (change: DisplaySizeChange) => changeDisplaySize(change)),
            onEvent("showShortcuts", () => o().toggleShortcuts()),
            onEvent("showSessionLogs", () => o().openSessionLogs()),
            onEvent("sessionLogError", (entry: string) => {
                if (isXcodeLicenseError(entry)) return;
                const refreshFailed =
                    entry.startsWith("ERROR: brew update failed:") ||
                    /^ERROR: Command timed out after [^:]+: brew \[update\]$/.test(entry);
                if (refreshFailed && o().inOutdatedView) return;
                showAppToast(refreshFailed ? refreshErrorToast : "session-log-error", 8000, (toastId) => (
                    <ToastCard
                        toastId={toastId}
                        icon={<AlertTriangle size={20} color="var(--error-color)" />}
                        title={t("toast.sessionLogError")}
                        action={{ label: t("toast.viewSessionLogs"), onClick: () => o().openSessionLogs() }}
                    />
                ));
            }),
            onEvent("newPackagesDiscovered", (data: string) => {
                try {
                    const { newFormulae = [], newCasks = [] } = JSON.parse(data);
                    const totalNew = newFormulae.length + newCasks.length;

                    if (totalNew > 0 && o().isInitialLoad()) {
                        // Dismiss any existing new packages toast to prevent duplicates
                        toast.dismiss("newPackagesDiscovered");

                        showAppToast("newPackagesDiscovered", 10000, (toastId) => (
                            <NewPackagesToast
                                toastId={toastId}
                                newFormulae={newFormulae}
                                newCasks={newCasks}
                                onViewAll={() => o().setView("all")}
                            />
                        ));
                    }
                } catch (error) {
                    console.error("Failed to parse new packages data:", error);
                }
            }),
        ];
        return () => {
            for (const unsubscribe of unsubscribers) unsubscribe();
        };
    }, []);
}
