import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { PausedPackagesLinks } from "../PackageListLayout";

const formulae = (count: number) => i18n.t("filters.pausedFormulae", { count });
const casks = (count: number) => i18n.t("filters.pausedCasks", { count });

it("links each type of paused package to the view that lists it", async () => {
    const onShow = vi.fn();
    render(<PausedPackagesLinks formulae={2} casks={1} onShow={onShow} />);
    await userEvent.click(screen.getByRole("button", { name: formulae(2) }));
    await userEvent.click(screen.getByRole("button", { name: casks(1) }));
    expect(onShow.mock.calls).toEqual([["installed"], ["casks"]]);
});

it("shows only the types that have paused packages", () => {
    const { container, rerender } = render(<PausedPackagesLinks formulae={0} casks={3} onShow={vi.fn()} />);
    expect(screen.getAllByRole("button")).toEqual([screen.getByRole("button", { name: casks(3) })]);
    rerender(<PausedPackagesLinks formulae={0} casks={0} onShow={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
});
