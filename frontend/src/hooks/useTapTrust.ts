import { useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { TrustBrewTap, UntrustBrewTap } from "../../bindings/WailBrew/app";
import { errorMessage } from "../utils/errors";

// How long after trusting a tap a new trust request for it counts as a loop.
const TRUST_RETRY_WINDOW_MS = 60_000;

type Retry = () => void | Promise<void>;

/**
 * Homebrew 6 tap trust: when a tap or install is blocked because the tap is not
 * trusted, asks the user to trust it and then retries the original action.
 * Revoking trust is confirmed here too.
 */
export function useTapTrust(refreshPackages: () => Promise<void>) {
    const { t } = useTranslation();
    const [trustPrompt, setTrustPrompt] = useState<{ tap: string; retry: Retry } | null>(null);
    const [untrustPrompt, setUntrustPrompt] = useState<string | null>(null);
    const pendingRef = useRef(new Set<string>());
    const [pendingTrustTaps, setPendingTrustTaps] = useState<ReadonlySet<string>>(() => new Set());
    // The tap trusted last and when. If the retry right after trusting asks
    // for the same tap again, trusting did not help, so the prompt would only
    // loop; an error is shown instead (#597).
    const lastTrustedRef = useRef<{ tap: string; at: number } | null>(null);

    const beginOperation = (tap: string) => {
        if (pendingRef.current.has(tap)) return false;
        pendingRef.current.add(tap);
        setPendingTrustTaps(new Set(pendingRef.current));
        return true;
    };
    const endOperation = (tap: string) => {
        pendingRef.current.delete(tap);
        setPendingTrustTaps(new Set(pendingRef.current));
    };

    const requestTrust = (tap: string, retry: Retry) => {
        const last = lastTrustedRef.current;
        if (last && last.tap === tap && Date.now() - last.at < TRUST_RETRY_WINDOW_MS) {
            lastTrustedRef.current = null;
            toast.error(t("dialogs.trustDidNotHelp", { name: tap }));
            return;
        }
        if (pendingRef.current.has(tap)) return;
        setTrustPrompt({ tap, retry });
    };

    const requestUntrust = (tap: string) => {
        if (!pendingRef.current.has(tap)) setUntrustPrompt(tap);
    };

    const handleTrustConfirmed = async () => {
        if (!trustPrompt) return;
        const { tap, retry } = trustPrompt;
        setTrustPrompt(null);
        if (!beginOperation(tap)) return;
        try {
            if (tap) {
                try {
                    // Rejects when brew trust failed; retrying would only fail again.
                    const message = await TrustBrewTap(tap);
                    lastTrustedRef.current = { tap, at: Date.now() };
                    if (message) toast.success(message);
                } catch (error) {
                    toast.error(t("dialogs.trustFailed", { name: tap, error: errorMessage(error) }));
                    return;
                }
            }
            try {
                await retry();
            } catch (error) {
                toast.error(errorMessage(error));
            }
        } finally {
            endOperation(tap);
        }
    };

    const handleUntrustConfirmed = async () => {
        const tap = untrustPrompt;
        setUntrustPrompt(null);
        if (!tap || !beginOperation(tap)) return;
        try {
            const message = await UntrustBrewTap(tap);
            // An explicit revoke invalidates the previous successful trust attempt.
            if (lastTrustedRef.current?.tap === tap) lastTrustedRef.current = null;
            if (message) toast.success(message);
            await refreshPackages();
        } catch (error) {
            toast.error(t("dialogs.untrustFailed", { name: tap, error: errorMessage(error) }));
        } finally {
            endOperation(tap);
        }
    };

    return {
        /** One of its dialogs covers the app. */
        dialogOpen: Boolean(trustPrompt || untrustPrompt),
        trustPrompt,
        untrustPrompt,
        pendingTrustTaps,
        requestTrust,
        requestUntrust,
        handleTrustConfirmed,
        handleUntrustConfirmed,
        cancelTrust: () => setTrustPrompt(null),
        cancelUntrust: () => setUntrustPrompt(null),
    };
}

export type TapTrust = ReturnType<typeof useTapTrust>;
