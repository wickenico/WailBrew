import { describe, expect, it } from "vitest";
import type { PackageEntry } from "../../types";
import { resolveDeepLinkPackage } from "../deepLink";

const formulae: PackageEntry[] = [
    { name: "wget", installedVersion: "1.25", isInstalled: true },
    { name: "terraform", fullName: "hashicorp/tap/terraform", installedVersion: "1.9", isInstalled: true },
];
const casks: PackageEntry[] = [{ name: "iterm2", installedVersion: "3.5", isCask: true, isInstalled: true }];

describe("resolveDeepLinkPackage", () => {
    it("returns installed formulae and casks", () => {
        expect(resolveDeepLinkPackage({ action: "info", name: "wget" }, formulae, casks)).toBe(formulae[0]);
        expect(resolveDeepLinkPackage({ action: "info", name: "iterm2" }, formulae, casks)).toBe(casks[0]);
    });

    it("matches fully qualified tap names", () => {
        expect(resolveDeepLinkPackage({ action: "info", name: "hashicorp/tap/terraform" }, formulae, casks)).toBe(
            formulae[1],
        );
    });

    it("only looks at casks when the link says so", () => {
        expect(resolveDeepLinkPackage({ action: "install", name: "wget", cask: true }, formulae, casks)).toEqual({
            name: "wget",
            installedVersion: "",
            isCask: true,
            isInstalled: false,
        });
    });

    it("treats unknown names as formulae that are not installed", () => {
        expect(resolveDeepLinkPackage({ action: "install", name: "gh" }, formulae, casks)).toEqual({
            name: "gh",
            installedVersion: "",
            isCask: false,
            isInstalled: false,
        });
    });

    it("returns null without a name", () => {
        expect(resolveDeepLinkPackage({ action: "update" }, formulae, casks)).toBeNull();
    });
});
