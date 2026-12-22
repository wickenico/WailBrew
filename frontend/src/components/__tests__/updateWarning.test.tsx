import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { useBackendEvents } from "../../hooks/useBackendEvents";
import { useStartupUpdateToast } from "../../hooks/useStartupUpdateToast";
import { useUpdateWarning } from "../../hooks/useUpdateWarning";
import i18n from "../../i18n";
import { emit, resetEventBus } from "../../test/eventBus";
import { showAppToast } from "../AppToast";
import UpdateWarningBanner, { OutdatedEmptyState } from "../UpdateWarningBanner";

vi.mock("../../utils/events", async () => await import("../../test/eventBus"));
vi.mock("../AppToast", () => ({ showAppToast: vi.fn() }));
const failed = { message: "error", brokenTaps: ["owner/local", "owner/missing"] };
beforeEach(() => {
    resetEventBus();
    vi.clearAllMocks();
});

it("reserves the empty all-clear for a confirmed refresh", () => {
    const { rerender } = render(<OutdatedEmptyState status="pending" />);
    const success = i18n.t("table.allUpToDate");
    expect(screen.queryByText(success)).toBeNull();
    rerender(<OutdatedEmptyState status="incomplete" />);
    expect(screen.queryByText(success)).toBeNull();
    rerender(<OutdatedEmptyState status="complete" />);
    expect(screen.getByText(success)).toBeInTheDocument();
});

it("offers removal only for a locally configured tap", async () => {
    const remove = vi.fn();
    render(
        <UpdateWarningBanner
            warning={failed}
            repositories={[{ name: "owner/local" }]}
            onUntap={remove}
            onRetry={vi.fn()}
            onManage={vi.fn()}
        />,
    );
    expect(screen.getByText(/owner\/missing/)).toBeInTheDocument();
    const button = screen.getByText(i18n.t("updateWarning.untap"));
    expect(button).toHaveAttribute("title", i18n.t("buttons.untap", { name: "owner/local" }));
    expect(button.title).toContain("owner/local");
    await userEvent.click(button);
    expect(remove).toHaveBeenCalledWith("owner/local");
});

it("waits for the warning and resets on the next refresh", async () => {
    const { result } = renderHook(() => {
        const warning = useUpdateWarning();
        useStartupUpdateToast([], false, false, warning, vi.fn());
        return warning;
    });
    expect(showAppToast).not.toHaveBeenCalled();
    await act(() => emit("brewUpdateWarning", ""));
    expect(showAppToast).toHaveBeenCalledWith("startup-up-to-date", expect.any(Number), expect.any(Function));
    await act(() => emit("brewUpdatePending", ""));
    expect(result.current).toBeUndefined();
    await act(() => emit("brewUpdateWarning", JSON.stringify(failed)));
    expect(result.current).toEqual(failed);
});
it("does not give the all-clear when a failure arrives before the list", () => {
    const { rerender } = renderHook((loading: boolean) => useStartupUpdateToast([], loading, false, failed, vi.fn()), {
        initialProps: true,
    });
    rerender(false);
    expect(showAppToast).not.toHaveBeenCalled();
});
it("still announces a known WailBrew update after a partial refresh", () => {
    renderHook(() =>
        useStartupUpdateToast(
            [{ name: "wailbrew", installedVersion: "1", latestVersion: "2" }],
            false,
            false,
            failed,
            vi.fn(),
        ),
    );
    expect(showAppToast).toHaveBeenCalledWith("startup-wailbrew-update", expect.any(Number), expect.any(Function));
});

it("only suppresses refresh log alerts where the inline warning is shown", async () => {
    const options = {
        setView: vi.fn(),
        clearSelection: vi.fn(),
        refreshPackages: vi.fn(),
        requestTrust: vi.fn(),
        showAbout: vi.fn(),
        showUpdate: vi.fn(),
        showRestart: vi.fn(),
        toggleShortcuts: vi.fn(),
        openSessionLogs: vi.fn(),
        isInitialLoad: () => false,
    };
    const { rerender } = renderHook((inOutdatedView: boolean) => useBackendEvents({ ...options, inOutdatedView }), {
        initialProps: true,
    });
    const failure = "ERROR: brew update failed: exit status 1\nOutput: missing tap";
    await emit("sessionLogError", failure);
    await emit("sessionLogError", "ERROR: Command timed out after 5m0s: brew [update]");
    expect(showAppToast).not.toHaveBeenCalled();
    await emit("sessionLogError", "ERROR: brew upgrade demo failed: exit status 1");
    expect(showAppToast).toHaveBeenCalledTimes(1);
    rerender(false);
    await emit("sessionLogError", failure);
    expect(showAppToast).toHaveBeenCalledTimes(2);
});
