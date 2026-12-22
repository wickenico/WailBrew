import { useEffect, useState } from "react";
import { onEvent } from "../utils/events";

/** What the backend knows about a failed `brew update` (see `brew.UpdateWarning`). */
export interface UpdateWarning {
    message: string;
    /** Taps Homebrew could not reach any more, candidates for `brew untap`. */
    brokenTaps: string[];
}

export type UpdateCheckStatus = "pending" | "complete" | "incomplete" | "failed";

export function getUpdateCheckStatus(
    warning: UpdateWarning | null | undefined,
    checking: boolean,
    failed: boolean,
): UpdateCheckStatus {
    if (checking) return "pending";
    if (failed) return "failed";
    if (warning === undefined) return "pending";
    return warning === null ? "complete" : "incomplete";
}

/** Parses the "brewUpdateWarning" payload: JSON for a failed update, empty for a successful one. */
export function parseUpdateWarning(payload: string | null | undefined): UpdateWarning | null | undefined {
    if (payload === "") return null;
    if (!payload) return undefined;
    try {
        const parsed = JSON.parse(payload) as Partial<UpdateWarning>;
        return {
            message: typeof parsed.message === "string" ? parsed.message : "",
            brokenTaps: Array.isArray(parsed.brokenTaps)
                ? parsed.brokenTaps.filter((tap) => typeof tap === "string")
                : [],
        };
    } catch {
        return undefined;
    }
}

/**
 * Whether the last `brew update` failed. The backend announces the result after
 * every refresh; while it is set, the lists may be stale or incomplete, so an
 * empty outdated list must not read as "everything is up to date" (#690).
 */
export function useUpdateWarning(): UpdateWarning | null | undefined {
    const [warning, setWarning] = useState<UpdateWarning | null>();

    useEffect(() => {
        const pending = onEvent("brewUpdatePending", () => setWarning(undefined));
        const result = onEvent<string>("brewUpdateWarning", (payload) => setWarning(parseUpdateWarning(payload)));
        return () => {
            pending();
            result();
        };
    }, []);

    return warning;
}
