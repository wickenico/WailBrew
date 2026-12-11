import type { TFunction } from "i18next";

interface ColumnDef {
    key: string;
    /** i18n key of the header label; empty for icon-only columns. */
    labelKey: string;
    sortable: boolean;
}

const FAVORITE: ColumnDef = { key: "favorite", labelKey: "", sortable: false };
const NAME: ColumnDef = { key: "name", labelKey: "tableColumns.name", sortable: true };
const VERSION: ColumnDef = { key: "installedVersion", labelKey: "tableColumns.version", sortable: false };
const LATEST_VERSION: ColumnDef = { key: "latestVersion", labelKey: "tableColumns.latestVersion", sortable: false };
const SIZE: ColumnDef = { key: "size", labelKey: "tableColumns.size", sortable: true };
const STATUS: ColumnDef = { key: "isInstalled", labelKey: "tableColumns.status", sortable: true };
const ACTIONS: ColumnDef = { key: "actions", labelKey: "tableColumns.actions", sortable: false };

export const INSTALLED_COLUMNS: readonly ColumnDef[] = [FAVORITE, NAME, VERSION, SIZE, ACTIONS];
export const UPDATABLE_COLUMNS: readonly ColumnDef[] = [FAVORITE, NAME, VERSION, LATEST_VERSION, SIZE, ACTIONS];
export const ALL_PACKAGES_COLUMNS: readonly ColumnDef[] = [FAVORITE, NAME, STATUS, ACTIONS];
export const LEAVES_COLUMNS = INSTALLED_COLUMNS;

/** Resolves the header labels of a column set for the current language. */
export function translateColumns(columns: readonly ColumnDef[], t: TFunction) {
    return columns.map(({ key, labelKey, sortable }) => ({
        key,
        label: labelKey ? t(labelKey) : "",
        sortable,
    }));
}
