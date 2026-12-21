import { useEffect, useState } from "react";
import { onEvent } from "../utils/events";

/** What the backend knows about a failed `brew update` (see `brew.UpdateWarning`). */
export interface UpdateWarning {
    message: string;
    /** Taps Homebrew could not reach any more, candidates for `brew untap`. */
    brokenTaps: string[];
}

/** Parses the "brewUpdateWarning" payload: JSON for a failed update, empty for a successful one. */
export function parseUpdateWarning(payload: string | null | undefined): UpdateWarning | null {
    if (!payload) return null;
    try {
        const parsed = JSON.parse(payload) as Partial<UpdateWarning>;
        return { message: parsed.message ?? "", brokenTaps: parsed.brokenTaps ?? [] };
    } catch {
        return null;
    }
}

/**
 * Whether the last `brew update` failed. The backend announces the result after
 * every refresh; while it is set, the lists may be stale or incomplete, so an
 * empty outdated list must not read as "everything is up to date" (#690).
 */
export function useUpdateWarning(): UpdateWarning | null | undefined {
    // The startup list can arrive before this event. Only null means a confirmed success.
    const [warning, setWarning] = useState<UpdateWarning | null>();

    useEffect(() => onEvent<string>("brewUpdateWarning", (payload) => setWarning(parseUpdateWarning(payload))), []);

    return warning;
}
