import type { CatalogEntryInfo, CatalogInfo } from "../../bindings/WailBrew/backend/brew/models";
import type { PackageEntry } from "../types";
import { packageTarget } from "./packages";

/** Why a package was found although its name does not match. */
export interface SearchMatch {
    kind: "alias" | "command" | "appName" | "description";
    text: string;
}

export interface CatalogLookup {
    formulae: ReadonlyMap<string, CatalogEntryInfo>;
    casks: ReadonlyMap<string, CatalogEntryInfo>;
}

export const EMPTY_CATALOG: CatalogLookup = { formulae: new Map(), casks: new Map() };

// Maps, as a package could be called like a property every object has ("constructor").
export const catalogLookup = ({ formulae, casks }: CatalogInfo): CatalogLookup => ({
    formulae: new Map(Object.entries(formulae) as [string, CatalogEntryInfo][]),
    casks: new Map(Object.entries(casks) as [string, CatalogEntryInfo][]),
});

const catalogEntry = (pkg: PackageEntry, { formulae, casks }: CatalogLookup): CatalogEntryInfo | undefined => {
    const entries = pkg.isCask ? casks : formulae;
    return entries.get(packageTarget(pkg)) ?? entries.get(pkg.name);
};

/** Adds descriptions to packages that have none yet. */
export function withDescriptions(packages: PackageEntry[], catalog: CatalogLookup): PackageEntry[] {
    return packages.map((pkg) => {
        const desc = pkg.desc || catalogEntry(pkg, catalog)?.desc;
        return desc && desc !== pkg.desc ? { ...pkg, desc } : pkg;
    });
}

/** The words of a query. Spaces and hyphens are the same: "visual studio" finds "visual-studio-code". */
export function searchWords(query: string): string[] {
    const trimmed = query.trim().toLowerCase();
    const words = trimmed.split(/[\s_-]+/).filter(Boolean);
    return words.length > 0 || !trimmed ? words : [trimmed];
}

const joined = (text: string) => text.toLowerCase().replace(/[\s_-]+/g, "-");
const shortName = (name: string) => name.slice(name.lastIndexOf("/") + 1);

/** Where `word` occurs in lower-case `text`; with `atStart` only at the start of a word. */
function occurrences(text: string, word: string, atStart = false): number[] {
    const found: number[] = [];
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
        if (!atStart || at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1])) found.push(at);
    }
    return found;
}

/** Whether each word of the query is in one of the texts. An empty query matches everything. */
export function matchesSearch(query: string, ...texts: (string | undefined)[]): boolean {
    const lower = texts.map((text) => text?.toLowerCase() ?? "");
    return searchWords(query).every((word) => lower.some((text) => text.includes(word)));
}

/** How well a package matches, lower is better; null if it does not match. */
function rank(
    pkg: PackageEntry,
    info: CatalogEntryInfo | undefined,
    words: string[],
): { tier: number; match?: SearchMatch } | null {
    const phrase = words.join("-");
    const name = joined(pkg.name);
    const short = shortName(name);
    if (name === phrase || short === phrase) return { tier: 0 };

    const others: SearchMatch[] = [
        ...(info?.aliases ?? []).map((text) => ({ kind: "alias" as const, text })),
        ...(info?.appNames ?? []).map((text) => ({ kind: "appName" as const, text })),
    ];
    const exact = others.find(({ text }) => joined(text) === phrase);
    if (exact) return { tier: 1, match: exact };
    const command = info?.commands?.find((text) => joined(text) === phrase);
    const inName = words.every((word) => name.includes(word));
    if (command) return { tier: 2, ...(inName ? {} : { match: { kind: "command", text: command } }) };

    if (name.startsWith(phrase) || short.startsWith(phrase)) return { tier: 3 };
    if (inName) return { tier: occurrences(name, phrase, true).length > 0 ? 4 : 5 };

    const missing = words.filter((word) => !name.includes(word));
    const other = others.find(({ text }) => missing.some((word) => text.toLowerCase().includes(word)));
    const known = [name, ...others.map(({ text }) => text.toLowerCase())];
    const rest = missing.filter((word) => !known.some((text) => text.includes(word)));
    if (rest.length === 0) return { tier: 6, match: other };

    // Only the start of a word counts here: "go" is not about "algorithm".
    const desc = (pkg.desc || info?.desc || "").toLowerCase();
    if (rest.every((word) => occurrences(desc, word, true).length > 0)) {
        return { tier: 7, match: other ?? { kind: "description", text: pkg.desc || info?.desc || "" } };
    }
    return null;
}

/** The matching packages, best first; equally good ones keep their order. */
export function searchPackages(packages: PackageEntry[], query: string, catalog: CatalogLookup): PackageEntry[] {
    const words = searchWords(query);
    if (words.length === 0) return packages;
    return packages
        .flatMap((pkg) => {
            const result = rank(pkg, catalogEntry(pkg, catalog), words);
            return result ? [{ tier: result.tier, pkg: result.match ? { ...pkg, match: result.match } : pkg }] : [];
        })
        .sort((a, b) => a.tier - b.tier)
        .map(({ pkg }) => pkg);
}

/** Splits a text into parts that match the query and parts that do not. */
export function highlightParts(text: string, query: string, atStart = false): { text: string; hit: boolean }[] {
    const lower = text.toLowerCase();
    // Lower-casing changes the length of a few letters, and with it all positions.
    if (lower.length !== text.length) return [{ text, hit: false }];
    const hits = new Array<boolean>(text.length).fill(false);
    for (const word of searchWords(query)) {
        for (const at of occurrences(lower, word, atStart)) hits.fill(true, at, at + word.length);
    }
    const parts: { text: string; hit: boolean }[] = [];
    for (let i = 0; i < text.length; i++) {
        const last = parts.at(-1);
        if (last?.hit === hits[i]) last.text += text[i];
        else parts.push({ text: text[i], hit: hits[i] });
    }
    return parts;
}
