import { describe, expect, it } from "vitest";
import { CatalogInfo } from "../../../bindings/WailBrew/backend/brew/models";
import type { PackageEntry } from "../../types";
import {
    catalogLookup,
    EMPTY_CATALOG,
    highlightParts,
    matchesSearch,
    searchPackages,
    withDescriptions,
} from "../search";

const formula = (name: string): PackageEntry => ({ name, installedVersion: "" });
const cask = (name: string): PackageEntry => ({ name, installedVersion: "", isCask: true });

const catalog = catalogLookup(
    new CatalogInfo({
        formulae: {
            go: { desc: "Open source programming language", aliases: ["golang"], commands: ["go", "gofmt"] },
            algol68g: { desc: "Algol 68 compiler" },
            hugo: { desc: "Static site generator" },
            "mango-go": { desc: "Fruit" },
            gopass: { desc: "Password manager for teams" },
            lego: { desc: "Client written in Go" },
            ripgrep: { desc: "Search tool like grep", commands: ["rg"] },
            argc: { desc: "Parser" },
            "postgresql@19": { desc: "Database", aliases: ["postgres"] },
            check_postgres: { desc: "Monitor" },
        },
        casks: {
            "visual-studio-code": { desc: "Code editor", appNames: ["Microsoft Visual Studio Code", "VS Code"] },
        },
    }),
);
const formulae = [...catalog.formulae.keys()].sort().map(formula);
const names = (query: string, packages = formulae) => searchPackages(packages, query, catalog).map(({ name }) => name);

describe("searchPackages", () => {
    it("ranks the exact name, name starts, whole words, other names, then descriptions", () => {
        expect(names("go")).toEqual(["go", "gopass", "mango-go", "algol68g", "hugo", "lego"]);
    });

    it("finds aliases and commands first and says why", () => {
        const [postgres] = searchPackages(formulae, "postgres", catalog);
        expect(postgres).toMatchObject({ name: "postgresql@19", match: { kind: "alias", text: "postgres" } });
        const [ripgrep] = searchPackages(formulae, "rg", catalog);
        expect(ripgrep).toMatchObject({ name: "ripgrep", match: { kind: "command", text: "rg" } });
    });

    it("finds descriptions by all words in any order, but only at the start of a word", () => {
        expect(names("manager password")).toEqual(["gopass"]);
        expect(names("assword")).toEqual([]);
    });

    it("treats spaces and hyphens the same and finds app names", () => {
        const code = [cask("visual-studio-code")];
        expect(names("visual studio", code)).toEqual(["visual-studio-code"]);
        expect(names("Code-Studio", code)).toEqual(["visual-studio-code"]);
        expect(searchPackages(code, "vs code", catalog)[0].match).toEqual({ kind: "appName", text: "VS Code" });
    });

    it("finds tap packages by their short name", () => {
        expect(names("orca", [formula("some/tap/orca-x"), formula("some/tap/orca")])).toEqual([
            "some/tap/orca",
            "some/tap/orca-x",
        ]);
    });

    it("still finds names without the catalog, and everything without a query", () => {
        expect(searchPackages(formulae, "ripgrep", EMPTY_CATALOG)).toHaveLength(1);
        expect(searchPackages(formulae, "  ", catalog)).toBe(formulae);
    });
});

describe("withDescriptions", () => {
    it("fills in missing descriptions only", () => {
        const [go, own] = withDescriptions([formula("go"), { ...formula("hugo"), desc: "own" }], catalog);
        expect(go.desc).toBe("Open source programming language");
        expect(own.desc).toBe("own");
    });

    it("does not mistake object properties for packages", () => {
        expect(withDescriptions([formula("constructor")], catalog)[0].desc).toBeUndefined();
    });
});

it("matchesSearch looks for each word in any of the texts", () => {
    expect(matchesSearch("grep tool", "ripgrep", "Search tool")).toBe(true);
    expect(matchesSearch("grep nothing", "ripgrep", "Search tool")).toBe(false);
    expect(matchesSearch("", "ripgrep")).toBe(true);
});

it("highlightParts marks all words and overlapping matches once", () => {
    const hits = (text: string, query: string, atStart = false) =>
        highlightParts(text, query, atStart)
            .filter(({ hit }) => hit)
            .map(({ text }) => text);
    expect(hits("visual-studio-code", "code visual")).toEqual(["visual", "code"]);
    expect(hits("Algorithms in Go", "go", true)).toEqual(["Go"]);
    expect(hits("a+b (c)", "(c")).toEqual(["(c"]);
});
