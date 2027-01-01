import { useCallback, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import {
    GetAllBrewPackages,
    GetBrewCasks,
    GetBrewTapInfo,
    TapBrewRepository,
    UntapBrewRepository,
} from "../../bindings/WailBrew/app";
import { NewPackagesToast, showAppToast } from "../components/AppToast";
import type { RepositoryEntry } from "../types";
import { errorMessage } from "../utils/errors";
import { useOperationListeners } from "./useOperationListeners";

interface TapsOptions {
    /** Reloads all lists (used after a tap or untap). */
    refreshPackages: () => Promise<void>;
    /** Homebrew 6: asks the user to trust a tap, then runs `retry`. */
    requestTrust: (tap: string, retry: () => void | Promise<void>) => void;
    /** Asks the user to confirm revoking trust in a tap. */
    requestUntrust: (tap: string) => void;
    onViewAllPackages: () => void;
}

/**
 * Repositories (taps): the selection, tap and untap with live output, the
 * "untap blocked by installed packages" flow, and the info dialog.
 */
export function useTaps(options: TapsOptions) {
    const { t } = useTranslation();
    const listeners = useOperationListeners();
    const optionsRef = useRef(options);
    optionsRef.current = options;

    const [selectedRepository, setSelectedRepository] = useState<RepositoryEntry | null>(null);
    const [showUntapConfirm, setShowUntapConfirm] = useState(false);
    const [showTapInput, setShowTapInput] = useState(false);
    const [untapLogs, setUntapLogs] = useState<string | null>(null);
    // Installed packages that make Homebrew refuse the untap
    const [untapLogPackages, setUntapLogPackages] = useState<string[]>([]);
    const untapListeners = useOperationListeners();
    const [tapLogs, setTapLogs] = useState<string | null>(null);
    const [tappingRepository, setTappingRepository] = useState<string | null>(null);
    const [repositoryInfoLogs, setRepositoryInfoLogs] = useState<string | null>(null);
    const [infoRepository, setInfoRepository] = useState<RepositoryEntry | null>(null);
    const [isRepositoryInfoRunning, setIsRepositoryInfoRunning] = useState(false);
    // Ignores answers to an info request the user already closed or replaced
    const infoRequestId = useRef(0);

    const clearSelectedRepository = useCallback(() => setSelectedRepository(null), []);

    const requestUntap = (repo: RepositoryEntry) => {
        setSelectedRepository(repo);
        setShowUntapConfirm(true);
    };

    const requestTrustForRepository = (repo: RepositoryEntry) => {
        setSelectedRepository(repo);
        optionsRef.current.requestTrust(repo.name, () => optionsRef.current.refreshPackages());
    };

    const requestUntrustForRepository = (repo: RepositoryEntry) => {
        setSelectedRepository(repo);
        optionsRef.current.requestUntrust(repo.name);
    };

    const runUntap = async (force: boolean) => {
        if (!selectedRepository) return;
        const name = selectedRepository.name;
        setShowUntapConfirm(false);
        setUntapLogPackages([]);

        setUntapLogs(t("dialogs.untapping", { name }));

        untapListeners.listen(
            "repositoryUntapProgress",
            (progress: string) => {
                setUntapLogs((prevLogs) =>
                    prevLogs ? `${prevLogs}\n${progress}` : `${t("dialogs.untapLogs", { name })}\n${progress}`,
                );
            },
            "repositoryUntapComplete",
            async (_, status) => {
                if (status !== "completed") return;
                await optionsRef.current.refreshPackages();
                setUntapLogs(null);
            },
            {
                repositoryUntapBlocked: (payload: string) => {
                    try {
                        const names = JSON.parse(payload);
                        if (Array.isArray(names)) setUntapLogPackages(names.map(String));
                    } catch {
                        // Without the list the log still shows Homebrew's own message
                    }
                },
            },
        );

        try {
            await UntapBrewRepository(name, force);
        } catch (error) {
            // The backend call itself failed, so no "complete" event will come
            const message = t("errors.operationFailed", { error: String(error) });
            setUntapLogs((prevLogs) => (prevLogs ? `${prevLogs}\n${message}` : message));

            untapListeners.fail();
        }
    };

    const handleUntapConfirmed = () => runUntap(false);
    /** Untaps although installed packages come from the tap (`brew untap --force`). */
    const handleForceUntap = () => runUntap(true);

    const closeUntapLogs = () => {
        setUntapLogs(null);
        setUntapLogPackages([]);
    };

    const handleTapConfirmed = async (tapName: string, tapURL: string) => {
        setShowTapInput(false);
        listeners.resetStatus();
        setTappingRepository(tapName);
        setTapLogs(t("dialogs.tapping", { name: tapName }));

        // Remember what exists before tapping, to announce what the tap added.
        // Best effort: if the lists cannot be read, the tap still runs and
        // only the "new packages" summary is skipped (#597).
        const readNames = async () => {
            const [formulae, casks] = await Promise.all([GetAllBrewPackages(), GetBrewCasks()]);
            return { formulae: new Set(formulae), casks: new Set(casks.map((cask) => cask.name)) };
        };
        const before = await readNames().catch(() => null);

        listeners.listen(
            "repositoryTapProgress",
            (progress: string) => {
                setTapLogs((prevLogs) =>
                    prevLogs ? `${prevLogs}\n${progress}` : `${t("dialogs.tapLogs", { name: tapName })}\n${progress}`,
                );
            },
            "repositoryTapComplete",
            async (_, status) => {
                if (status !== "completed") return;
                try {
                    const after = before && (await readNames());
                    const newFormulae = [...(after?.formulae ?? [])].filter((name) => !before?.formulae.has(name));
                    const newCaskNames = [...(after?.casks ?? [])].filter((name) => !before?.casks.has(name));

                    if (newFormulae.length + newCaskNames.length > 0) {
                        toast.dismiss("newPackagesDiscovered");
                        showAppToast("newPackagesDiscovered", 10000, (toastId) => (
                            <NewPackagesToast
                                toastId={toastId}
                                newFormulae={newFormulae}
                                newCasks={newCaskNames}
                                onViewAll={() => optionsRef.current.onViewAllPackages()}
                            />
                        ));
                    }
                } catch (error) {
                    console.error("Could not load new tap packages", error);
                }

                await optionsRef.current.refreshPackages();
                setTapLogs(null);
                setTappingRepository(null);
            },
            {
                // Homebrew 6: tap blocked because it is not trusted -> offer to trust and retry
                repositoryTapTrustRequired: (tap: string) => {
                    optionsRef.current.requestTrust(tap || tapName, () => handleTapConfirmed(tapName, tapURL));
                },
            },
        );

        try {
            await TapBrewRepository(tapName, tapURL);
        } catch (error) {
            const message = t("errors.operationFailed", { error: String(error) });
            setTapLogs((prevLogs) => (prevLogs ? `${prevLogs}\n${message}` : message));
            listeners.fail();
        }
    };

    const closeTapLogs = () => {
        setTapLogs(null);
        setTappingRepository(null);
    };

    const handleShowRepositoryInfo = async (repo: RepositoryEntry) => {
        const requestId = ++infoRequestId.current;
        const isCurrent = () => requestId === infoRequestId.current;
        setInfoRepository(repo);
        setIsRepositoryInfoRunning(true);
        setRepositoryInfoLogs(t("dialogs.gettingInfo", { name: repo.name }));

        try {
            const info = await GetBrewTapInfo(repo.name);
            if (isCurrent()) setRepositoryInfoLogs(info);
        } catch (error) {
            if (isCurrent())
                setRepositoryInfoLogs(
                    `${t("dialogs.repositoryInfo", { name: repo.name })}\n${t("errors.detail", { error: errorMessage(error) })}`,
                );
        } finally {
            if (isCurrent()) setIsRepositoryInfoRunning(false);
        }
    };

    const closeRepositoryInfo = () => {
        infoRequestId.current++;
        setRepositoryInfoLogs(null);
        setInfoRepository(null);
        setIsRepositoryInfoRunning(false);
    };

    return {
        /** One of its dialogs covers the app. */
        dialogOpen: Boolean(
            showUntapConfirm || untapLogs !== null || tapLogs !== null || showTapInput || infoRepository,
        ),
        tapStatus: listeners.status,
        selectedRepository,
        selectRepository: setSelectedRepository,
        clearSelectedRepository,
        showUntapConfirm,
        cancelUntap: () => setShowUntapConfirm(false),
        requestUntap,
        requestTrustForRepository,
        requestUntrustForRepository,
        handleUntapConfirmed,
        untapLogs,
        untapLogPackages,
        untapStatus: untapListeners.status,
        handleForceUntap,
        closeUntapLogs,
        showTapInput,
        openTapInput: () => setShowTapInput(true),
        closeTapInput: () => setShowTapInput(false),
        handleTapConfirmed,
        tapLogs,
        tappingRepository,
        closeTapLogs,
        infoRepository,
        repositoryInfoLogs,
        isRepositoryInfoRunning,
        handleShowRepositoryInfo,
        closeRepositoryInfo,
    };
}

export type Taps = ReturnType<typeof useTaps>;
