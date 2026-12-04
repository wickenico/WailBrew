import type { PackageEntry } from "../types";

/** A wailbrew:// link as parsed and validated by the backend (deeplink.go). */
export interface DeepLink {
    action: string;
    name?: string;
    cask?: boolean;
}

const matches = (pkg: PackageEntry, name: string): boolean => pkg.name === name || pkg.fullName === name;

/**
 * Finds the package a link refers to. Installed packages win, so the info and
 * install dialogs show the real installed state; an unknown name is treated as
 * a formula unless the link says ?cask.
 */
export function resolveDeepLinkPackage(
    link: DeepLink,
    installedFormulae: PackageEntry[],
    installedCasks: PackageEntry[],
): PackageEntry | null {
    const name = link.name?.trim();
    if (!name) return null;

    const lists = link.cask ? [installedCasks] : [installedFormulae, installedCasks];
    for (const list of lists) {
        const found = list.find((pkg) => matches(pkg, name));
        if (found) return found;
    }

    return {
        name,
        installedVersion: "",
        isCask: link.cask ?? false,
        isInstalled: false,
    };
}
