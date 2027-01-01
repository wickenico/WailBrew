import { useTranslation } from "react-i18next";
import type { InstalledFilter } from "../hooks/usePackageFilters";
import type { PackageEntry } from "../types";

interface InstalledFilterPillsProps {
    packages: PackageEntry[];
    filter: InstalledFilter;
    onChange: (filter: InstalledFilter) => void;
}

/** Limits the installed formulae to those installed on request or as a dependency. */
export default function InstalledFilterPills({ packages, filter, onChange }: InstalledFilterPillsProps) {
    const { t } = useTranslation();
    const countOf = (reason: InstalledFilter) => packages.filter((pkg) => pkg.installReason === reason).length;
    return (
        <div className="installed-filter-pills-row">
            <button
                type="button"
                className={`installed-filter-pill ${filter === "on_request" ? "active" : ""}`}
                onClick={() => onChange(filter === "on_request" ? "all" : "on_request")}
                title={t("filters.toggleOnRequest")}
                aria-pressed={filter === "on_request"}
            >
                {t("filters.onRequest", { count: countOf("on_request") })}
            </button>
            <button
                type="button"
                className={`installed-filter-pill ${filter === "dependency" ? "active" : ""}`}
                onClick={() => onChange(filter === "dependency" ? "all" : "dependency")}
                title={t("filters.toggleAsDependency")}
                aria-pressed={filter === "dependency"}
            >
                {t("filters.asDependency", { count: countOf("dependency") })}
            </button>
        </div>
    );
}
