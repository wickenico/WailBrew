import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import toast, { Toaster } from "react-hot-toast";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PinBrewPackage, UnpinBrewPackage } from "../../../bindings/WailBrew/app";
import PackageTable from "../../components/PackageTable";
import { resolveAllBindings } from "../../test/bindings";
import type { PackageEntry } from "../../types";
import { useFavoritesAndPins } from "../useFavoritesAndPins";

vi.mock("../../../bindings/WailBrew/app");
vi.mock("@tanstack/react-virtual", async () => await import("../../test/virtualizer"));

const formula: PackageEntry = { name: "docker", installedVersion: "1", latestVersion: "2", isInstalled: true };
const cask: PackageEntry = { ...formula, fullName: "docker", isCask: true };
const wget: PackageEntry = { ...formula, name: "wget" };

const noteOutdatedCount = vi.fn();
const onUpdatesPaused = vi.fn();
let outdated: PackageEntry[] = [];
let casks: PackageEntry[] = [];

function Harness() {
    const [updatablePackages, setUpdatablePackages] = useState([formula, cask, wget]);
    const [installedCasks, setCasks] = useState([cask]);
    outdated = updatablePackages;
    casks = installedCasks;
    const { handleTogglePin } = useFavoritesAndPins({
        updatablePackages,
        setPackages: vi.fn(),
        setCasks,
        setUpdatablePackages,
        noteOutdatedCount,
        onUpdatesPaused,
    });
    return (
        <>
            <button type="button" onClick={() => void handleTogglePin(cask)}>
                pin cask
            </button>
            <PackageTable
                packages={updatablePackages}
                selectedPackage={null}
                loading={false}
                onSelect={vi.fn()}
                columns={[
                    { key: "name", label: "Name", sortable: true },
                    { key: "actions", label: "Actions", sortable: false },
                ]}
                onUpdate={vi.fn()}
                onTogglePin={handleTogglePin}
            />
            <Toaster />
        </>
    );
}

beforeEach(() => {
    resolveAllBindings();
    noteOutdatedCount.mockReset();
    onUpdatesPaused.mockReset();
    vi.mocked(PinBrewPackage).mockResolvedValue("📌 pinned");
    vi.mocked(UnpinBrewPackage).mockResolvedValue("✅ unpinned");
});

afterEach(() => act(() => toast.remove()));

it("pauses updates from the outdated table", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: 'Pin "wget" (block updates)' }));
    expect(PinBrewPackage).toHaveBeenCalledWith("wget");
    expect(outdated).toEqual([formula, cask]);
    expect(noteOutdatedCount).toHaveBeenLastCalledWith(2);
    expect(onUpdatesPaused).toHaveBeenCalledWith(wget);
    expect(await screen.findByText("Updates paused for wget")).toBeInTheDocument();
});

it("only removes the pinned package when a formula and a cask share a name, and undo restores its place", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "pin cask" }));
    expect(outdated).toEqual([formula, wget]);
    expect(casks[0].isPinned).toBe(true);

    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(UnpinBrewPackage).toHaveBeenCalledWith("docker");
    expect(outdated).toEqual([formula, cask, wget]);
    expect(casks[0].isPinned).toBe(false);
    expect(noteOutdatedCount).toHaveBeenLastCalledWith(3);
});

it("keeps the package listed when pinning fails", async () => {
    vi.mocked(PinBrewPackage).mockResolvedValue("❌ Failed to pin");
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: 'Pin "wget" (block updates)' }));
    expect(await screen.findByText("❌ Failed to pin")).toBeInTheDocument();
    expect(outdated).toHaveLength(3);
    expect(onUpdatesPaused).not.toHaveBeenCalled();
});

it("keeps the package paused when undo fails", async () => {
    vi.mocked(UnpinBrewPackage).mockResolvedValue("❌ Failed to unpin");
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "pin cask" }));
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("❌ Failed to unpin")).toBeInTheDocument();
    expect(outdated).toEqual([formula, wget]);
});
