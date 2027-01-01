import { act, render, renderHook, screen } from "@testing-library/react";
import { Toaster } from "react-hot-toast";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GetBrewUpdatablePackagesWithUpdate } from "../../../bindings/WailBrew/app";
import i18n from "../../i18n";
import { resolveAllBindings } from "../../test/bindings";
import { outdated } from "../../test/rows";
import type { PackageEntry } from "../../types";
import { useBackgroundUpdates } from "../useBackgroundUpdates";

vi.mock("../../../bindings/WailBrew/app");

const shown = (...names: string[]): PackageEntry[] => names.map((name) => ({ name, installedVersion: "1" }));

const language = i18n.language;
beforeEach(resolveAllBindings);
afterEach(async () => {
    await i18n.changeLanguage(language);
});

async function check(shownOutdated: PackageEntry[] | null, found: string[]) {
    vi.mocked(GetBrewUpdatablePackagesWithUpdate).mockResolvedValue(found.flatMap((name) => outdated(name, "1", "2")));
    render(<Toaster />);
    vi.spyOn(Date, "now").mockReturnValueOnce(0);
    const { result } = renderHook(() =>
        useBackgroundUpdates({
            shownOutdated,
            setUpdatablePackages: vi.fn(),
            setUpdatableError: vi.fn(),
            onViewOutdated: vi.fn(),
            onCheckFinished: vi.fn(),
        }),
    );
    await act(async () => result.current.runIfOverdue());
}

it("announces a new package although the number of outdated packages did not change", async () => {
    await check(shown("node"), ["jq"]);
    expect(await screen.findByText("1 new outdated package found")).toBeInTheDocument();
});

it("uses the plural form of the language", async () => {
    await i18n.changeLanguage("ru");
    await check(shown("node"), ["node", "jq", "wget", "curl"]);
    expect(await screen.findByText("Найдено 3 новых устаревших пакета")).toBeInTheDocument();
});

it("stays quiet for packages that are already listed and before a first list exists", async () => {
    await check(shown("node", "jq"), ["node"]);
    await check(null, ["node", "jq"]);
    expect(screen.queryByText(/new outdated/)).toBeNull();
});
