import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PackageEntry } from "../../types";
import PackageTable from "../PackageTable";

const columns = [
    { key: "name", label: "Name", sortable: true },
    { key: "installedVersion", label: "Version", sortable: true },
    { key: "size", label: "Size", sortable: true },
];

const packages: PackageEntry[] = [
    { name: "wget", installedVersion: "1.21", size: "5M", isInstalled: true },
    { name: "node", installedVersion: "22.1", size: "80M", isInstalled: true },
    { name: "git", installedVersion: "2.45", size: "50M", isInstalled: true },
];

function renderTable(props: Partial<React.ComponentProps<typeof PackageTable>> = {}) {
    const onSelect = vi.fn();
    const utils = render(
        <PackageTable
            packages={packages}
            selectedPackage={null}
            loading={false}
            onSelect={onSelect}
            columns={columns}
            {...props}
        />,
    );
    return { onSelect, ...utils };
}

const rowNames = () =>
    screen
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0]?.textContent ?? "");

vi.mock("@tanstack/react-virtual", async () => await import("../../test/virtualizer"));

describe("PackageTable", () => {
    it("renders the column headers", () => {
        renderTable();
        for (const column of columns) {
            expect(screen.getByText(column.label)).toBeInTheDocument();
        }
    });

    it("selects a package when its row is clicked", async () => {
        const { onSelect } = renderTable();
        await userEvent.click(screen.getByText("node"));
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: "node" }));
    });

    it("exposes row count, row indexes and selection state to assistive tech", () => {
        renderTable({ selectedPackage: packages[1] });
        expect(screen.getByRole("table")).toHaveAttribute("aria-rowcount", String(packages.length + 1));
        const rows = screen.getAllByRole("row");
        expect(rows[0]).toHaveAttribute("aria-rowindex", "1");
        expect(rows[1]).toHaveAttribute("aria-rowindex", "2");
        const selected = rows.slice(1).filter((row) => row.getAttribute("aria-selected") === "true");
        expect(selected).toHaveLength(1);
        expect(within(selected[0]).getAllByRole("cell")[0]).toHaveTextContent("node");
    });

    it("shows a package warning on keyboard focus and hides it on Escape", async () => {
        renderTable({ packages: [{ ...packages[0], warning: "Deprecated formula" }] });
        const trigger = screen.getByRole("button", { name: "Deprecated formula" });
        act(() => trigger.focus());
        expect(screen.getByRole("tooltip")).toHaveTextContent("Deprecated formula");
        await userEvent.keyboard("{Escape}");
        expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("sorts by name ascending by default and reverses when the Name header is clicked", async () => {
        renderTable();
        expect(rowNames().join(",")).toMatch(/git.*node.*wget/);
        await userEvent.click(screen.getByText("Name"));
        expect(rowNames().join(",")).toMatch(/wget.*node.*git/);
        await userEvent.click(screen.getByText("Name"));
        expect(rowNames().join(",")).toMatch(/git.*node.*wget/);
    });

    it("shows an unavailable size as a dash without masking versions or measured sizes", () => {
        renderTable({
            packages: [
                { name: "git", installedVersion: "Unknown", size: "Unknown" },
                { name: "wget", installedVersion: "1.21" },
                { name: "node", installedVersion: "22.1", size: "0B" },
            ],
        });
        expect(screen.getAllByTitle("Size unavailable").map((cell) => cell.textContent)).toEqual(["—", "—"]);
        expect(screen.getByText("Unknown")).toBeVisible();
        expect(screen.getByText("0B")).toBeVisible();
    });

    it("sorts sizes by their byte value, not alphabetically", async () => {
        renderTable();
        await userEvent.click(screen.getByText("Size"));
        expect(rowNames().join(",")).toMatch(/wget.*git.*node/);
    });

    it("keeps favorites on top when that sort option is on", () => {
        renderTable({
            sortFavoritesToTop: true,
            packages: packages.map((pkg) => (pkg.name === "wget" ? { ...pkg, isFavorite: true } : pkg)),
        });
        expect(rowNames()[0]).toContain("wget");
    });

    it("toggles a package in multi-select mode", async () => {
        const onTogglePackageSelect = vi.fn();
        const { onSelect } = renderTable({
            multiSelectMode: true,
            selectedPackages: new Set(["node"]),
            onTogglePackageSelect,
            onSelectAllPackages: vi.fn(),
            onDeselectAllPackages: vi.fn(),
        });
        const nodeRow = screen.getByText("node").closest("tr") as HTMLElement;
        await userEvent.click(within(nodeRow).getAllByRole("button")[0]);
        expect(onTogglePackageSelect).toHaveBeenCalledWith("node");
        expect(onSelect).not.toHaveBeenCalled();
    });

    it("shows a loading state instead of rows", () => {
        renderTable({ loading: true, packages: [] });
        expect(screen.queryByText("wget")).not.toBeInTheDocument();
    });
});
