import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdoptBrewCask, CanModifyApp, InstallBrewPackage } from "../../bindings/WailBrew/app";
import type { AdoptableApp, AdoptCandidate, PackageEntry } from "../types";
import { adoptNeedsReplace, displayCaskVersion } from "../utils/adopt";
import { useHideableOperation } from "./useHideableOperation";
import { useOperationListeners } from "./useOperationListeners";

interface InstallOptions {
    selectedPackage: PackageEntry | null;
    selectPackage: (pkg: PackageEntry) => void;
    /** Reloads all lists after an install/adopt. */
    refreshPackages: () => Promise<void>;
    /** Rescans the adoptable apps after an adopt run. */
    rescanAdoptable: () => void;
    /** Homebrew 6: asks the user to trust a tap, then runs `retry`. */
    requestTrust: (tap: string, retry: () => void | Promise<void>) => void;
    /** Shows the already-running install instead of starting a second one. */
    revealIfRunning: (isRunning: boolean, op: ReturnType<typeof useHideableOperation>, messageKey: string) => boolean;
}

interface AdoptPrompt {
    app: AdoptableApp;
    candidate: AdoptCandidate;
    replace: boolean;
}

/**
 * Installing a package and adopting an existing app into a cask. Both stream
 * through the same install log dialog, so they share one running state.
 */
export function useInstallOperation(options: InstallOptions) {
    const { t } = useTranslation();
    const listeners = useOperationListeners();
    const optionsRef = useRef(options);
    optionsRef.current = options;

    const [showInstallConfirm, setShowInstallConfirm] = useState(false);
    const [installLogs, setInstallLogs] = useState<string | null>(null);
    const [isInstallRunning, setIsInstallRunning] = useState(false);
    // Fixed when the operation starts, so selecting another package doesn't relabel the dialog
    const [installLogTitle, setInstallLogTitle] = useState<string | null>(null);
    const [adoptPrompt, setAdoptPrompt] = useState<AdoptPrompt | null>(null);
    // Name of the app macOS' App Management protection blocked, if any.
    const [appManagementBlockedApp, setAppManagementBlockedApp] = useState<string | null>(null);

    // Closing the log while it runs only hides it; the title bar offers a way back (#542)
    const installOp = useHideableOperation(isInstallRunning, () => {
        setInstallLogs(null);
        setInstallLogTitle(null);
    });
    // Identifies the current run so a superseded one (e.g. replaced by the
    // retry after trusting a tap) can't mark the new one as finished.
    const installRunIdRef = useRef(0);

    const revealRunningInstall = () =>
        optionsRef.current.revealIfRunning(isInstallRunning, installOp, "dialogs.installAlreadyRunning");

    const handleInstallPackage = (pkg: PackageEntry) => {
        if (revealRunningInstall()) return;
        optionsRef.current.selectPackage(pkg);
        setShowInstallConfirm(true);
    };

    // isTrustRetry: re-run after trusting a tap. The blocked install may still be
    // finishing up (refreshing lists), so it doesn't count as a running install.
    const handleInstallConfirmed = async (isTrustRetry = false) => {
        const { selectedPackage } = optionsRef.current;
        if (!selectedPackage) return;
        setShowInstallConfirm(false);
        if (!isTrustRetry && revealRunningInstall()) return;
        const packageName = selectedPackage.name;
        const runId = ++installRunIdRef.current;
        setInstallLogTitle(t("dialogs.installLogs", { name: packageName }));
        installOp.setIsHidden(false);
        installOp.resultRef.current = null;
        setInstallLogs(t("dialogs.installing", { name: packageName }));
        setIsInstallRunning(true);

        listeners.listen(
            "packageInstallProgress",
            (progress: string) => {
                setInstallLogs((prevLogs) =>
                    prevLogs
                        ? `${prevLogs}\n${progress}`
                        : `${t("dialogs.installLogs", { name: packageName })}\n${progress}`,
                );
            },
            "packageInstallComplete",
            async (finalMessage: string) => {
                // Unsubscribe first so a trust retry started during the refresh below
                // doesn't feed its events into this install
                listeners.stop();
                if (runId !== installRunIdRef.current) return;
                installOp.resultRef.current = finalMessage;

                await optionsRef.current
                    .refreshPackages()
                    .catch((error) => console.error("Refresh after install failed", error));

                if (runId === installRunIdRef.current) {
                    setIsInstallRunning(false);
                }
            },
            {
                // Homebrew 6: install blocked because the package's tap is not trusted
                packageInstallTrustRequired: (payload: string) => {
                    let tap = "";
                    try {
                        tap = (JSON.parse(payload) as { tap?: string }).tap || "";
                    } catch {
                        tap = "";
                    }
                    if (tap) optionsRef.current.requestTrust(tap, () => handleInstallConfirmed(true));
                },
            },
        );

        try {
            await InstallBrewPackage(packageName, selectedPackage.isCask ?? false);
        } catch (error) {
            // A newer run owns the listeners now; only tear down our own
            if (runId !== installRunIdRef.current) return;
            listeners.fail();
            const errorMsg = t("errors.operationFailed", { error: String(error) });
            installOp.resultRef.current = errorMsg;
            setInstallLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsInstallRunning(false);
        }
    };

    const handleAdoptApp = async (app: AdoptableApp, candidate: AdoptCandidate) => {
        if (revealRunningInstall()) return;
        // Homebrew changes the app's permissions after adopting it. Without the
        // App Management permission macOS blocks that and brew rolls back, so
        // check up front instead of letting the user wait for the download.
        if (!(await CanModifyApp(app.path))) {
            setAppManagementBlockedApp(app.appName);
            return;
        }
        setAdoptPrompt({ app, candidate, replace: adoptNeedsReplace(candidate) });
    };

    // Runs `brew install --cask --adopt` (or --force when replace is set) through
    // the install log dialog. If Homebrew refuses to adopt because the existing
    // app differs from the cask, the replace confirmation is offered afterwards.
    const handleAdoptConfirmed = async () => {
        if (!adoptPrompt) return;
        const { app, candidate, replace } = adoptPrompt;
        setAdoptPrompt(null);
        if (revealRunningInstall()) return;
        const token = candidate.token;
        const runId = ++installRunIdRef.current;
        let mismatch = false;
        let appManagementBlocked = false;
        setInstallLogTitle(t("dialogs.adoptLogs", { name: app.appName }));
        installOp.setIsHidden(false);
        installOp.resultRef.current = null;
        setInstallLogs(t("dialogs.adopting", { app: app.appName, name: token }));
        setIsInstallRunning(true);

        listeners.listen(
            "packageInstallProgress",
            (progress: string) => {
                setInstallLogs((prevLogs) => (prevLogs ? `${prevLogs}\n${progress}` : progress));
            },
            "packageInstallComplete",
            async (finalMessage: string) => {
                listeners.stop();
                if (runId !== installRunIdRef.current) return;
                installOp.resultRef.current = finalMessage;

                await optionsRef.current
                    .refreshPackages()
                    .catch((error) => console.error("Refresh after install failed", error));
                optionsRef.current.rescanAdoptable();

                if (runId === installRunIdRef.current) {
                    setIsInstallRunning(false);
                }
                if (appManagementBlocked) {
                    setAppManagementBlockedApp(app.appName);
                } else if (mismatch) {
                    setAdoptPrompt({ app, candidate, replace: true });
                }
            },
            {
                packageAdoptMismatch: () => {
                    mismatch = true;
                },
                packageAppManagementRequired: () => {
                    appManagementBlocked = true;
                },
            },
        );

        try {
            await AdoptBrewCask(token, replace);
        } catch (error) {
            if (runId !== installRunIdRef.current) return;
            listeners.fail();
            const errorMsg = t("errors.operationFailed", { error: String(error) });
            installOp.resultRef.current = errorMsg;
            setInstallLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsInstallRunning(false);
        }
    };

    const adoptPromptMessage = (): string => {
        if (!adoptPrompt) return "";
        const { app, candidate, replace } = adoptPrompt;
        const params = {
            app: app.appName,
            name: candidate.token,
            installed: app.version || "?",
            version: displayCaskVersion(candidate.version),
        };
        if (replace && adoptNeedsReplace(candidate)) return t("dialogs.confirmAdoptReplaceOlder", params);
        if (replace) return t("dialogs.confirmAdoptReplace", params);
        if (candidate.matchKind === "name") return t("dialogs.confirmAdoptUncertain", params);
        if (!candidate.autoUpdates && candidate.versionStatus !== "same")
            return t("dialogs.confirmAdoptMismatch", params);
        return t("dialogs.confirmAdopt", params);
    };

    const closeInstallLogs = () => {
        // While brew is still running, only hide the dialog (#542)
        if (isInstallRunning) {
            installOp.setIsHidden(true);
            return;
        }
        setInstallLogs(null);
        setInstallLogTitle(null);
    };

    return {
        /** One of its dialogs covers the app. */
        dialogOpen: Boolean(
            showInstallConfirm ||
                adoptPrompt ||
                appManagementBlockedApp ||
                (installLogs !== null && !installOp.isHidden),
        ),
        installStatus: listeners.status,
        showInstallConfirm,
        installLogs,
        installLogTitle,
        isInstallRunning,
        installOp,
        adoptPrompt,
        appManagementBlockedApp,
        handleInstallPackage,
        handleInstallConfirmed,
        handleAdoptApp,
        handleAdoptConfirmed,
        adoptPromptMessage,
        closeInstallLogs,
        hideInstallConfirm: () => setShowInstallConfirm(false),
        dismissAdoptPrompt: () => setAdoptPrompt(null),
        dismissAppManagementBlocked: () => setAppManagementBlockedApp(null),
    };
}

export type InstallOperation = ReturnType<typeof useInstallOperation>;
