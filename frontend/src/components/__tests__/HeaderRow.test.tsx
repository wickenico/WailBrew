import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, expect, it } from "vitest";
import { loadSearchHistory, rememberSearch } from "../../utils/searchHistory";
import HeaderRow from "../HeaderRow";

function Harness() {
    const [query, setQuery] = useState("");
    return (
        <HeaderRow
            title="Installed"
            searchQuery={query}
            onSearchChange={setQuery}
            onClearSearch={() => setQuery("")}
            resultCount={3}
        />
    );
}

beforeEach(() => localStorage.clear());

it("offers recent searches only while the field is empty", async () => {
    rememberSearch("wget");
    render(<Harness />);
    await userEvent.click(screen.getByRole("textbox"));
    expect(screen.getByRole("button", { name: "wget" })).toBeVisible();
    await userEvent.keyboard("w");
    expect(screen.queryByRole("button", { name: "wget" })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("3");
});

it("remembers a search on Enter, not while typing", async () => {
    render(<Harness />);
    await userEvent.type(screen.getByRole("textbox"), "ripgrep");
    expect(loadSearchHistory()).toEqual([]);
    await userEvent.keyboard("{Enter}");
    expect(loadSearchHistory()).toEqual(["ripgrep"]);
});

it("clears the search on Escape, then leaves the field", async () => {
    render(<Harness />);
    const input = screen.getByRole("textbox");
    await userEvent.type(input, "git{Escape}");
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(input).not.toHaveFocus();
});

it.each(["f", "s"])("focuses the field with Cmd+%s", (key) => {
    render(<Harness />);
    fireEvent.keyDown(window, { key, metaKey: true });
    expect(screen.getByRole("textbox")).toHaveFocus();
});
