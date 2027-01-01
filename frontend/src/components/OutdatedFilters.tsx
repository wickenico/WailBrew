import { useTranslation } from "react-i18next";
import type { OutdatedMode, OutdatedModeState } from "../hooks/useOutdatedMode";
import type { PackageTypeFilter } from "../hooks/usePackageFilters";
import type { PackageEntry } from "../types";
import { PausedPackagesLinks } from "./PackageListLayout";

interface OutdatedFiltersProps {
    updatablePackages: PackageEntry[];
    /** The list is known to be empty. */
    nothingOutdated: boolean;
    outdated: OutdatedModeState;
    /** A background check is running; the mode cannot be changed meanwhile. */
    checkRunning: boolean;
    typeFilter: PackageTypeFilter;
    onTypeFilterChange: (filter: PackageTypeFilter) => void;
    pausedFormulae: number;
    pausedCasks: number;
    onShowPaused: (view: "installed" | "casks") => void;
}

/** Update mode and package type filters of the outdated list, and links to the packages paused by a pin. */
export default function OutdatedFilters({
    updatablePackages,
    nothingOutdated,
    outdated,
    checkRunning,
    typeFilter,
    onTypeFilterChange,
    pausedFormulae,
    pausedCasks,
    onShowPaused,
}: OutdatedFiltersProps) {
    const { t } = useTranslation();
    const { outdatedMode, outdatedCounts, switchingOutdatedMode, switchOutdatedMode } = outdated;
    // Hide the filters when there is nothing to filter. Keep the mode picker
    // while another mode (e.g. greedy) still reports outdated packages,
    // otherwise there would be no way to switch to it.
    const showUpdateModeFilter = !nothingOutdated || Object.values(outdatedCounts).some((count) => (count ?? 0) > 0);
    const showPackageTypeFilter = !nothingOutdated;
    if (!showUpdateModeFilter && !showPackageTypeFilter && pausedFormulae + pausedCasks === 0) return null;
    return (
        <div className="update-filters-row">
            {showUpdateModeFilter && (
                <label className="update-filter-field">
                    <span>{t("filters.updateMode")}</span>
                    <select
                        value={outdatedMode}
                        disabled={switchingOutdatedMode || checkRunning}
                        onChange={(event) => void switchOutdatedMode(event.target.value as OutdatedMode)}
                    >
                        {(
                            [
                                ["none", "none"],
                                ["greedy", "greedy"],
                                ["greedy-auto-updates", "greedyAutoUpdates"],
                            ] as const
                        ).map(([mode, label]) => {
                            const count = outdatedCounts[mode];
                            return (
                                <option key={mode} value={mode}>
                                    {t(`settings.outdatedFlag.options.${label}`)} (
                                    {count === undefined || count < 0 ? "—" : count})
                                </option>
                            );
                        })}
                    </select>
                </label>
            )}
            {showPackageTypeFilter && (
                <label className="update-filter-field">
                    <span>{t("filters.packageType")}</span>
                    <select
                        value={typeFilter}
                        onChange={(event) => onTypeFilterChange(event.target.value as PackageTypeFilter)}
                    >
                        {(["all", "formulae", "casks"] as const).map((type) => {
                            const count =
                                type === "all"
                                    ? updatablePackages.length
                                    : updatablePackages.filter((pkg) => (type === "casks" ? pkg.isCask : !pkg.isCask))
                                          .length;
                            return (
                                <option key={type} value={type}>
                                    {t(`filters.${type}`)} ({count})
                                </option>
                            );
                        })}
                    </select>
                </label>
            )}
            <PausedPackagesLinks formulae={pausedFormulae} casks={pausedCasks} onShow={onShowPaused} />
        </div>
    );
}
