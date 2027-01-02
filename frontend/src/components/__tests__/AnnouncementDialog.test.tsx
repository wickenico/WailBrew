import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GetLandingTab, SetLandingTab } from "../../../bindings/WailBrew/app";
import { useAnnouncements } from "../../hooks/useAnnouncements";
import { announcementStorageKey, meetsAnnouncementVersion, RELEASE_ANNOUNCEMENTS } from "../../utils/announcements";
import AnnouncementDialog from "../AnnouncementDialog";

vi.mock("../../../bindings/WailBrew/app");

const welcome = RELEASE_ANNOUNCEMENTS[0];
const whatsNew = RELEASE_ANNOUNCEMENTS.find(({ id }) => id === "whats-new-1.1") ?? welcome;
const seenKey = announcementStorageKey(welcome.id);

beforeEach(() => {
    localStorage.removeItem(seenKey);
    vi.resetAllMocks();
    vi.mocked(GetLandingTab).mockResolvedValue("casks");
    vi.mocked(SetLandingTab).mockResolvedValue(undefined);
});

describe("release announcements", () => {
    it("waits for the real stable app version, accepts later versions and rejects previews", () => {
        for (const version of [null, "0.5.0", "0.dev", "0.15.8", "1.0.0-rc.1"]) {
            expect(meetsAnnouncementVersion(version, "1.0.0")).toBe(false);
        }
        for (const version of ["1.0.0", "v1.0.0", "1.0.1", "2.0.0"]) {
            expect(meetsAnnouncementVersion(version, "1.0.0")).toBe(true);
        }
        const { result, rerender } = renderHook(
            ({ version }: { version: string | null }) => useAnnouncements(version),
            {
                initialProps: { version: null as string | null },
            },
        );
        expect(result.current.announcement).toBeUndefined();
        rerender({ version: "1.0.0" });
        expect(result.current.announcement?.id).toBe(welcome.id);
    });

    it("persists only this announcement's dismissal and skips it on the next launch", () => {
        const { result, unmount } = renderHook(() => useAnnouncements("1.0.0"));
        act(() => result.current.dismiss());
        expect(result.current.announcement).toBeUndefined();
        expect(localStorage.getItem(seenKey)).toBe("true");
        expect(localStorage.getItem(announcementStorageKey("another-release"))).toBeNull();
        unmount();
        expect(renderHook(() => useAnnouncements("1.0.1")).result.current.announcement).toBeUndefined();
    });

    it("shows the 1.1 highlights after the welcome and only for version 1.1.0 or later", () => {
        localStorage.setItem(seenKey, "true");
        try {
            expect(renderHook(() => useAnnouncements("1.0.2")).result.current.announcement).toBeUndefined();
            const { result } = renderHook(() => useAnnouncements("1.1.0"));
            expect(result.current.announcement?.id).toBe(whatsNew.id);
            act(() => result.current.dismiss());
            expect(localStorage.getItem(announcementStorageKey(whatsNew.id))).toBe("true");
            expect(result.current.announcement).toBeUndefined();
        } finally {
            localStorage.removeItem(announcementStorageKey(whatsNew.id));
        }
    });

    it("allows a development-only preview without acknowledging the real release", () => {
        const { result } = renderHook(() => useAnnouncements("0.15.8"));
        act(() => result.current.preview(welcome.id));
        expect(result.current.isPreview).toBe(true);
        expect(result.current.announcement?.id).toBe(welcome.id);
        act(() => result.current.dismiss());
        expect(localStorage.getItem(seenKey)).toBeNull();
        expect(result.current.announcement).toBeUndefined();
    });

    it("renders decorative fireworks only when the announcement opts in", () => {
        const { container, rerender } = render(
            <AnnouncementDialog announcement={welcome} isPreview onClose={vi.fn()} onNavigate={vi.fn()} />,
        );
        expect(container.querySelector(".announcement-fireworks")).toHaveAttribute("aria-hidden", "true");
        rerender(
            <AnnouncementDialog
                announcement={{ ...welcome, celebration: undefined }}
                isPreview
                onClose={vi.fn()}
                onNavigate={vi.fn()}
            />,
        );
        expect(container.querySelector(".announcement-fireworks")).toBeNull();
    });

    it("preselects the saved start view, saves a changed selection and navigates to it", async () => {
        const close = vi.fn();
        const navigate = vi.fn();
        render(<AnnouncementDialog announcement={welcome} isPreview={false} onClose={close} onNavigate={navigate} />);
        const select = screen.getByRole("combobox");
        await waitFor(() => expect(select).toHaveValue("casks"));
        await userEvent.selectOptions(select, "dashboard");
        await userEvent.click(screen.getByRole("button", { name: "Get started" }));
        expect(SetLandingTab).toHaveBeenCalledWith("dashboard");
        expect(navigate).toHaveBeenCalledExactlyOnceWith("dashboard");
        expect(close).toHaveBeenCalledOnce();
    });

    it("does not save anything when keeping existing settings or dismissing a preview", async () => {
        const close = vi.fn();
        const navigate = vi.fn();
        const { unmount } = render(
            <AnnouncementDialog announcement={welcome} isPreview={false} onClose={close} onNavigate={navigate} />,
        );
        const select = screen.getByRole("combobox");
        await waitFor(() => expect(select).toHaveValue("casks"));
        await userEvent.selectOptions(select, "dashboard");
        await userEvent.click(screen.getByRole("button", { name: "Keep current settings" }));
        expect(SetLandingTab).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
        unmount();

        render(<AnnouncementDialog announcement={welcome} isPreview onClose={close} onNavigate={navigate} />);
        const previewSelect = screen.getByRole("combobox");
        await waitFor(() => expect(previewSelect).toHaveValue("casks"));
        await userEvent.selectOptions(previewSelect, "dashboard");
        await userEvent.click(screen.getByRole("button", { name: "Get started" }));
        expect(SetLandingTab).not.toHaveBeenCalled();
        expect(navigate).toHaveBeenCalledExactlyOnceWith("dashboard");
        expect(close).toHaveBeenCalledTimes(2);
    });

    it("keeps the selection open when saving fails", async () => {
        vi.mocked(SetLandingTab).mockRejectedValue(new Error("Cannot save"));
        const close = vi.fn();
        const navigate = vi.fn();
        render(<AnnouncementDialog announcement={welcome} isPreview={false} onClose={close} onNavigate={navigate} />);
        const select = screen.getByRole("combobox");
        await waitFor(() => expect(select).toHaveValue("casks"));
        await userEvent.selectOptions(select, "dashboard");
        await userEvent.click(screen.getByRole("button", { name: "Get started" }));
        expect(await screen.findByRole("alert")).toBeInTheDocument();
        expect(select).toHaveValue("dashboard");
        expect(close).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
    });

    it("navigates to the already saved view without rewriting settings", async () => {
        const navigate = vi.fn();
        render(<AnnouncementDialog announcement={welcome} isPreview={false} onClose={vi.fn()} onNavigate={navigate} />);
        await waitFor(() => expect(screen.getByRole("combobox")).toHaveValue("casks"));
        await userEvent.click(screen.getByRole("button", { name: "Get started" }));
        expect(navigate).toHaveBeenCalledExactlyOnceWith("casks");
        expect(SetLandingTab).not.toHaveBeenCalled();
    });

    it("lists the feature highlights and jumps to a feature when its action is used", async () => {
        const close = vi.fn();
        const navigate = vi.fn();
        render(<AnnouncementDialog announcement={whatsNew} isPreview={false} onClose={close} onNavigate={navigate} />);
        expect(screen.getAllByRole("listitem")).toHaveLength(whatsNew.features?.length ?? -1);
        expect(screen.queryByRole("combobox")).toBeNull();
        expect(GetLandingTab).not.toHaveBeenCalled();

        await userEvent.click(screen.getByRole("button", { name: /Open history/ }));
        expect(navigate).toHaveBeenCalledExactlyOnceWith("history");
        expect(close).toHaveBeenCalledOnce();

        await userEvent.click(screen.getByRole("button", { name: /Open settings/ }));
        expect(navigate).toHaveBeenLastCalledWith("settings");
        await userEvent.click(screen.getByRole("button", { name: /Open Security/ }));
        expect(navigate).toHaveBeenLastCalledWith("security");
    });

    it("closes without navigating from the footer button", async () => {
        const close = vi.fn();
        const navigate = vi.fn();
        render(<AnnouncementDialog announcement={whatsNew} isPreview={false} onClose={close} onNavigate={navigate} />);
        await userEvent.click(screen.getByRole("button", { name: "Get started" }));
        expect(close).toHaveBeenCalledOnce();
        expect(navigate).not.toHaveBeenCalled();
    });
});
