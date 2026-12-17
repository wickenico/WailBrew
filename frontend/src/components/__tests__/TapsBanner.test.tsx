import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MissingTapsBanner, UntrustedTapsBanner } from "../TapsBanner";

const taps = Array.from({ length: 7 }, (_, i) => `owner${i}/tap${i}`);

it("only offers untap for a missing tap confirmed in the local repository list", async () => {
    const onUntap = vi.fn();
    const repo = { name: taps[1], status: "Active" };
    render(<MissingTapsBanner taps={taps.slice(0, 2)} repositories={[repo]} onUntap={onUntap} />);
    expect(screen.getByText(/results may be incomplete/i)).toBeInTheDocument();
    expect(screen.getByText(taps[0])).toBeInTheDocument();
    expect(screen.queryByTitle('Untap "owner0/tap0"')).not.toBeInTheDocument();
    expect(onUntap).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTitle('Untap "owner1/tap1"'));
    expect(onUntap).toHaveBeenCalledWith(repo);
});

describe("UntrustedTapsBanner", () => {
    beforeEach(() => localStorage.clear());

    it("renders nothing without untrusted taps", () => {
        const { container } = render(<UntrustedTapsBanner taps={[]} onTrust={vi.fn()} />);
        expect(container).toBeEmptyDOMElement();
    });

    it("collapses long lists and expands on demand", async () => {
        render(<UntrustedTapsBanner taps={taps} onTrust={vi.fn()} />);
        expect(screen.getAllByRole("listitem")).toHaveLength(5); // 4 taps + toggle
        expect(screen.queryByText("owner6/tap6")).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: /3/ }));
        expect(screen.getByText("owner6/tap6")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /show less/i })).toBeInTheDocument();
    });

    it("trusts the chosen tap", async () => {
        const onTrust = vi.fn();
        render(<UntrustedTapsBanner taps={taps.slice(0, 2)} onTrust={onTrust} />);
        expect(screen.queryByRole("button", { expanded: false })).not.toBeInTheDocument();
        await userEvent.click(screen.getByTitle('Trust "owner1/tap1"'));
        expect(onTrust).toHaveBeenCalledWith("owner1/tap1");
    });

    it("minimises to one line, remembers it, and expands again", async () => {
        const { unmount } = render(<UntrustedTapsBanner taps={taps.slice(0, 2)} onTrust={vi.fn()} />);
        await userEvent.click(screen.getByRole("button", { name: /hide details/i }));
        expect(screen.queryByText("owner1/tap1")).not.toBeInTheDocument();

        unmount();
        render(<UntrustedTapsBanner taps={taps.slice(0, 2)} onTrust={vi.fn()} />);
        expect(screen.queryByText("owner1/tap1")).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: /show details/i }));
        expect(screen.getByText("owner1/tap1")).toBeInTheDocument();
    });
});
