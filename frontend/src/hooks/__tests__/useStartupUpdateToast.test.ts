import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { showAppToast } from "../../components/AppToast";
import { useStartupUpdateToast } from "../useStartupUpdateToast";
import { useUpdateWarning } from "../useUpdateWarning";

vi.mock("../../components/AppToast", () => ({ showAppToast: vi.fn() }));
let emit: (payload: string) => void;
vi.mock("../../utils/events", () => ({
    onEvent: (_name: string, callback: typeof emit) => {
        emit = callback;
    },
}));

beforeEach(() => vi.clearAllMocks());

const warning = JSON.stringify({ message: "update failed", brokenTaps: ["owner/tools"] });

function startup(names: string[] = [], failed = false) {
    const packages = names.map((name) => ({ name, installedVersion: "1", latestVersion: "2" }));
    return renderHook((loading) => useStartupUpdateToast(packages, loading, failed, useUpdateWarning(), vi.fn()), {
        initialProps: true,
    });
}

it("waits for the refresh result and stays silent if the warning arrives last", () => {
    const { rerender } = startup();
    rerender(false);
    expect(showAppToast).not.toHaveBeenCalled();
    act(() => emit(warning));
    expect(showAppToast).not.toHaveBeenCalled();
    act(() => emit(""));
    expect(showAppToast).not.toHaveBeenCalled();
});

it("does not infer WailBrew is current from a partial list of other updates", () => {
    const { rerender } = startup(["wget"]);
    act(() => emit(warning));
    rerender(false);
    expect(showAppToast).not.toHaveBeenCalled();
});

it("still announces a known WailBrew update after a partial refresh", () => {
    const { rerender } = startup(["WailBrew"]);
    act(() => emit(warning));
    rerender(false);
    expect(showAppToast).toHaveBeenCalledWith("startup-wailbrew-update", expect.anything(), expect.any(Function));
});

it("does not wait for the warning event to announce a known update", () => {
    const { rerender } = startup(["WailBrew"]);
    rerender(false);
    expect(showAppToast).toHaveBeenCalledTimes(1);
    act(() => emit(warning));
    expect(showAppToast).toHaveBeenCalledTimes(1);
});

it("announces a successful empty check only once", () => {
    const { rerender } = startup();
    rerender(false);
    act(() => emit(""));
    act(() => emit(warning));
    expect(showAppToast).toHaveBeenCalledTimes(1);
    expect(showAppToast).toHaveBeenCalledWith("startup-up-to-date", expect.anything(), expect.any(Function));
});

it("stays silent when the outdated check fails", () => {
    const { rerender } = startup([], true);
    act(() => emit(""));
    rerender(false);
    expect(showAppToast).not.toHaveBeenCalled();
});
