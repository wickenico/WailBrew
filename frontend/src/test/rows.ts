import { InstalledPackage, OutdatedPackage } from "../../bindings/WailBrew/backend/brew/models";

/** Backend rows for tests: one installed or outdated package. */
export const installed = (name: string, installedVersion: string) => [new InstalledPackage({ name, installedVersion })];
export const outdated = (name: string, installedVersion: string, latestVersion: string) => [
    new OutdatedPackage({ name, installedVersion, latestVersion }),
];
