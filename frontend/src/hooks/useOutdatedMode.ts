import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    GetBrewUpdatablePackages,
    GetOutdatedCounts,
    GetOutdatedFlag,
    SetOutdatedFlag,
} from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";
import { errorMessage } from "../utils/errors";
import { updatablePackageEntries } from "../utils/packages";

export type OutdatedMode = "none" | "greedy" | "greedy-auto-updates";

interface OutdatedModeOptions {
    /** The updatable view is open: the mode and per-mode counts are read then. */
    active: boolean;
    loading: boolean;
    updatablePackages: PackageEntry[];
    setUpdatablePackages: Dispatch<SetStateAction<PackageEntry[]>>;
    setUpdatableError: (message: string) => void;
    /** The selection no longer applies after the mode changed the list. */
    clearSelection: () => void;
}

/** Which packages count as outdated (`brew outdated --greedy` variants), with counts per mode. */
export function useOutdatedMode(options: OutdatedModeOptions) {
    const { t } = useTranslation();
    const optionsRef = useRef(options);
    optionsRef.current = options;
    const { active, loading, updatablePackages } = options;
    const [outdatedMode, setOutdatedMode] = useState<OutdatedMode>("greedy-auto-updates");
    const [outdatedCounts, setOutdatedCounts] = useState<Record<string, number | undefined>>({});
    const [switchingOutdatedMode, setSwitchingOutdatedMode] = useState(false);

    useEffect(() => {
        if (!active) return;
        GetOutdatedFlag()
            .then((mode) => {
                if (mode === "none" || mode === "greedy" || mode === "greedy-auto-updates") {
                    setOutdatedMode(mode);
                }
            })
            .catch((error) => console.error("Failed to load outdated mode:", error));
    }, [active]);

    // biome-ignore lint/correctness/useExhaustiveDependencies: counts are re-read whenever the list changes
    useEffect(() => {
        if (!active || loading) return;
        let cancelled = false;
        GetOutdatedCounts()
            .then((counts) => {
                if (!cancelled) setOutdatedCounts(counts);
            })
            .catch((error) => console.error("Failed to load outdated counts:", error));
        return () => {
            cancelled = true;
        };
    }, [active, loading, updatablePackages]);

    const switchOutdatedMode = async (mode: OutdatedMode) => {
        if (mode === outdatedMode || switchingOutdatedMode) return;
        const { setUpdatablePackages, setUpdatableError, clearSelection } = optionsRef.current;
        setSwitchingOutdatedMode(true);
        setUpdatableError("");
        try {
            await SetOutdatedFlag(mode);
            setOutdatedMode(mode);
            clearSelection();
            setUpdatablePackages(updatablePackageEntries(await GetBrewUpdatablePackages()));
        } catch (error) {
            setUpdatablePackages([]);
            setUpdatableError(`${t("errors.failedUpdatablePackages")}: ${errorMessage(error)}`);
        } finally {
            setSwitchingOutdatedMode(false);
        }
    };

    return { outdatedMode, outdatedCounts, switchingOutdatedMode, switchOutdatedMode };
}

export type OutdatedModeState = ReturnType<typeof useOutdatedMode>;
