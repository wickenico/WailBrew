import { render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GetMacOSVersion } from "../../../bindings/WailBrew/app";
import i18n from "../../i18n";
import PermissionDialog from "../PermissionDialog";

vi.mock("../../../bindings/WailBrew/app");

it("recommends restricted folders on macOS 27.3 and shows only reported paths", async () => {
    vi.mocked(GetMacOSVersion).mockResolvedValue("27.3.1");
    const path = "/Users/example/Library/Application Support/Example";
    render(<PermissionDialog open kind="disk" paths={[path]} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    await waitFor(() => expect(GetMacOSVersion).toHaveBeenCalled());
    expect(screen.getByText(i18n.t("dialogs.granularDiskAccessRequired"))).toBeInTheDocument();
    expect(screen.getByText(path)).toBeInTheDocument();
});

it("retains the older permission guidance for macOS 27.2", async () => {
    vi.mocked(GetMacOSVersion).mockResolvedValue("27.2");
    render(<PermissionDialog open kind="disk" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(await screen.findByText(i18n.t("dialogs.fullDiskAccessRequired"))).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("dialogs.permissionDeniedPaths"))).not.toBeInTheDocument();
});

it("uses conditional per-app guidance when the OS version is unknown", async () => {
    vi.mocked(GetMacOSVersion).mockResolvedValue("");
    render(<PermissionDialog open kind="adopt" app="Example" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    await waitFor(() => expect(GetMacOSVersion).toHaveBeenCalled());
    expect(screen.getByText(i18n.t("dialogs.granularAppAccessRequired", { app: "Example" }))).toBeInTheDocument();
});
