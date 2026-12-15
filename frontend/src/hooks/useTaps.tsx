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
import { parseUntapBlockers } from "../utils/untap";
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
    const [untapLogPackages, setUntapLogPackages] = useState<string[]>([]);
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

    const handleUntapConfirmed = async () => {
        if (!selectedRepository) return;
        const name = selectedRepository.name;
        setShowUntapConfirm(false);
        const initialLog = t("dialogs.untapping", { name });
        setUntapLogs(initialLog);

        // Accumulate logs in a holder so the full text can be inspected on completion
        const logs = { current: initialLog };

        listeners.listen(
            "repositoryUntapProgress",
            (progress: string) => {
                setUntapLogs((prevLogs) => {
                    const next = prevLogs
                        ? `${prevLogs}\n${progress}`
                        : `${t("dialogs.untapLogs", { name })}\n${progress}`;
                    logs.current = next;
                    return next;
                });
            },
            "repositoryUntapComplete",
            async (finalMessage: string) => {
                const blockers = parseUntapBlockers(`${logs.current}\n${finalMessage}`);
                if (blockers.length > 0) {
                    // Keep the log open so the user can jump to the blocking packages
                    setUntapLogPackages(blockers);
                    return;
                }

                await optionsRef.current.refreshPackages();
                setUntapLogs(null);
                setUntapLogPackages([]);
            },
        );

        try {
            await UntapBrewRepository(name);
        } catch (error) {
            // The backend call itself failed, so no "complete" event will come
            const message = t("errors.operationFailed", { error: String(error) });
            setUntapLogs((prevLogs) => (prevLogs ? `${prevLogs}\n${message}` : message));
            listeners.stop();
        }
    };

    const closeUntapLogs = () => {
        setUntapLogs(null);
        setUntapLogPackages([]);
    };

    const handleTapConfirmed = async (tapName: string, tapURL: string) => {
        setShowTapInput(false);
        setTappingRepository(tapName);
        setTapLogs(t("dialogs.tapping", { name: tapName }));

        // Remember what exists before tapping, to announce what the tap added.
        // Best effort: if the lists cannot be read, the tap still runs and
        // only the "new packages" summary is skipped (#597).
        const [oldAllPackages, oldCasks] = await Promise.all([GetAllBrewPackages(), GetBrewCasks()]).catch(
            () => [[], []] as string[][][],
        );
        const oldFormulaNames = new Set(oldAllPackages.map(([name]: string[]) => name));
        const oldCaskNames = new Set(oldCasks.map(([name]: string[]) => name));

        listeners.listen(
            "repositoryTapProgress",
            (progress: string) => {
                setTapLogs((prevLogs) =>
                    prevLogs ? `${prevLogs}\n${progress}` : `${t("dialogs.tapLogs", { name: tapName })}\n${progress}`,
                );
            },
            "repositoryTapComplete",
            async (finalMessage: string) => {
                const isSuccess = !finalMessage.includes("❌") && !finalMessage.includes("failed");

                if (isSuccess) {
                    const [newAllPackages, newCasks] = await Promise.all([GetAllBrewPackages(), GetBrewCasks()]);
                    const newFormulae = newAllPackages
                        .map(([name]: string[]) => name)
                        .filter((n) => !oldFormulaNames.has(n));
                    const newCaskNames = newCasks.map(([name]: string[]) => name).filter((n) => !oldCaskNames.has(n));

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
            listeners.stop();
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
