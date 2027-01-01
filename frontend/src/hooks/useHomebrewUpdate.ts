import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckHomebrewUpdate, GetHomebrewVersion, UpdateHomebrew } from "../../bindings/WailBrew/app";
import { errorMessage } from "../utils/errors";
import { onEvent } from "../utils/events";
import { parseOperationResult } from "../utils/operationResult";

/** Homebrew itself: installed version, whether an update exists (checked when the view opens), and `brew update` output. */
export function useHomebrewUpdate(active: boolean) {
    const { t } = useTranslation();
    const [homebrewLog, setHomebrewLog] = useState("");
    const [homebrewVersion, setHomebrewVersion] = useState("");
    const [isUpdatingHomebrew, setIsUpdatingHomebrew] = useState(false);
    const [homebrewUpdateStatus, setHomebrewUpdateStatus] = useState<{
        isUpToDate: boolean | null;
        latestVersion: string | null;
    }>({ isUpToDate: null, latestVersion: null });

    const refreshStatus = async () => {
        const updateInfo = await CheckHomebrewUpdate();
        if (updateInfo) {
            setHomebrewUpdateStatus({
                isUpToDate: updateInfo.isUpToDate as boolean,
                latestVersion: updateInfo.latestVersion as string,
            });
        }
        return updateInfo;
    };

    // biome-ignore lint/correctness/useExhaustiveDependencies: refreshStatus only uses stable setters
    useEffect(() => {
        if (!active) return;
        const checkVersion = async () => {
            try {
                setHomebrewVersion(await GetHomebrewVersion());
                const updateInfo = await refreshStatus();
                // Refresh version if it was updated
                if (updateInfo && !updateInfo.isUpToDate) {
                    setHomebrewVersion(await GetHomebrewVersion());
                }
            } catch (error) {
                console.error("Failed to check Homebrew version:", error);
                setHomebrewVersion("N/A");
            }
        };
        void checkVersion();
    }, [active, t]);

    const updateHomebrew = async () => {
        // One `brew update` at a time; a second click would only add listeners
        // and duplicate every log line (#597).
        if (isUpdatingHomebrew) return;
        setIsUpdatingHomebrew(true);
        setHomebrewLog(t("dialogs.runningHomebrewUpdate"));

        const progressListener = onEvent("homebrewUpdateProgress", (progress: string) => {
            setHomebrewLog((prevLogs) =>
                prevLogs ? `${prevLogs}\n${progress}` : `${t("dialogs.homebrewUpdateLogs")}\n${progress}`,
            );
        });

        const completeListener = onEvent("homebrewUpdateComplete", async (payload: string) => {
            setHomebrewLog((prevLogs) => `${prevLogs}\n${parseOperationResult(payload).message}`);

            // Refresh version after update
            try {
                setHomebrewVersion(await GetHomebrewVersion());
                await refreshStatus();
            } catch (error) {
                console.error("Failed to refresh Homebrew version:", error);
            }

            progressListener();
            completeListener();
            setIsUpdatingHomebrew(false);
        });

        try {
            await UpdateHomebrew();
        } catch (error) {
            progressListener();
            completeListener();
            setHomebrewLog((prevLogs) => `${prevLogs}\n❌ ${errorMessage(error)}`);
            setIsUpdatingHomebrew(false);
        }
    };

    return {
        homebrewLog,
        homebrewVersion,
        isUpdatingHomebrew,
        isUpToDate: homebrewUpdateStatus.isUpToDate,
        latestVersion: homebrewUpdateStatus.latestVersion,
        clearHomebrewLog: () => setHomebrewLog(""),
        updateHomebrew,
    };
}
