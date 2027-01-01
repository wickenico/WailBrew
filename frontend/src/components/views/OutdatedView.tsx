import { type ComponentProps, useMemo } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { RetryFailedRefresh } from "../../../bindings/WailBrew/app";
import type { PackageSelection } from "../../hooks/usePackageSelection";
import type { UpdateOperations } from "../../hooks/useUpdateOperations";
import type { PackageEntry } from "../../types";
import { packageTarget } from "../../utils/packages";
import { UPDATABLE_COLUMNS } from "../../utils/tableColumns";
import OutdatedFilters from "../OutdatedFilters";
import UpdateWarningBanner, { OutdatedEmptyState } from "../UpdateWarningBanner";
import PackageView, { type PackageListState } from "./PackageView";

interface OutdatedViewProps {
    list: PackageListState;
    filters: Omit<ComponentProps<typeof OutdatedFilters>, "updatablePackages" | "nothingOutdated">;
    updatablePackages: PackageEntry[];
    installedCasks: ReadonlyMap<string, PackageEntry>;
    loading: boolean;
    /** The message of a failed list, or empty. */
    error: string;
    updatableError: string;
    /** Whether an empty list means that everything is up to date. */
    status: ComponentProps<typeof OutdatedEmptyState>["status"];
    warning: Omit<ComponentProps<typeof UpdateWarningBanner>, "onRetry">;
    update: UpdateOperations;
    selection: PackageSelection;
    onRefresh: () => Promise<void>;
    onUninstall: (pkg: PackageEntry) => void;
}

/** Packages with a newer version, which can be updated one by one, as a selection or all at once. */
export default function OutdatedView({
    list,
    filters,
    updatablePackages,
    installedCasks,
    loading,
    error,
    updatableError,
    status,
    warning,
    update,
    selection,
    onRefresh,
    onUninstall,
}: OutdatedViewProps) {
    const { t } = useTranslation();
    const { switchingOutdatedMode } = filters.outdated;
    const { selectedTargets } = selection;
    const queuedTargets = useMemo(() => new Set(update.upgradeQueue.map(packageTarget)), [update.upgradeQueue]);
    const nothingOutdated = updatablePackages.length === 0 && !loading && !switchingOutdatedMode && !updatableError;

    const retryFailedRefresh = async () => {
        try {
            await RetryFailedRefresh();
            await onRefresh();
        } catch (err) {
            toast.error(String(err));
        }
    };

    const renderUpdateButton = () => {
        if (updatablePackages.length === 0 || switchingOutdatedMode) return null;
        const bySelection = selectedTargets.length > 0;
        const label = bySelection
            ? t("buttons.updateSelected", { count: selectedTargets.length })
            : t("buttons.updateAll");
        return (
            <button
                type="button"
                className={bySelection ? "update-selected-button" : "update-all-button"}
                onClick={bySelection ? update.handleUpdateSelected : update.handleUpdateAll}
                title={label}
            >
                {label}
            </button>
        );
    };

    return (
        <PackageView
            list={list}
            title={t("headers.outdatedFormulas", { count: updatablePackages.length })}
            footerKey={updatablePackages.length > 0 ? "footers.outdatedFormulas" : undefined}
            columns={UPDATABLE_COLUMNS}
            loading={loading || switchingOutdatedMode}
            errors={[error, updatableError]}
            refresh={{ onClick: onRefresh, disabled: loading || switchingOutdatedMode }}
            actions={renderUpdateButton()}
            toolbar={
                <OutdatedFilters {...filters} updatablePackages={updatablePackages} nothingOutdated={nothingOutdated} />
            }
            notices={<UpdateWarningBanner {...warning} onRetry={retryFailedRefresh} />}
            emptyState={nothingOutdated ? <OutdatedEmptyState status={status} /> : undefined}
            table={{
                packageMetadata: installedCasks,
                onTogglePin: list.favorites.handleTogglePin,
                onUninstall,
                onUpdate: update.handleUpdate,
                updateBusy: update.isUpdateRunning,
                queuedTargets,
                runningUpdateTarget: update.runningUpdateTarget,
                multiSelectMode: true,
                selectedPackages: selection.selectedPackages,
                onTogglePackageSelect: selection.togglePackage,
                onSelectAllPackages: selection.selectAll,
                onDeselectAllPackages: selection.clear,
            }}
        />
    );
}
