import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { CheckBrewLocation, SetBrewPath, TakeMissingBrewPathNotice } from "../../bindings/WailBrew/app";

interface BrewLocationOptions {
    setError: (message: string) => void;
    /** Reloads all lists after switching to the suggested Homebrew. */
    refreshPackages: () => Promise<void>;
}

/**
 * Detects a working Homebrew at a different location than the one WailBrew uses
 * (a common cause of "no packages shown") and offers to switch to it.
 */
export function useBrewLocation(options: BrewLocationOptions) {
    const { t } = useTranslation();
    const optionsRef = useRef(options);
    optionsRef.current = options;
    const [brewLocationSuggestion, setBrewLocationSuggestion] = useState<{
        current: string;
        suggested: string;
    } | null>(null);
    const [switchingBrewPath, setSwitchingBrewPath] = useState(false);
    // No working Homebrew anywhere: the UI explains how to install it (#597).
    const [brewNotInstalled, setBrewNotInstalled] = useState(false);

    // The configured Homebrew was gone at startup and another one is used:
    // say so, the lists may now come from a different installation (#597).
    // biome-ignore lint/correctness/useExhaustiveDependencies: once at startup
    useEffect(() => {
        TakeMissingBrewPathNotice()
            .then((missing) => {
                if (missing) toast.error(t("brewLocation.configuredMissing", { path: missing }), { duration: 10000 });
            })
            .catch(() => {});
    }, []);

    // Only suggests when a different, working path is found.
    const checkBrewLocation = async () => {
        try {
            const suggestion = await CheckBrewLocation();
            setBrewNotInstalled(!!suggestion?.notInstalled);
            if (suggestion?.hasSuggestion && suggestion.suggestedPath) {
                setBrewLocationSuggestion({
                    current: suggestion.currentPath,
                    suggested: suggestion.suggestedPath,
                });
            } else {
                setBrewLocationSuggestion(null);
            }
        } catch (err) {
            console.error("Error checking brew location:", err);
        }
    };

    const handleSwitchBrewPath = async () => {
        if (!brewLocationSuggestion) return;
        try {
            setSwitchingBrewPath(true);
            await SetBrewPath(brewLocationSuggestion.suggested);
            setBrewLocationSuggestion(null);
            optionsRef.current.setError("");
            await optionsRef.current.refreshPackages();
        } catch (err) {
            console.error("Error switching brew path:", err);
            toast.error(t("brewLocation.switchFailed"));
        } finally {
            setSwitchingBrewPath(false);
        }
    };

    return {
        brewLocationSuggestion,
        brewNotInstalled,
        switchingBrewPath,
        checkBrewLocation,
        handleSwitchBrewPath,
        dismissBrewLocationSuggestion: () => setBrewLocationSuggestion(null),
    };
}

export type BrewLocation = ReturnType<typeof useBrewLocation>;
