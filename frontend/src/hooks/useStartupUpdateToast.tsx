import { CheckSquare, CircleArrowUp, Sparkles } from "lucide-react";
import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { showAppToast, ToastCard } from "../components/AppToast";
import type { PackageEntry } from "../types";
import type { UpdateWarning } from "./useUpdateWarning";

/**
 * Once the outdated list is known, toasts whether WailBrew itself is outdated.
 * Uses the updatable list instead of a separate backend call. When the
 * outdated check failed, the empty list means "unknown", not "up to date", so
 * no toast is shown and the list view shows the error instead (#597).
 */
export function useStartupUpdateToast(
    updatablePackages: PackageEntry[],
    loading: boolean,
    checkFailed: boolean,
    updateWarning: UpdateWarning | null | undefined,
    onUpdateNow: () => void,
) {
    const { t } = useTranslation();
    const done = useRef(false);
    const onUpdateNowRef = useRef(onUpdateNow);
    onUpdateNowRef.current = onUpdateNow;

    // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, when the first list arrives
    useEffect(() => {
        if (done.current || loading) return;
        const wailbrewPackage = updatablePackages.find((pkg) => pkg.name.toLowerCase() === "wailbrew");
        // A listed update is actionable even if brew update failed. An all-clear needs both results.
        if (!checkFailed && !wailbrewPackage && updateWarning === undefined) return;
        done.current = true;
        if (checkFailed) return;

        if (wailbrewPackage) {
            toast.dismiss("startup-up-to-date");
            showAppToast("startup-wailbrew-update", 6000, (toastId) => (
                <ToastCard
                    toastId={toastId}
                    icon={<Sparkles size={20} color="#FFD700" />}
                    title={t("toast.updateAvailable")}
                    subtitle={t("toast.versionReady", { version: wailbrewPackage.latestVersion })}
                    action={{
                        label: t("updateDialog.updateNow"),
                        onClick: () => onUpdateNowRef.current(),
                        variant: "update",
                        icon: <CircleArrowUp size={16} />,
                    }}
                />
            ));
        } else if (updateWarning === null) {
            toast.dismiss("startup-wailbrew-update");
            showAppToast("startup-up-to-date", 4000, (toastId) => (
                <ToastCard
                    toastId={toastId}
                    icon={<CheckSquare size={20} color="#4CAF50" />}
                    title={t("toast.upToDate")}
                />
            ));
        }
    }, [updatablePackages, loading, checkFailed, updateWarning]);
}
