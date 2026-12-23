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
        expect(documentElement).toHaveProperty("dir", "ltr");

        await i18n.changeLanguage("he");
        expect(documentElement.lang).toBe("he");
        expect(documentElement).toHaveProperty("dir", "rtl");

        await i18n.changeLanguage("en");
        expect(documentElement).toHaveProperty("dir", "ltr");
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

type Locale = { [key: string]: string | Locale };

function flattenLocale(locale: Locale, prefix = ""): Record<string, string> {
    return Object.fromEntries(
        Object.entries(locale).flatMap(([key, value]) => {
            const path = prefix ? `${prefix}.${key}` : key;
            return typeof value === "string" ? [[path, value]] : Object.entries(flattenLocale(value, path));
        }),
    );
}

const locales = import.meta.glob<Locale>("../locales/*.json", { eager: true, import: "default" });
const english = flattenLocale(locales["../locales/en.json"]);
const placeholders = (value: string) => [...value.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]).sort();

it("bundles all twelve languages", () => {
    expect(Object.keys(locales)).toHaveLength(12);
});

it.each(Object.entries(locales))(
    "%s has all English translation keys and matching interpolation variables",
    (_path, locale) => {
        const translated = flattenLocale(locale);
        for (const [key, value] of Object.entries(english)) {
            expect(translated[key], key).toBeTruthy();
            expect(placeholders(translated[key]), key).toEqual(placeholders(value));
        }
    },
);
