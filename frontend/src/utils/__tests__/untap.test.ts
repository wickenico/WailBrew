import { describe, expect, it } from "vitest";
import { parseUntapBlockers } from "../untap";

describe("parseUntapBlockers", () => {
    it("lists the installed packages that block the untap", () => {
        const log = [
            "Untapping user/tools...",
            "Error: Refusing to untap user/tools because it contains the following installed formulae or casks:",
            "contains the following installed formulae or casks:",
            "⚠️ toolone",
            "▲ tooltwo",
            "❌ untap failed: exit status 1",
        ].join("\n");

        expect(parseUntapBlockers(log)).toEqual(["toolone", "tooltwo"]);
    });

    it("returns nothing for a successful untap", () => {
        expect(parseUntapBlockers("Untapping user/tools...\nUntapped 3 formulae")).toEqual([]);
    });

    it("returns nothing when the failure has another cause", () => {
        expect(parseUntapBlockers("Untapping user/tools...\n❌ failed: no such tap")).toEqual([]);
    });

    it("stops at the final error line and skips error text", () => {
        const log = [
            "contains the following installed formulae or casks:",
            "alpha",
            "Error: something else",
            "beta",
            "failed: exit status 1",
            "gamma",
        ].join("\n");

        expect(parseUntapBlockers(log)).toEqual(["alpha", "beta"]);
    });
});
