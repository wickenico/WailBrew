import type { TFunction } from "i18next";
import type { StartupData } from "../../bindings/WailBrew/backend/brew/models";
import type { PackageEntry, RepositoryEntry } from "../types";
import { installedCaskEntries, installedFormulaEntries, updatablePackageEntries } from "./packages";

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

/**
 * Turns the backend's lists into the entries the UI shows. Each list fails on
 * its own: its message is returned next to an empty list.
 */
export function parseLists(data: Partial<StartupData> | null | undefined, t: TFunction): ParsedLists {
    const failed = (errorKey: string, error: string | undefined) => (error ? `${t(errorKey)}: ${error}` : "");

    const packages = installedFormulaEntries(data?.packages ?? []);

    // Leaves carry the version and size of the matching installed package
    const installedByName = new Map(packages.map((pkg) => [pkg.name, pkg]));
    const leaves = (data?.leaves ?? []).map((name) => {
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
        packagesError: failed("errors.failedInstalledPackages", data?.packagesError),
        casks: installedCaskEntries(data?.casks ?? []),
        casksError: failed("errors.failedInstalledCasks", data?.casksError),
        updatable: updatablePackageEntries(data?.updatable ?? []),
        updatableError: failed("errors.failedUpdatablePackages", data?.updatableError),
        leaves,
        leavesError: failed("errors.failedLeaves", data?.leavesError),
        repositories: (data?.taps ?? []).map(({ name, trusted }) => ({
            name,
            status: "Active",
            desc: t("common.notAvailable"),
            trusted: trusted ?? undefined,
        })),
        repositoriesError: failed("errors.failedRepositories", data?.tapsError),
    };
}

/**
 * The lists of the initial load. Installed packages, casks and taps are
 * essential: if any of them failed the whole load fails, so this throws.
 */
export function parseStartupData(data: Partial<StartupData> | null | undefined, t: TFunction): ParsedLists {
    const lists = parseLists(data, t);
    const error = lists.packagesError || lists.casksError || lists.repositoriesError;
    if (error) throw new Error(error);
    return lists;
}
