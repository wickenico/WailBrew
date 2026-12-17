import { render, screen, within } from "@testing-library/react";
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
