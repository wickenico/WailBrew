import type { TFunction } from "i18next";
import type { PackageEntry, RepositoryEntry } from "../types";
import { installedCaskEntries, installedFormulaEntries, updatablePackageEntries } from "./packages";

/** The rows the backend returns for the initial load (`GetStartupDataWithUpdate`). */
export interface StartupRows {
    packages?: string[][] | null;
    casks?: string[][] | null;
    updatable?: string[][] | null;
    leaves?: string[] | null;
    taps?: string[][] | null;
}

export interface ParsedStartupData {
    packages: PackageEntry[];
    casks: PackageEntry[];
    updatable: PackageEntry[];
    updatableError: string;
    leaves: PackageEntry[];
    leavesError: string;
    repositories: RepositoryEntry[];
}

/** The backend reports a failed list as a single `["Error", message]` row. */
/** Backend list calls report a failure as a single ["Error", message] row. */
export const isErrorRows = (rows: string[][] | null | undefined): boolean =>
    !!rows && rows.length === 1 && rows[0][0] === "Error";

/**
 * Turns the raw startup rows into the entries the UI shows.
 *
 * Installed packages, casks and taps are essential: if any of them failed the
 * whole load fails, so this throws. Outdated packages and leaves can fail on
 * their own; their message is returned next to an empty list instead.
 */
export function parseStartupData(data: StartupRows | null | undefined, t: TFunction): ParsedStartupData {
    const rawInstalled = data?.packages || [];
    const rawCasks = data?.casks || [];
    const rawUpdatable = data?.updatable || [];
    const rawLeaves = data?.leaves || [];
    const rawTaps = data?.taps || [];

    if (isErrorRows(rawInstalled)) {
        throw new Error(`${t("errors.failedInstalledPackages")}: ${rawInstalled[0][1]}`);
    }
    if (isErrorRows(rawCasks)) {
        throw new Error(`${t("errors.failedInstalledCasks")}: ${rawCasks[0][1]}`);
    }
    if (isErrorRows(rawTaps)) {
        throw new Error(`${t("errors.failedRepositories")}: ${rawTaps[0][1]}`);
    }

    const updatableError = isErrorRows(rawUpdatable)
        ? `${t("errors.failedUpdatablePackages")}: ${rawUpdatable[0][1]}`
        : "";
    const leavesError =
        rawLeaves.length === 1 && rawLeaves[0]?.startsWith("Error: ")
            ? `${t("errors.failedLeaves")}: ${rawLeaves[0]}`
            : "";

    const packages = installedFormulaEntries(rawInstalled);
    const casks = installedCaskEntries(rawCasks);

    // Leaves carry the version and size of the matching installed package
    const installedByName = new Map(
        packages.map((pkg) => [pkg.name, { installedVersion: pkg.installedVersion, size: pkg.size }]),
    );
    const leaves: PackageEntry[] = leavesError
        ? []
        : rawLeaves.map((name) => {
              const installed = installedByName.get(name);
              return {
                  name,
                  installedVersion: installed?.installedVersion || t("common.notAvailable"),
                  size: installed?.size,
                  isInstalled: true,
              };
          });

    const repositories: RepositoryEntry[] = rawTaps.map(([name, status, trusted]) => ({
        name,
        status,
        desc: t("common.notAvailable"),
        trusted: trusted === "true" ? true : trusted === "false" ? false : undefined,
    }));

    return {
        packages,
        casks,
        updatable: updatableError ? [] : updatablePackageEntries(rawUpdatable),
        updatableError,
        leaves,
        leavesError,
        repositories,
    };
}
