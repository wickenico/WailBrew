import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import {
    GetNotificationSettings,
    OpenNotificationSettings,
    RequestNotificationPermission,
    SetNotificationSettings,
} from "../../../bindings/WailBrew/app";
import { resolveAllBindings } from "../../test/bindings";
import NotificationSettings from "../NotificationSettings";

vi.mock("../../../bindings/WailBrew/app");

const off = { enabled: false, updates: true, finished: true, failed: true };
const master = () => screen.findByRole("switch", { name: "macOS Notifications" });
const updates = () => screen.getByRole("switch", { name: "New Package Updates" });
const blocked = "macOS does not allow WailBrew to show notifications.";

beforeEach(() => {
    resolveAllBindings();
    vi.mocked(GetNotificationSettings).mockResolvedValue(off);
    vi.mocked(RequestNotificationPermission).mockResolvedValue(true);
});

it("asks macOS only once the user turns notifications on", async () => {
    render(<NotificationSettings />);
    expect(await master()).not.toBeChecked();
    expect(updates()).toBeDisabled();
    expect(RequestNotificationPermission).not.toHaveBeenCalled();

    await userEvent.click(await master());
    expect(SetNotificationSettings).toHaveBeenCalledWith({ ...off, enabled: true });
    expect(RequestNotificationPermission).toHaveBeenCalledTimes(1);
    expect(updates()).toBeEnabled();
    expect(screen.queryByText(blocked)).not.toBeInTheDocument();
});

it("turns off a single kind", async () => {
    vi.mocked(GetNotificationSettings).mockResolvedValue({ ...off, enabled: true });
    render(<NotificationSettings />);
    await master();
    await userEvent.click(updates());
    expect(SetNotificationSettings).toHaveBeenCalledWith({ ...off, enabled: true, updates: false });
    expect(updates()).not.toBeChecked();
});

it("explains when macOS blocks notifications until they are allowed", async () => {
    vi.mocked(GetNotificationSettings).mockResolvedValue({ ...off, enabled: true });
    vi.mocked(RequestNotificationPermission).mockResolvedValue(false);
    render(<NotificationSettings />);
    expect(await screen.findByText(blocked)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open System Settings" }));
    expect(OpenNotificationSettings).toHaveBeenCalled();

    vi.mocked(RequestNotificationPermission).mockResolvedValue(true);
    act(() => void window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(screen.queryByText(blocked)).not.toBeInTheDocument());
});

it("keeps the old value when saving fails", async () => {
    vi.mocked(SetNotificationSettings).mockRejectedValue(new Error("read-only"));
    render(<NotificationSettings />);
    await userEvent.click(await master());
    await waitFor(async () => expect(await master()).not.toBeChecked());
});
