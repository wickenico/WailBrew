import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { GetAppIcon, GetCaskAppDir } from "../../../bindings/WailBrew/app";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import type { PackageEntry } from "../../types";
import PackageTable, { type PackageTableRef } from "../PackageTable";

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

function ShortcutHarness({ onSelect }: { onSelect: (pkg: PackageEntry) => void }) {
    const ref = useRef<PackageTableRef>(null);
    useKeyboardShortcuts(ref);
    return (
        <>
            <input aria-label="Search" className="search-input" defaultValue="test" />
            <PackageTable
                ref={ref}
                cards
                packages={packages}
                columns={columns}
                onSelect={onSelect}
                loading={false}
                selectedPackage={null}
            />
        </>
    );
}

const rowNames = () =>
    screen
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0]?.textContent ?? "");

vi.mock("@tanstack/react-virtual", async () => await import("../../test/virtualizer"));
vi.mock("../../../bindings/WailBrew/app", () => ({
    GetAppIcon: vi.fn(),
    GetCaskAppDir: vi.fn(),
}));

describe("PackageTable", () => {
    it("displays local cask icons in the list and keeps generic icons for unavailable apps", async () => {
        vi.mocked(GetCaskAppDir).mockResolvedValue("/Applications");
        const icon = "data:image/png;base64,local-icon";
        vi.mocked(GetAppIcon).mockResolvedValue(icon);
        const installed: PackageEntry = {
            name: "firefox",
            installedVersion: "123",
            isCask: true,
            isInstalled: true,
            appBundle: "Firefox.app",
        };
        renderTable({
            packages: [
                { name: "firefox", installedVersion: "", isCask: true, isInstalled: true },
                { name: "other-app", installedVersion: "", isCask: true, isInstalled: false, appBundle: "Other.app" },
            ],
            packageMetadata: new Map([["firefox", installed]]),
        });
        await waitFor(() => {
            expect(screen.getByText("firefox").closest("td")?.querySelector("img")).toHaveAttribute("src", icon);
        });
        expect(GetAppIcon).toHaveBeenCalledTimes(1);
        expect(GetAppIcon).toHaveBeenCalledWith("/Applications/Firefox.app");
        expect(screen.getByText("other-app").closest("td")?.querySelector("svg")).toBeInTheDocument();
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

    it("focuses the first card via Cmd+T from the search field and supports keyboard navigation", async () => {
        vi.stubGlobal(
            "ResizeObserver",
            class {
                observe() {}
                disconnect() {}
            },
        );
        const onSelect = vi.fn();
        const { unmount } = render(<ShortcutHarness onSelect={onSelect} />);
        try {
            const search = screen.getByRole("textbox", { name: "Search" });
            act(() => search.focus());
            fireEvent.keyDown(search, { key: "t", metaKey: true });
            const first = screen.getByRole("button", { name: /git/ });
            const second = screen.getByRole("button", { name: /node/ });
            expect(first).toHaveFocus();
            expect(first).toHaveAttribute("tabindex", "0");
            expect(search).toHaveValue("test");
            await userEvent.keyboard("{ArrowDown}");
            expect(second).toHaveFocus();
            await userEvent.keyboard("{Enter}");
            expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: "node" }));
            fireEvent.keyDown(second, { key: "t", metaKey: true });
            expect(first).toHaveFocus();
        } finally {
            unmount();
            vi.unstubAllGlobals();
        }
    });

    it("keeps search results best first until a column is clicked", () => {
        const pkg = (name: string) => ({ name, installedVersion: "1" });
        const results = [pkg("node"), pkg("anode"), pkg("linode")];
        const props = { columns, loading: false, selectedPackage: null, onSelect: vi.fn() };
        const { rerender } = render(<PackageTable {...props} packages={results} searchQuery="node" />);
        expect(rowNames()).toEqual(["node", "anode", "linode"]);
        fireEvent.click(screen.getAllByRole("columnheader")[0]);
        expect(rowNames()).toEqual(["anode", "linode", "node"]);

        // Without a search the list is sorted as before, and the next search starts best first again.
        rerender(<PackageTable {...props} packages={results} />);
        expect(rowNames()).toEqual(["anode", "linode", "node"]);
        rerender(<PackageTable {...props} packages={results} searchQuery="node" />);
        expect(rowNames()).toEqual(["node", "anode", "linode"]);
    });

    it("shows a loading state instead of rows", () => {
        renderTable({ loading: true, packages: [] });
        expect(screen.queryByText("wget")).not.toBeInTheDocument();
    });
});
