import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckHomebrewUpdate, GetHomebrewVersion, UpdateHomebrew } from "../../bindings/WailBrew/app";
import { onEvent } from "../utils/events";

/** Homebrew itself: installed version, whether an update exists (checked when the view opens), and `brew update` output. */
export function useHomebrewUpdate(active: boolean) {
    const { t } = useTranslation();
    const [homebrewLog, setHomebrewLog] = useState("");
    const [homebrewVersion, setHomebrewVersion] = useState("");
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
        setHomebrewLog(t("dialogs.runningHomebrewUpdate"));

        const progressListener = onEvent("homebrewUpdateProgress", (progress: string) => {
            setHomebrewLog((prevLogs) =>
                prevLogs ? `${prevLogs}\n${progress}` : `${t("dialogs.homebrewUpdateLogs")}\n${progress}`,
            );
        });

        const completeListener = onEvent("homebrewUpdateComplete", async (finalMessage: string) => {
            setHomebrewLog((prevLogs) => `${prevLogs}\n${finalMessage}`);

            // Refresh version after update
            try {
                setHomebrewVersion(await GetHomebrewVersion());
                await refreshStatus();
            } catch (error) {
                console.error("Failed to refresh Homebrew version:", error);
            }

            progressListener();
            completeListener();
        });

        await UpdateHomebrew();
    };

    return {
        homebrewLog,
        homebrewVersion,
        isUpToDate: homebrewUpdateStatus.isUpToDate,
        latestVersion: homebrewUpdateStatus.latestVersion,
        clearHomebrewLog: () => setHomebrewLog(""),
        updateHomebrew,
    };
}
