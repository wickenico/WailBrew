import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "../index";
import { mapToSupportedLanguage, toIntlLocale } from "../languageUtils";

describe("mapToSupportedLanguage", () => {
    it("maps Italian locale codes to the Italian translation", () => {
        expect(mapToSupportedLanguage("it")).toBe("it");
        expect(mapToSupportedLanguage("it-IT")).toBe("it");
        expect(mapToSupportedLanguage("it_IT")).toBe("it");
    });

    it("maps other Italian regional variants to Italian", () => {
        expect(mapToSupportedLanguage("it-CH")).toBe("it");
    });

    it("loads the Italian translation resources", async () => {
        const previousLanguage = i18n.resolvedLanguage ?? i18n.language;

        try {
            await i18n.changeLanguage("it");

            expect(i18n.resolvedLanguage).toBe("it");
            expect(i18n.t("sidebar.packages")).toBe("Pacchetti");
            expect(i18n.t("language.italian")).toBe("Italiano");
        } finally {
            await i18n.changeLanguage(previousLanguage);
        }
    });
});

describe("toIntlLocale", () => {
    it("turns app language codes into BCP 47 locales", () => {
        expect(toIntlLocale("zhCN")).toBe("zh-CN");
        expect(toIntlLocale("zhTW")).toBe("zh-TW");
        expect(toIntlLocale("pt_BR")).toBe("pt-BR");
        expect(toIntlLocale("de")).toBe("de");
        expect(toIntlLocale("he")).toBe("he");
    });
});

describe("document language", () => {
    afterEach(async () => {
        vi.unstubAllGlobals();
        await i18n.changeLanguage("en");
    });

    it("follows the selected language", async () => {
        const documentElement = { lang: "en" };
        vi.stubGlobal("document", { documentElement });

        await i18n.changeLanguage("zhCN");
        expect(documentElement.lang).toBe("zh-CN");

        await i18n.changeLanguage("de");
        expect(documentElement.lang).toBe("de");
    });
});

describe("lazy translations", () => {
    afterEach(async () => {
        await i18n.changeLanguage("en");
    });

    it("loads a language the first time it is selected", async () => {
        await i18n.changeLanguage("de");
        expect(i18n.t("common.dismiss")).toBe("Verwerfen");
    });

    it("maps browser locale codes to the bundled translation", async () => {
        await i18n.changeLanguage("zh-CN");
        expect(i18n.t("common.dismiss")).toBe("忽略");
    });
});

it.each(["zh-Hant", "zh-Hant-TW", "zh_Hant_HK", "zh-hk", "zh-MO"])("resolves %s as Traditional Chinese", (code) => {
    expect(mapToSupportedLanguage(code)).toBe("zhTW");
    expect(mapToSupportedLanguage("zh-Hans-TW")).toBe("zhCN");
});

it("uses informal address throughout the German locale", async () => {
    const { default: german } = await import("../locales/de.json");
    expect(JSON.stringify(german).match(/\b(?:Sie|Ihnen|Ihr(?:e[nrms]?)?)\b/g)).toBeNull();
});
