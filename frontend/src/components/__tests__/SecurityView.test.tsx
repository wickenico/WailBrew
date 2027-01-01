import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { FormulaFindings, PackageEntry, Vulnerability } from "../../types";
import type { FindingUpdate } from "../../utils/vulnerabilities";
import SecurityView from "../SecurityView";

const advisory = (id: string, severity: string, fixedVersions: string[], fixAvailable: boolean): Vulnerability => ({
    id,
    severity,
    summary: "",
    aliases: [],
    fixedVersions,
    fixAvailable,
});
const finding = (formula: string, vulnerability: Vulnerability): FormulaFindings => ({
    formula,
    version: "1",
    repoUrl: "",
    vulnerabilities: [vulnerability],
});
const newer = (name: string): PackageEntry => ({ name, installedVersion: "1", latestVersion: "2", isInstalled: true });

const COMMIT = "6b1e6dd9b6f2a1c0f3f5d1e2a7b8c9d0e1f2a3b4";

function setup(updateDisabled = false) {
    const onUpdate = vi.fn();
    render(
        <SecurityView
            report={{
                findings: [
                    finding("curl", advisory("CVE-1", "critical", ["2"], true)),
                    finding("wget", advisory("CVE-2", "low", ["2"], true)),
                    finding("openssl@3", advisory("CVE-3", "high", [COMMIT], false)),
                    finding("git", advisory("CVE-4", "high", [], false)),
                ],
                skippedFormulae: [],
                checked: 4,
                complete: true,
                outdatedWithoutSbom: [],
                unscannedFormulae: {},
            }}
            error={null}
            scanning={false}
            onScan={vi.fn()}
            updates={
                new Map<string, FindingUpdate>([
                    ["curl", { state: "available", pkg: newer("curl") }],
                    ["wget", { state: "available", pkg: newer("wget") }],
                    ["openssl@3", { state: "none" }],
                    ["git", { state: "paused" }],
                ])
            }
            updateDisabled={updateDisabled}
            onUpdate={onUpdate}
            onOpenFormula={vi.fn()}
        />,
    );
    return onUpdate;
}

it("updates one affected package or all that have a newer version", () => {
    const onUpdate = setup();
    fireEvent.click(screen.getByRole("button", { name: "Update curl to 2" }));
    expect(onUpdate).toHaveBeenLastCalledWith([newer("curl")]);

    fireEvent.click(screen.getByRole("button", { name: "Update affected (2)" }));
    expect(onUpdate).toHaveBeenLastCalledWith([newer("curl"), newer("wget")]);
});

it("updates only what the filters show", () => {
    const onUpdate = setup();
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "high" } });
    fireEvent.click(screen.getByRole("button", { name: "Update affected (1)" }));
    expect(onUpdate).toHaveBeenCalledWith([newer("curl")]);
});

it("says why a package cannot be updated and does not show commits as versions", () => {
    setup();
    expect(screen.getByText("No newer version in Homebrew")).toBeTruthy();
    expect(screen.getByText("Updates paused")).toBeTruthy();
    expect(screen.getByText("Fixed in the source code, no released version listed")).toBeTruthy();
    expect(document.body.textContent).not.toContain(COMMIT);
});

it("cannot start a second update", () => {
    setup(true);
    expect(screen.getByRole("button", { name: "Update affected (2)" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Update curl to 2" })).toHaveProperty("disabled", true);
});
