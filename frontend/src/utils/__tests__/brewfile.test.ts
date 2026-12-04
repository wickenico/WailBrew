import { describe, expect, it } from "vitest";
import { type BrewfilePreview, brewfileName, groupBrewfileEntries, needsMas, summarizeBrewfile } from "../brewfile";

const preview = (overrides: Partial<BrewfilePreview> = {}): BrewfilePreview => ({
    path: "/Users/me/dotfiles/Brewfile",
    entries: [
        { kind: "brew", name: "git", status: "installed" },
        { kind: "cask", name: "iterm2", status: "missing" },
        { kind: "tap", name: "hashicorp/tap", status: "missing" },
        { kind: "brew", name: "gh", status: "missing" },
        { kind: "mas", name: "Xcode", status: "unknown", masId: "497799835" },
    ],
    otherLines: ['vscode "golang.go"'],
    masAvailable: false,
    ...overrides,
});

describe("groupBrewfileEntries", () => {
    it("groups by kind with taps first and missing entries first", () => {
        const groups = groupBrewfileEntries(preview().entries);
        expect(groups.map((g) => g.kind)).toEqual(["tap", "brew", "cask", "mas"]);
        expect(groups[1].entries.map((e) => e.name)).toEqual(["gh", "git"]);
    });

    it("drops empty groups", () => {
        const groups = groupBrewfileEntries([{ kind: "cask", name: "iterm2", status: "missing" }]);
        expect(groups.map((g) => g.kind)).toEqual(["cask"]);
    });
});

describe("summarizeBrewfile", () => {
    it("counts App Store apps separately", () => {
        expect(summarizeBrewfile(preview())).toEqual({ missing: 3, installed: 1, appStore: 1 });
    });
});

describe("needsMas", () => {
    it("is true only for mas entries without the mas CLI", () => {
        expect(needsMas(preview())).toBe(true);
        expect(needsMas(preview({ masAvailable: true }))).toBe(false);
        expect(needsMas(preview({ entries: [{ kind: "brew", name: "git", status: "installed" }] }))).toBe(false);
    });
});

describe("brewfileName", () => {
    it("returns the last path segment", () => {
        expect(brewfileName("/Users/me/dotfiles/Brewfile")).toBe("Brewfile");
        expect(brewfileName("Brewfile")).toBe("Brewfile");
    });
});
