import { act, renderHook } from "@testing-library/react";
import toast from "react-hot-toast";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ListSnapshots, RestoreSnapshot } from "../../../bindings/WailBrew/app";
import { emit, listenerCount, resetEventBus } from "../../test/eventBus";
import { useBrewfileImport } from "../useBrewfileImport";
import { useSnapshots } from "../useSnapshots";

vi.mock("../../../bindings/WailBrew/app");
vi.mock("../../utils/events", async () => await import("../../test/eventBus"));
vi.mock("react-hot-toast", () => ({ default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

const snapshot = { fileName: "2026-06-15_08-30-00--Work.Brewfile", label: "Work", createdAt: "", size: 1 };
const finished = (status: string) => JSON.stringify({ status, message: `restore ${status}` });

function setup() {
    const refreshPackages = vi.fn().mockResolvedValue(undefined);
    const hook = renderHook(() => {
        const brewfile = useBrewfileImport({ refreshPackages });
        const snapshots = useSnapshots({ active: false, runRestore: brewfile.runBrewfileOperation });
        return { ...brewfile, ...snapshots };
    });
    return { refreshPackages, ...hook };
}

describe("restoring a snapshot", () => {
    let finish: (payload: string) => void;

    beforeEach(() => {
        resetEventBus();
        vi.clearAllMocks();
        vi.mocked(ListSnapshots).mockResolvedValue([]);
        vi.mocked(RestoreSnapshot).mockImplementation(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }) as never,
        );
    });

    const startRestore = (result: ReturnType<typeof setup>["result"]) => {
        act(() => result.current.handleRestoreSnapshot(snapshot));
        act(() => void result.current.handleConfirmRestoreSnapshot());
    };

    it("shows live output and refreshes when it is done", async () => {
        const { result, refreshPackages } = setup();
        act(() => result.current.handleRestoreSnapshot(snapshot));
        act(() => result.current.setRestoreCleanup(true));
        act(() => void result.current.handleConfirmRestoreSnapshot());

        expect(RestoreSnapshot).toHaveBeenCalledWith(snapshot.fileName, true);
        expect(result.current.isBrewfileImportRunning).toBe(true);
        expect(result.current.brewfileLogOpen).toBe(true);

        await act(() => emit("brewfileImportProgress", "Installing git"));
        expect(result.current.brewfileLogs).toBe("Installing git");

        await act(async () => finish(finished("completed")));
        expect(result.current.isBrewfileImportRunning).toBe(false);
        expect(result.current.brewfileStatus).toBe("completed");
        expect(refreshPackages).toHaveBeenCalledTimes(1);
        expect(listenerCount("brewfileImportProgress")).toBe(0);
    });

    it("does not start twice and brings the log back instead", async () => {
        const { result } = setup();
        startRestore(result);
        act(() => result.current.handleCloseBrewfileLog());
        startRestore(result);

        expect(RestoreSnapshot).toHaveBeenCalledTimes(1);
        expect(result.current.brewfileLogOpen).toBe(true);
        await act(async () => finish(finished("completed")));
    });

    it("reports the outcome when the log was closed", async () => {
        const { result } = setup();
        startRestore(result);
        act(() => result.current.handleCloseBrewfileLog());
        await act(async () => finish(finished("failed")));
        expect(toast.error).toHaveBeenCalledWith("restore failed");
    });
});
