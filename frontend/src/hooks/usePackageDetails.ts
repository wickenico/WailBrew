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

/** Selecting a package loads its details once (description, homepage, dependencies ...) and caches them. */
export function usePackageDetails(options: DetailsOptions) {
    const { t } = useTranslation();
    const optionsRef = useRef(options);
    optionsRef.current = options;
    const [loadingDetailsFor, setLoadingDetailsFor] = useState<string | null>(null);
    const [packageCache, setPackageCache] = useState<Map<string, PackageDetails>>(new Map());

    const requestId = useRef(0);
    const handleSelect = async (pkg: PackageEntry) => {
        const id = ++requestId.current;
        const { setSelectedPackage, clearSelectedRepository } = optionsRef.current;
        setSelectedPackage(pkg);
        clearSelectedRepository();

        const target = packageTarget(pkg);
        const key = pkg.isCask ? `cask:${target}` : target;
        const cached = packageCache.get(key);
        if (cached) {
            setLoadingDetailsFor(null);
            setSelectedPackage({ ...pkg, ...cached });
            return;
        }

        setLoadingDetailsFor(target);
        try {
            const info = await GetBrewPackageInfoAsJson(target);
            const details = packageDetails(info, t("common.notAvailable"));
            setPackageCache((prev) => new Map(prev).set(key, details));
            if (id === requestId.current)
                setSelectedPackage((current) => (current === pkg ? { ...pkg, ...details } : current));
        } catch (error) {
            // Not cached, so selecting the package again retries.
            console.error(`Loading details for ${target} failed:`, error);
        } finally {
            if (id === requestId.current) setLoadingDetailsFor(null);
        }
    };

    const handleSelectDeprecatedFormula = async (formula: string) => {
        const { selectedDeprecatedPackage, setSelectedDeprecatedPackage, findKnownPackage } = optionsRef.current;
        if (selectedDeprecatedPackage?.name === formula) {
            setSelectedDeprecatedPackage(null);
            return;
        }

        const basePackage: PackageEntry = findKnownPackage(formula) || {
            name: formula,
            installedVersion: "",
            isInstalled: true,
            isCask: false,
        };

        const cached = packageCache.get(formula);
        if (cached) {
            setSelectedDeprecatedPackage({ ...basePackage, ...cached, isCask: false });
            return;
        }

        setSelectedDeprecatedPackage(basePackage);
        setLoadingDetailsFor(formula);

        try {
            const info = await GetBrewPackageInfoAsJson(formula);
            const details = packageDetails(info, t("common.notAvailable"));
            setPackageCache((prev) => new Map(prev).set(formula, details));
            setSelectedDeprecatedPackage({ ...basePackage, ...details, isCask: false });
        } finally {
            setLoadingDetailsFor(null);
        }
    };

    /** Forgets cached details of a package that was removed. */
    const forgetDetails = (name: string) => {
        setPackageCache((prev) => {
            if (!prev.has(name) && !prev.has(`cask:${name}`)) return prev;
            const next = new Map(prev);
            next.delete(name);
            next.delete(`cask:${name}`);
            return next;
        });
        setLoadingDetailsFor((prev) => (prev === name ? null : prev));
    };

    return { loadingDetailsFor, handleSelect, handleSelectDeprecatedFormula, forgetDetails };
}
