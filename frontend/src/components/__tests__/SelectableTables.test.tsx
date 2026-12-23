import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import RepositoryTable from "../RepositoryTable";
import ServicesTable from "../ServicesTable";

const selectedRows = () => screen.getAllByRole("row").filter((row) => row.getAttribute("aria-selected") === "true");

describe("selectable tables", () => {
    it("marks only the selected repository row with aria-selected", () => {
        const repos = [
            { name: "homebrew/core", status: "installed" },
            { name: "user/tap", status: "installed" },
        ];
        render(
            <RepositoryTable repositories={repos} selectedRepository={repos[1]} loading={false} onSelect={vi.fn()} />,
        );
        const selected = selectedRows();
        expect(selected).toHaveLength(1);
        expect(within(selected[0]).getByText("user/tap")).toBeInTheDocument();
    });

    it("keeps repository status separate from accessible trust actions", async () => {
        const repos = [
            { name: "user/trusted", status: "installed", trusted: true },
            { name: "user/untrusted", status: "installed", trusted: false },
            { name: "user/unknown", status: "installed" },
        ];
        const onSelect = vi.fn();
        const onTrust = vi.fn();
        const onUntrust = vi.fn();
        render(
            <RepositoryTable
                repositories={repos}
                selectedRepository={null}
                loading={false}
                onSelect={onSelect}
                onTrust={onTrust}
                onUntrust={onUntrust}
            />,
        );
        const trustedRow = screen.getByRole("row", { name: /user\/trusted/ });
        const untrustedRow = screen.getByRole("row", { name: /user\/untrusted/ });
        const unknownRow = screen.getByRole("row", { name: /user\/unknown/ });
        const revokeButton = within(trustedRow).getByRole("button", { name: 'Revoke trust in "user/trusted"' });
        const trustButton = within(untrustedRow).getByRole("button", { name: 'Trust "user/untrusted"' });
        expect(within(trustedRow).getAllByRole("cell")[1]).toHaveTextContent("Trusted");
        expect(within(untrustedRow).getAllByRole("cell")[1]).toHaveTextContent("Untrusted");
        expect(within(untrustedRow).getAllByRole("cell")[2]).toContainElement(trustButton);
        expect(within(trustedRow).getAllByRole("cell")[2]).toContainElement(revokeButton);
        expect(within(unknownRow).queryByRole("button")).not.toBeInTheDocument();

        await userEvent.click(trustButton);
        expect(onTrust).toHaveBeenCalledWith(repos[1]);
        revokeButton.focus();
        await userEvent.keyboard("{Enter}");
        expect(onUntrust).toHaveBeenCalledWith(repos[0]);
        expect(onSelect).not.toHaveBeenCalled();
    });

    it("disables a pending repository trust action", async () => {
        const repo = { name: "user/tap", status: "installed", trusted: false };
        const onTrust = vi.fn();
        render(
            <RepositoryTable
                repositories={[repo]}
                selectedRepository={null}
                loading={false}
                onSelect={vi.fn()}
                onTrust={onTrust}
                pendingTrustTaps={new Set([repo.name])}
            />,
        );
        const button = screen.getByRole("button", { name: 'Trust "user/tap"' });
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute("aria-busy", "true");
        await userEvent.click(button);
        expect(onTrust).not.toHaveBeenCalled();
    });

    it("marks only the selected service row with aria-selected", () => {
        const services = [
            { name: "postgresql", status: "started" },
            { name: "redis", status: "stopped" },
        ];
        render(<ServicesTable services={services} selectedService={services[0]} loading={false} onSelect={vi.fn()} />);
        const selected = selectedRows();
        expect(selected).toHaveLength(1);
        expect(within(selected[0]).getByText("postgresql")).toBeInTheDocument();
    });
});

it("activates a service action with Enter and Space without selecting its row", async () => {
    const service = { name: "redis", status: "stopped" };
    const onStart = vi.fn();
    const onSelect = vi.fn();
    render(
        <ServicesTable
            services={[service]}
            selectedService={null}
            loading={false}
            onSelect={onSelect}
            onStart={onStart}
        />,
    );
    const start = screen.getByRole("button", { name: /start.*redis/i });
    start.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(onStart).toHaveBeenCalledTimes(2);
    expect(onStart).toHaveBeenCalledWith(service);
    expect(onSelect).not.toHaveBeenCalled();
});
