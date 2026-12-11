import { useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { CheckBrewLocation, SetBrewPath } from "../../bindings/WailBrew/app";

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

    // Only suggests when a different, working path is found.
    const checkBrewLocation = async () => {
        try {
            const suggestion = await CheckBrewLocation();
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
        switchingBrewPath,
        checkBrewLocation,
        handleSwitchBrewPath,
        dismissBrewLocationSuggestion: () => setBrewLocationSuggestion(null),
    };
}
