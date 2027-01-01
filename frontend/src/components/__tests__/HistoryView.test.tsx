import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { ClearHistory, GetHistory } from "../../../bindings/WailBrew/app";
import { Action } from "../../../bindings/WailBrew/backend/history/models";
import { resolveAllBindings } from "../../test/bindings";
import { emit } from "../../test/eventBus";
import HistoryView from "../HistoryView";

vi.mock("../../../bindings/WailBrew/app");
vi.mock("../../utils/events", async () => await import("../../test/eventBus"));

const time = new Date().toISOString();
const updated = (name: string) => ({ name, isCask: false, action: Action.Updated, from: "1.0", to: "2.0" });
const onShowInfo = vi.fn();
const onClose = vi.fn();

beforeEach(() => {
    resolveAllBindings();
    onShowInfo.mockReset();
    onClose.mockReset();
    vi.mocked(GetHistory).mockResolvedValue([
        { time, outside: false, changes: [updated("git"), updated("wget")] },
        {
            time,
            outside: true,
            changes: [{ name: "firefox", isCask: true, action: Action.Installed, to: "99" }],
        },
        { time, outside: false, changes: [], error: "'curl' broke" },
    ]);
});

const show = () => render(<HistoryView onShowInfo={onShowInfo} onClose={onClose} />);

it("shows who changed what and opens package details", async () => {
    show();
    await userEvent.click(await screen.findByRole("button", { name: "firefox" }));
    expect(onShowInfo).toHaveBeenCalledWith(expect.objectContaining({ name: "firefox", isCask: true }));
    expect(screen.getByText(/^noticed at/)).toBeInTheDocument();
    expect(screen.getByText("'curl' broke")).toBeInTheDocument();

    expect(screen.queryByText("wget")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Packages: 2/ }));
    expect(screen.getByRole("button", { name: "wget" })).toBeInTheDocument();
    expect(screen.getAllByText("Updated · 1.0 → 2.0")).toHaveLength(2);
});

it("filters and searches", async () => {
    show();
    await screen.findByText("firefox");
    await userEvent.click(screen.getByRole("button", { name: "Failed" }));
    expect(screen.queryByText("firefox")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Failed" }));
    await userEvent.type(screen.getByRole("textbox"), "wget");
    expect(screen.getByRole("button", { name: "wget" })).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox"), "xyz");
    expect(screen.getByText("No matching results.")).toBeInTheDocument();
});

it("clears only after a confirmation", async () => {
    show();
    await screen.findByText("firefox");
    await userEvent.click(screen.getByRole("button", { name: "Clear history" }));
    expect(ClearHistory).not.toHaveBeenCalled();
    await userEvent.click(screen.getAllByRole("button", { name: "Clear history" }).at(-1) as HTMLElement);
    expect(ClearHistory).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/^Nothing recorded yet/)).toBeInTheDocument();
});

it("reloads after a change and closes with Escape", async () => {
    show();
    await screen.findByText("firefox");
    vi.mocked(GetHistory).mockResolvedValue([{ time, outside: false, changes: [updated("fd")] }]);
    await act(async () => void (await emit("historyChanged", "")));
    await waitFor(() => expect(screen.getByText("fd")).toBeInTheDocument());
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
});

it("shows why the history cannot be read", async () => {
    vi.mocked(GetHistory).mockRejectedValue(new Error("cannot read history.json"));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("cannot read history.json");
});
