import type { Entry } from "../../bindings/WailBrew/backend/history/models";

export const HISTORY_KINDS = ["installed", "updated", "removed", "failed"] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

interface HistoryFilter {
    query: string;
    kind: HistoryKind | null;
    outsideOnly: boolean;
}

/** An operation stays in the list with only those of its packages that match. */
export function filterHistory(entries: Entry[], { query, kind, outsideOnly }: HistoryFilter): Entry[] {
    const text = query.trim().toLowerCase();
    return entries.flatMap((entry) => {
        if (outsideOnly && !entry.outside) return [];
        if (entry.error) {
            const matches = (!kind || kind === "failed") && entry.error.toLowerCase().includes(text);
            return matches ? [entry] : [];
        }
        const changes = entry.changes.filter(
            (change) => (!kind || change.action === kind) && change.name.toLowerCase().includes(text),
        );
        return changes.length > 0 ? [{ ...entry, changes }] : [];
    });
}

interface HistoryDay {
    day: string;
    entries: { entry: Entry; key: string }[];
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** Groups entries, newest first, under "today", "yesterday" or the date. */
export function groupByDay(entries: Entry[], locale: string, now = new Date()): HistoryDay[] {
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    const absolute = new Intl.DateTimeFormat(locale, { dateStyle: "full" });
    const days: HistoryDay[] = [];
    for (const entry of entries) {
        const date = new Date(entry.time);
        // Rounded, as a day can have 23 or 25 hours.
        const age = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
        const label = age === 0 || age === 1 ? relative.format(-age, "day") : absolute.format(date);
        const day = label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
        if (days.at(-1)?.day !== day) days.push({ day, entries: [] });
        // Not the position, which changes with each new entry on top.
        days.at(-1)?.entries.push({ entry, key: `${entry.time}:${entry.changes[0]?.name ?? entry.error}` });
    }
    return days;
}
