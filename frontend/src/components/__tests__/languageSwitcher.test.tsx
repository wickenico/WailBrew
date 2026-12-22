import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import i18n from "../../i18n";
import LanguageSwitcher from "../LanguageSwitcher";

it("uses 繁 for Traditional Chinese and keeps the other language flags", async () => {
    const previous = i18n.language;
    await i18n.changeLanguage("zh-Hant-TW");
    const change = vi.spyOn(i18n, "changeLanguage");
    const { unmount } = render(<LanguageSwitcher />);
    try {
        const toggle = screen.getByRole("button", { name: i18n.t("language.switchLanguage") });
        expect(toggle).toHaveTextContent("繁");
        await userEvent.click(toggle);
        const active = screen.getByRole("button", { pressed: true });
        expect(active).toHaveTextContent("繁");
        expect(screen.getByText("🇨🇳")).toBeInTheDocument();
        expect(screen.getByText("🇩🇪")).toBeInTheDocument();
        expect(active).toHaveTextContent(i18n.t("language.traditional_chinese"));
        await userEvent.click(active);
        expect(change).not.toHaveBeenCalled();
        expect(toggle).toHaveAttribute("aria-expanded", "false");
        await userEvent.click(toggle);
        await userEvent.click(screen.getByText(i18n.t("language.english")));
        expect(change).toHaveBeenCalledWith("en");
        expect(toggle).toHaveTextContent("🇬🇧");
    } finally {
        unmount();
        change.mockRestore();
        await i18n.changeLanguage(previous);
    }
});
