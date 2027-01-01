import { type Dispatch, type SetStateAction, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GetBrewPackageInfoAsJson } from "../../bindings/WailBrew/app";
import type { PackageDetails, PackageEntry } from "../types";
import { packageDetails, packageTarget } from "../utils/packages";

interface DetailsOptions {
    setSelectedPackage: Dispatch<SetStateAction<PackageEntry | null>>;
    clearSelectedRepository: () => void;
    selectedDeprecatedPackage: PackageEntry | null;
    setSelectedDeprecatedPackage: Dispatch<SetStateAction<PackageEntry | null>>;
    /** Finds a package by name in the loaded lists (doctor view's deprecated formulae). */
    findKnownPackage: (name: string) => PackageEntry | undefined;
}

/** Adds loaded details to the selection, unless something else has been selected (or nothing) meanwhile. */
function withDetails(current: PackageEntry | null, pkg: PackageEntry, details: PackageDetails): PackageEntry | null {
    const isSame = current && packageTarget(current) === packageTarget(pkg) && !!current.isCask === !!pkg.isCask;
    return isSame ? { ...current, ...details } : current;
}

/** Selecting a package loads its details once (description, homepage, dependencies ...) and caches them. */
export function usePackageDetails(options: DetailsOptions) {
    const { t } = useTranslation();
    const optionsRef = useRef(options);
    optionsRef.current = options;
    const [loadingDetailsFor, setLoadingDetailsFor] = useState<string | null>(null);
    const [packageCache, setPackageCache] = useState<Map<string, PackageDetails>>(new Map());

    /** Loads and caches details. A failed lookup is not cached, so selecting the package again retries. */
    const loadDetails = async (target: string): Promise<PackageDetails> => {
        setLoadingDetailsFor(target);
        try {
            const info = await GetBrewPackageInfoAsJson(target);
            const details = packageDetails(info, t("common.notAvailable"));
            // The backend reports a failed lookup as { error } instead of rejecting
            if (info.error) console.error(`Loading details for ${target} failed:`, info.error);
            else setPackageCache((prev) => new Map(prev).set(target, details));
            return details;
        } catch (error) {
            console.error(`Loading details for ${target} failed:`, error);
            return packageDetails({}, t("common.notAvailable"));
        } finally {
            // Another package may be loading by now
            setLoadingDetailsFor((prev) => (prev === target ? null : prev));
        }
    };

    const handleSelect = async (pkg: PackageEntry) => {
        const { setSelectedPackage, clearSelectedRepository } = optionsRef.current;
        clearSelectedRepository();

        const target = packageTarget(pkg);
        const cached = packageCache.get(target);
        setSelectedPackage(cached ? { ...pkg, ...cached } : pkg);
        if (cached) return;

        const details = await loadDetails(target);
        setSelectedPackage((current) => withDetails(current, pkg, details));
    };

    const handleSelectDeprecatedFormula = async (formula: string) => {
        const { selectedDeprecatedPackage, setSelectedDeprecatedPackage, findKnownPackage } = optionsRef.current;
        if (selectedDeprecatedPackage?.name === formula) {
            setSelectedDeprecatedPackage(null);
            return;
        }

        const known = findKnownPackage(formula);
        const basePackage: PackageEntry = {
            ...(known || { name: formula, installedVersion: "", isInstalled: true }),
            isCask: false,
        };

        const cached = packageCache.get(formula);
        setSelectedDeprecatedPackage(cached ? { ...basePackage, ...cached } : basePackage);
        if (cached) return;

        const details = await loadDetails(formula);
        setSelectedDeprecatedPackage((current) => withDetails(current, basePackage, details));
    };

    /** Forgets cached details of a package that was removed. */
    const forgetDetails = (name: string) => {
        setPackageCache((prev) => {
            if (!prev.has(name)) return prev;
            const next = new Map(prev);
            next.delete(name);
            return next;
        });
        setLoadingDetailsFor((prev) => (prev === name ? null : prev));
    };

    return { loadingDetailsFor, handleSelect, handleSelectDeprecatedFormula, forgetDetails };
}
