import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GetBrewPackageInfo } from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";
import { errorMessage } from "../utils/errors";
import { packageTarget } from "../utils/packages";

/** The `brew info` dialog for one package. */
export function usePackageInfo() {
    const { t } = useTranslation();
    const [infoLogs, setInfoLogs] = useState<string | null>(null);
    const [isInfoRunning, setIsInfoRunning] = useState(false);
    const [infoPackage, setInfoPackage] = useState<PackageEntry | null>(null);
    // Identifies the current request so a closed dialog isn't reopened by a late answer
    const requestIdRef = useRef(0);

    const handleShowInfoLogs = async (pkg: PackageEntry) => {
        if (!pkg) return;
        const currentRequestId = ++requestIdRef.current;

        setInfoPackage(pkg);
        setIsInfoRunning(true);
        setInfoLogs(t("dialogs.gettingInfo", { name: pkg.name }));

        try {
            const info = await GetBrewPackageInfo(packageTarget(pkg));
            if (currentRequestId === requestIdRef.current) {
                setInfoLogs(info);
                setIsInfoRunning(false);
            }
        } catch (error) {
            if (currentRequestId === requestIdRef.current) {
                setInfoLogs(t("errors.loadPackageInfo", { error: errorMessage(error) }));
                setIsInfoRunning(false);
            }
        }
    };

    /** Closes the dialog and invalidates any pending request (prevents it from reopening). */
    const closePackageInfo = () => {
        requestIdRef.current++;
        setInfoLogs(null);
        setInfoPackage(null);
        setIsInfoRunning(false);
    };

    /** Drops the dialog's content when navigating away; a request still in flight may refill it. */
    const resetPackageInfo = () => {
        setInfoLogs(null);
        setInfoPackage(null);
    };

    return { infoLogs, infoPackage, isInfoRunning, handleShowInfoLogs, closePackageInfo, resetPackageInfo };
}
