import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PreviewBrewCommand } from "../../../bindings/WailBrew/app";
import ConfirmDialog from "../ConfirmDialog";
import LogDialog from "../LogDialog";

vi.mock("../../../bindings/WailBrew/app");

describe("ConfirmDialog", () => {
    it("renders nothing while closed", () => {
        render(<ConfirmDialog open={false} message="Install wget?" onConfirm={vi.fn()} onCancel={vi.fn()} />);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("confirms and cancels", async () => {
        const onConfirm = vi.fn();
        const onCancel = vi.fn();
        render(
            <ConfirmDialog
                open
                message="Install wget?"
                confirmLabel="Yes, install"
                onConfirm={onConfirm}
                onCancel={onCancel}
            />,
        );
        expect(screen.getByRole("dialog")).toHaveTextContent("Install wget?");
        await userEvent.click(screen.getByRole("button", { name: "Yes, install" }));
        expect(onConfirm).toHaveBeenCalledTimes(1);
        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it("warns about dependents before an uninstall", () => {
        render(
            <ConfirmDialog
                open
                message="Uninstall openssl?"
                dependents={["curl", "git"]}
                onConfirm={vi.fn()}
                onCancel={vi.fn()}
            />,
        );
        expect(screen.getByText("curl")).toBeInTheDocument();
        expect(screen.getByText("git")).toBeInTheDocument();
    });

    it("toggles the zap checkbox", async () => {
        const onCheckboxChange = vi.fn();
        render(
            <ConfirmDialog
                open
                message="Uninstall firefox?"
                checkboxLabel="Also remove app data"
                checkboxChecked={false}
                onCheckboxChange={onCheckboxChange}
                onConfirm={vi.fn()}
                onCancel={vi.fn()}
            />,
        );
        await userEvent.click(screen.getByLabelText("Also remove app data"));
        expect(onCheckboxChange).toHaveBeenCalledWith(true);
    });

    it("previews the exact brew command", async () => {
        vi.mocked(PreviewBrewCommand).mockResolvedValue("brew install wget");
        render(
            <ConfirmDialog
                open
                message="Install wget?"
                commandSpec={{ action: "install", targets: ["wget"], isCask: false }}
                onConfirm={vi.fn()}
                onCancel={vi.fn()}
            />,
        );
        expect(await screen.findByText("brew install wget")).toBeInTheDocument();
        expect(PreviewBrewCommand).toHaveBeenCalledWith("install", ["wget"], false, false, []);
    });

    it("cancels on Escape", async () => {
        const onCancel = vi.fn();
        render(<ConfirmDialog open message="Install wget?" onConfirm={vi.fn()} onCancel={onCancel} />);
        await userEvent.keyboard("{Escape}");
        expect(onCancel).toHaveBeenCalled();
    });
});

describe("LogDialog", () => {
    it("shows streamed output and the running state", () => {
        const { rerender } = render(
            <LogDialog open title="Install wget" log="==> Downloading" isRunning onClose={vi.fn()} />,
        );
        expect(screen.getByText("==> Downloading")).toBeInTheDocument();
        expect(screen.getAllByText("Running...").length).toBeGreaterThan(0);

        rerender(
            <LogDialog
                open
                title="Install wget"
                log={"==> Downloading\n✅ Done"}
                isRunning={false}
                status="completed"
                onClose={vi.fn()}
            />,
        );
        expect(screen.getByText(/✅ Done/)).toBeInTheDocument();
        expect(screen.getAllByText("Completed").length).toBeGreaterThan(0);
    });

    it("offers to cancel a running operation once", async () => {
        const onCancel = vi.fn();
        const { rerender } = render(
            <LogDialog
                open
                title="Install wget"
                log="==> Downloading"
                isRunning
                onCancel={onCancel}
                onClose={vi.fn()}
            />,
        );

        const cancel = screen.getByRole("button", { name: "Cancel operation" });
        await userEvent.click(cancel);
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("button", { name: "Cancelling…" })).toBeDisabled();

        rerender(
            <LogDialog
                open
                title="Install wget"
                log="❌ cancelled"
                isRunning={false}
                onCancel={onCancel}
                onClose={vi.fn()}
            />,
        );
        expect(screen.queryByRole("button", { name: /Cancel/ })).not.toBeInTheDocument();
    });

    it("shows no cancel button without onCancel or when nothing is running", () => {
        const { rerender } = render(
            <LogDialog open title="Install wget" log="==> Downloading" isRunning onClose={vi.fn()} />,
        );
        expect(screen.queryByRole("button", { name: "Cancel operation" })).not.toBeInTheDocument();

        rerender(<LogDialog open title="Install wget" log="done" onCancel={vi.fn()} onClose={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Cancel operation" })).not.toBeInTheDocument();
    });

    it("shows an error line from a failed operation", () => {
        render(
            <LogDialog
                open
                title="Install wget"
                status="failed"
                log="❌ Operation failed: Error: boom"
                onClose={vi.fn()}
            />,
        );
        expect(screen.getByText(/Operation failed: Error: boom/)).toBeInTheDocument();
        expect(screen.getByRole("status")).toHaveTextContent("Failed");
        expect(screen.queryByText("Completed")).toBeNull();
    });

    it("uses the explicit status even if an earlier log line says success", () => {
        render(<LogDialog open title="Batch" log="✅ Previous step" status="cancelled" onClose={vi.fn()} />);
        expect(screen.getByRole("status")).toHaveTextContent("Cancelled");
        expect(screen.queryByText("Completed")).toBeNull();
    });

    it("places the destructive follow-up beside OK and hides it during the retry", async () => {
        const onForce = vi.fn();
        const onClose = vi.fn();
        const props = {
            open: true,
            title: "Untap",
            log: "Blocked by installed packages",
            onClose,
            destructiveAction: { label: "Untap anyway", onClick: onForce },
        };
        const { rerender } = render(<LogDialog {...props} status="failed" />);
        const force = screen.getByRole("button", { name: "Untap anyway" });
        const ok = screen.getByRole("button", { name: "OK" });
        expect(force).toHaveClass("log-dialog-btn--destructive");
        expect(force.parentElement).toBe(ok.parentElement);
        await userEvent.click(force);
        expect(onForce).toHaveBeenCalledOnce();
        expect(onClose).not.toHaveBeenCalled();
        rerender(<LogDialog {...props} isRunning />);
        expect(screen.queryByRole("button", { name: "Untap anyway" })).not.toBeInTheDocument();
    });

    it("makes known package names clickable", async () => {
        const onPackageClick = vi.fn();
        render(
            <LogDialog
                open
                title="Untap"
                log="Blocked by: wget"
                clickablePackages={["wget"]}
                onPackageClick={onPackageClick}
                onClose={vi.fn()}
            />,
        );
        await userEvent.click(screen.getByRole("button", { name: "wget" }));
        expect(onPackageClick).toHaveBeenCalledWith("wget");
    });

    it("renders nothing while closed", () => {
        render(<LogDialog open={false} title="x" log="hidden" onClose={vi.fn()} />);
        expect(screen.queryByText("hidden")).not.toBeInTheDocument();
    });
});
