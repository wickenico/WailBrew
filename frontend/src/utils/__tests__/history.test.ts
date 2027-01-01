import { expect, it } from "vitest";
import { Action, type Entry } from "../../../bindings/WailBrew/backend/history/models";
import { filterHistory, groupByDay } from "../history";

const change = (name: string, action: Action) => ({ name, isCask: false, action, from: "1", to: "2" });
const all = { query: "", kind: null, outsideOnly: false };
const entries: Entry[] = [
    {
        time: "2027-01-02T10:00:00",
        outside: false,
        changes: [change("wget", Action.Updated), change("jq", Action.Removed)],
    },
    { time: "2027-01-01T23:00:00", outside: true, changes: [change("git", Action.Installed)] },
    { time: "2026-12-24T12:00:00", outside: false, changes: [], error: "'curl' broke" },
];

it("keeps only the matching packages of an operation", () => {
    expect(filterHistory(entries, all)).toEqual(entries);
    const [match, ...rest] = filterHistory(entries, { ...all, query: " WG " });
    expect(match.changes.map(({ name }) => name)).toEqual(["wget"]);
    expect(rest).toEqual([]);
    expect(filterHistory(entries, { ...all, kind: "removed" })[0].changes[0].name).toBe("jq");
    expect(filterHistory(entries, { ...all, outsideOnly: true })).toEqual([entries[1]]);
});

it("finds failed operations", () => {
    expect(filterHistory(entries, { ...all, kind: "failed" })).toEqual([entries[2]]);
    expect(filterHistory(entries, { ...all, query: "curl" })).toEqual([entries[2]]);
});

it("groups by calendar day", () => {
    const days = groupByDay(entries, "en", new Date("2027-01-02T12:00:00"));
    expect(days.map(({ day }) => day)).toEqual(["Today", "Yesterday", "Thursday, December 24, 2026"]);
});
