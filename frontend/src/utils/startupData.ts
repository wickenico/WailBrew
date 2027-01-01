import type { TFunction } from "i18next";
import type { PackageEntry, RepositoryEntry } from "../types";
import { installedCaskEntries, installedFormulaEntries, updatablePackageEntries } from "./packages";

/** The rows the backend returns for the initial load (`GetStartupLocalData`) and every refresh. */
export interface StartupRows {
    packages?: string[][] | null;
    casks?: string[][] | null;
    updatable?: string[][] | null;
    leaves?: string[] | null;
    taps?: string[][] | null;
}

export interface ParsedLists {
    packages: PackageEntry[];
    packagesError: string;
    casks: PackageEntry[];
    casksError: string;
    updatable: PackageEntry[];
    updatableError: string;
    leaves: PackageEntry[];
    leavesError: string;
    repositories: RepositoryEntry[];
    repositoriesError: string;
}

/** Backend list calls report a failure as a single ["Error", message] row. */
export const isErrorRows = (rows: string[][] | null | undefined): boolean =>
    !!rows && rows.length === 1 && rows[0][0] === "Error";

/**
 * Turns the raw rows into the entries the UI shows. Each list fails on its
 * own: its message is returned next to an empty list.
 */
export function parseLists(data: StartupRows | null | undefined, t: TFunction): ParsedLists {
    const read = (rows: string[][] | null | undefined, errorKey: string): [rows: string[][], error: string] => {
        if (rows && isErrorRows(rows)) return [[], `${t(errorKey)}: ${rows[0][1]}`];
        return [rows || [], ""];
    };
    const [installedRows, packagesError] = read(data?.packages, "errors.failedInstalledPackages");
    const [caskRows, casksError] = read(data?.casks, "errors.failedInstalledCasks");
    const [updatableRows, updatableError] = read(data?.updatable, "errors.failedUpdatablePackages");
    const [tapRows, repositoriesError] = read(data?.taps, "errors.failedRepositories");
    const rawLeaves = data?.leaves || [];
    const leavesError =
        rawLeaves.length === 1 && rawLeaves[0]?.startsWith("Error: ")
            ? `${t("errors.failedLeaves")}: ${rawLeaves[0]}`
            : "";

    const packages = installedFormulaEntries(installedRows);

    // Leaves carry the version and size of the matching installed package
    const installedByName = new Map(packages.map((pkg) => [pkg.name, pkg]));
    const leaves = (leavesError ? [] : rawLeaves).map((name) => {
        const installed = installedByName.get(name);
        return {
            name,
            installedVersion: installed?.installedVersion || t("common.notAvailable"),
            size: installed?.size,
            isInstalled: true,
        };
    });

    return {
        packages,
        packagesError,
        casks: installedCaskEntries(caskRows),
        casksError,
        updatable: updatablePackageEntries(updatableRows),
        updatableError,
        leaves,
        leavesError,
        repositories: tapRows.map(([name, status, trusted]) => ({
            name,
            status,
            desc: t("common.notAvailable"),
            trusted: trusted === "true" ? true : trusted === "false" ? false : undefined,
        })),
        repositoriesError,
    };
}

/**
 * The lists of the initial load. Installed packages, casks and taps are
 * essential: if any of them failed the whole load fails, so this throws.
 */
export function parseStartupData(data: StartupRows | null | undefined, t: TFunction): ParsedLists {
    const lists = parseLists(data, t);
    const error = lists.packagesError || lists.casksError || lists.repositoriesError;
    if (error) throw new Error(error);
    return lists;
}
