import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import UpdateWarningBanner from "../UpdateWarningBanner";

it("shows every broken tap but only offers Untap for local repositories", async () => {
    const repo = { name: "owner/tools", status: "Active" };
    const warning = { message: "", brokenTaps: ["owner/other", repo.name] };
    const onUntap = vi.fn();
    render(<UpdateWarningBanner warning={warning} repositories={[repo]} onUntap={onUntap} />);

    expect(screen.getByText(/owner\/other/)).toBeInTheDocument();
    const button = screen.getByRole("button");
    expect(button).toHaveAccessibleName('Untap "owner/tools"');
    await userEvent.click(button);
    expect(onUntap).toHaveBeenCalledWith(repo);
});
