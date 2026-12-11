import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import UntrustedTapsBanner from "../UntrustedTapsBanner";

const taps = Array.from({ length: 7 }, (_, i) => `owner${i}/tap${i}`);

describe("UntrustedTapsBanner", () => {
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
        expect(screen.getByRole("button", { expanded: true })).toBeInTheDocument();
    });

    it("trusts the chosen tap", async () => {
        const onTrust = vi.fn();
        render(<UntrustedTapsBanner taps={taps.slice(0, 2)} onTrust={onTrust} />);
        expect(screen.queryByRole("button", { expanded: false })).not.toBeInTheDocument();
        await userEvent.click(screen.getByTitle('Trust "owner1/tap1"'));
        expect(onTrust).toHaveBeenCalledWith("owner1/tap1");
    });
});
