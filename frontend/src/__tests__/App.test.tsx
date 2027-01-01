import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as app from "../../bindings/WailBrew/app";
import { CatalogInfo, StartupData } from "../../bindings/WailBrew/backend/brew/models";
import App from "../App";
import { ThemeProvider } from "../context/ThemeContext";
import { resolveAllBindings } from "../test/bindings";
import { emit } from "../test/eventBus";
import { installed, outdated } from "../test/rows";

vi.mock("../../bindings/WailBrew/app");
vi.mock("../utils/events", async () => await import("../test/eventBus"));
vi.mock("@tanstack/react-virtual", async () => await import("../test/virtualizer"));

const startupData = new StartupData({
    packages: [...installed("jq", "1"), ...installed("node", "1")],
    casks: installed("firefox", "1"),
    updatable: outdated("jq", "1", "2"),
    leaves: ["jq"],
    taps: [{ name: "some/tap", trusted: false }],
});

beforeEach(() => {
    resolveAllBindings();
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    vi.mocked(app.GetStartupLocalData).mockResolvedValue(startupData);
    vi.mocked(app.GetStartupData).mockResolvedValue(startupData);
    vi.mocked(app.GetStartupDataWithUpdate).mockResolvedValue(startupData);
    vi.mocked(app.GetBrewUpdatablePackagesWithUpdate).mockResolvedValue(startupData.updatable);
    vi.mocked(app.GetAllBrewPackages).mockResolvedValue(["jq", "zsh"]);
    vi.mocked(app.GetBrewPackageInfoAsJson).mockResolvedValue({ desc: "d", dependencies: ["zsh"] });
    vi.mocked(app.GetBrewPackageSizes).mockResolvedValue({});
    vi.mocked(app.GetBrewCaskSizes).mockResolvedValue({});
    vi.mocked(app.GetSessionLogEntries).mockResolvedValue([]);
    vi.mocked(app.GetLandingTab).mockResolvedValue("installed");
});

async function renderApp() {
    render(
        <ThemeProvider>
            <App />
        </ThemeProvider>,
    );
    await waitFor(() => expect(screen.getAllByText("node").length).toBeGreaterThan(0));
}

describe("App", () => {
    it("asks for confirmation before it uninstalls", async () => {
        await renderApp();
        await act(async () => fireEvent.click(screen.getByLabelText('Uninstall "node"')));
        await waitFor(() => expect(document.querySelector(".confirm-box")?.textContent).toContain("node"));
        expect(app.RemoveBrewPackage).not.toHaveBeenCalled();
    });

    it("opens a dependency in the list of all formulae once that list has loaded", async () => {
        await renderApp();
        await act(async () => fireEvent.click(screen.getAllByText("node")[0]));
        await act(async () => fireEvent.click(await screen.findByRole("button", { name: "zsh" })));
        await waitFor(() => expect(app.GetBrewPackageInfoAsJson).toHaveBeenCalledWith("zsh"));
    });

    it("offers other lists when a search finds nothing, and keeps the search there", async () => {
        vi.mocked(app.GetCatalogInfo).mockResolvedValue(
            new CatalogInfo({ formulae: { zsh: { desc: "UNIX shell" }, jq: { desc: "JSON processor" } } }),
        );
        await renderApp();
        await act(async () => fireEvent.change(screen.getByRole("textbox"), { target: { value: "unix shell" } }));
        const link = await screen.findByRole("button", { name: "All Formulae (1)" });
        await act(async () => fireEvent.click(link));
        expect(screen.getByRole("textbox")).toHaveValue("unix shell");
        await waitFor(() => expect(document.querySelector(".package-name-note")?.textContent).toBe("UNIX shell"));
    });

    it("remembers a search once a result is opened", async () => {
        localStorage.removeItem("wailbrew_search_history");
        await renderApp();
        await act(async () => fireEvent.change(screen.getByRole("textbox"), { target: { value: "nod" } }));
        await waitFor(() => expect(screen.queryByText("jq")).toBeNull());
        expect(localStorage.getItem("wailbrew_search_history")).toBeNull();
        await act(async () => fireEvent.click(document.querySelectorAll(".package-table tbody tr")[0]));
        expect(localStorage.getItem("wailbrew_search_history")).toBe('["nod"]');
    });

    it("trusts a tap and then retries what was blocked", async () => {
        vi.mocked(app.TrustBrewTap).mockResolvedValue("trusted");
        await renderApp();
        await act(() => emit("setView", "repositories"));
        await act(async () => fireEvent.click(await screen.findByLabelText(/trust.*some\/tap/i)));
        const confirm = [...document.querySelectorAll(".confirm-box button")].find((b) => /trust/i.test(b.textContent));
        await act(async () => fireEvent.click(confirm as Element));
        await waitFor(() => expect(app.TrustBrewTap).toHaveBeenCalledWith("some/tap"));
        // The lists are read again, as more packages are visible now
        await waitFor(() => expect(app.GetStartupData).toHaveBeenCalled());
    });

    it("shows a failed services list only in the services view", async () => {
        vi.mocked(app.GetBrewServices).mockRejectedValue(new Error("services are broken"));
        await renderApp();
        await act(() => emit("setView", "services"));
        await screen.findByText("services are broken");
        await act(() => emit("setView", "installed"));
        expect(screen.queryByText("services are broken")).toBeNull();
    });
});
