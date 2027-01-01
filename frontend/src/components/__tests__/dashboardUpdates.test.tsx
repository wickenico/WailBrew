import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GetBrewPath, GetHomebrewVersion } from "../../../bindings/WailBrew/app";
import i18n from "../../i18n";
import { outdated } from "../../test/rows";
import { updatablePackageEntries } from "../../utils/packages";
import DashboardView from "../DashboardView";

vi.mock("../../../bindings/WailBrew/app");
vi.mock("recharts", () => ({
    ResponsiveContainer: () => null,
    PieChart: () => null,
    Pie: () => null,
    Cell: () => null,
    Tooltip: () => null,
}));

it("distinguishes confirmed zero updates from unknown counts and keeps partial results visible", async () => {
    vi.mocked(GetBrewPath).mockResolvedValue("/opt/homebrew/bin/brew");
    vi.mocked(GetHomebrewVersion).mockResolvedValue("Homebrew 7");
    const rows = updatablePackageEntries(outdated("jq", "1", "2"));
    const props = {
        formulae: rows,
        casks: [],
        updatablePackages: [],
        securityCount: -1,
        loading: false,
        onNavigate: vi.fn(),
    };
    const { rerender } = render(<DashboardView {...props} updateCheckStatus="pending" />);
    await screen.findByText("Homebrew 7");
    const count = () =>
        screen.getByText(i18n.t("dashboard.updatesAvailable"), { selector: "span" }).previousElementSibling;
    expect(count()).toHaveTextContent("—");
    expect(screen.getByRole("status")).toHaveTextContent(i18n.t("backgroundCheck.checkingNow"));
    rerender(<DashboardView {...props} updateCheckStatus="failed" />);
    expect(count()).toHaveTextContent("—");
    expect(screen.getByRole("status")).toHaveTextContent(i18n.t("updateDialog.error"));
    rerender(<DashboardView {...props} updateCheckStatus="incomplete" updatablePackages={rows} />);
    expect(count()).toHaveTextContent("1");
    expect(screen.getByRole("status")).toHaveTextContent(i18n.t("updateWarning.title"));
    expect(screen.getByText("jq")).toBeInTheDocument();
    rerender(<DashboardView {...props} updateCheckStatus="complete" />);
    expect(count()).toHaveTextContent("0");
    expect(screen.queryByRole("status")).toBeNull();
});

it("keeps navigation and Homebrew details available on empty or failed installed lists", async () => {
    vi.mocked(GetBrewPath).mockResolvedValue("/opt/homebrew/bin/brew");
    vi.mocked(GetHomebrewVersion).mockRejectedValue(new Error("version unavailable"));
    const props = {
        formulae: [],
        casks: [],
        updatablePackages: [],
        securityCount: -1,
        loading: false,
        onNavigate: vi.fn(),
    };
    const { rerender } = render(<DashboardView {...props} updateCheckStatus="complete" />);
    await screen.findByText("/opt/homebrew/bin/brew");
    expect(screen.getByText(i18n.t("dashboard.empty"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: new RegExp(i18n.t("dashboard.cleanup")) })).toBeInTheDocument();
    rerender(<DashboardView {...props} updateCheckStatus="failed" loadError="Installed list unavailable" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Installed list unavailable");
    expect(screen.queryByText(i18n.t("dashboard.empty"))).toBeNull();
    expect(screen.getByText(i18n.t("dashboard.installed")).previousElementSibling).toHaveTextContent("—");
});
