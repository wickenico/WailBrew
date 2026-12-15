import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GetAppIcon } from "../../../bindings/WailBrew/app";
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

vi.mock("../../../bindings/WailBrew/app", () => ({ GetAppIcon: vi.fn() }));
vi.mock("@tanstack/react-virtual", async () => await import("../../test/virtualizer"));

describe("PackageTable", () => {
    it("groups sorted cards in pairs and supports vertical and horizontal navigation", async () => {
        const { onSelect, container } = renderTable({ cards: true });
        const rows = container.querySelectorAll(".package-grid-row");
        expect(rows).toHaveLength(2);
        expect(rows[0].children).toHaveLength(2);
        expect(rows[1].children).toHaveLength(1);
        await userEvent.click(screen.getByText("git"));
        await userEvent.keyboard("{ArrowRight}{Enter}");
        expect(onSelect).toHaveBeenLastCalledWith(packages[1]);
        await userEvent.keyboard("{ArrowLeft}{ArrowDown}{Enter}");
        expect(onSelect).toHaveBeenLastCalledWith(packages[0]);
    });

    it("shows a cask description and keeps the info action separate from selection", async () => {
        const cask = { name: "firefox", desc: "Web browser", isCask: true, installedVersion: "120" };
        const onShowInfo = vi.fn();
        const { onSelect } = renderTable({ cards: true, packages: [cask], onShowInfo });
        await userEvent.click(screen.getByTitle(/Show info for/));
        expect(onShowInfo).toHaveBeenCalledWith(cask);
        expect(onSelect).not.toHaveBeenCalled();
        await userEvent.click(screen.getByText("Web browser"));
        expect(onSelect).toHaveBeenCalledWith(cask);
    });

    it("keeps the sort bar and sorts mixed cards by type, size and name", async () => {
        const rows = [packages[0], { ...packages[1], isCask: true }, packages[2]];
        const { container } = renderTable({ cards: true, packages: rows });
        const names = () => Array.from(container.querySelectorAll("strong"), (n) => n.textContent);
        await userEvent.click(screen.getByRole("button", { name: "Package type" }));
        expect(names()[0]).toBe("node");
        await userEvent.click(screen.getByRole("button", { name: "Size" }));
        expect(names()).toEqual(["wget", "git", "node"]);
        await userEvent.click(screen.getByRole("button", { name: "Name" }));
        await userEvent.click(screen.getByRole("button", { name: "Name" }));
        expect(names()).toEqual(["wget", "node", "git"]);
    });

    it("reads only installed cask icons, caches them and identifies same-name packages by type", async () => {
        const formula = { ...packages[0], appPath: "/Applications/Other.app" };
        const cask = { ...formula, isCask: true, appPath: "/Applications/Sample.app" };
        const props = {
            cards: true,
            packages: [
                formula,
                cask,
                { ...cask, name: "other", isInstalled: false, appPath: "/Applications/Absent.app" },
            ],
            selectedPackage: cask,
        };
        vi.mocked(GetAppIcon).mockResolvedValue("data:image/png;base64,AAA");
        const { container, unmount } = renderTable(props);
        expect(screen.getAllByText("Cask")).toHaveLength(2);
        expect(screen.getByText("Formula")).toBeVisible();
        expect(container.querySelectorAll(".package-card.selected")).toHaveLength(1);
        expect(await screen.findByRole("presentation")).toHaveAttribute("src", "data:image/png;base64,AAA");
        unmount();
        renderTable(props);
        await screen.findByRole("presentation");
        expect(GetAppIcon).toHaveBeenCalledTimes(1);
        expect(GetAppIcon).toHaveBeenCalledWith(cask.appPath);
    });

    it("preserves descending size order between list and cards", async () => {
        const props = { packages, columns, selectedPackage: null, loading: false, onSelect: vi.fn() };
        const { container, rerender } = renderTable(props);
        await userEvent.click(screen.getByText("Size"));
        await userEvent.click(screen.getByText("Size"));
        rerender(<PackageTable {...props} cards />);
        expect(container.querySelector("strong")?.textContent).toBe("node");
        await userEvent.click(screen.getByRole("button", { name: "Size" }));
        rerender(<PackageTable {...props} />);
        expect(rowNames()).toEqual(["wget", "git", "node"]);
    });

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
