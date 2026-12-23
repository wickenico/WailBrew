import i18n, { type BackendModule, type ResourceKey } from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import { mapToSupportedLanguage, toIntlLocale } from "./languageUtils";
import en from "./locales/en.json";

// English is bundled as the fallback; every other language is its own chunk
// and is loaded the first time it is selected.
const localeLoaders = import.meta.glob<ResourceKey>(["./locales/*.json", "!./locales/en.json"], {
    import: "default",
});

const localeBackend: BackendModule = {
    type: "backend",
    init: () => {},
    read: (lng, _ns, callback) => {
        const language = mapToSupportedLanguage(lng);
        if (language === "en") {
            callback(null, en);
            return;
        }
        const load = localeLoaders[`./locales/${language}.json`];
        if (!load) {
            callback(null, {});
            return;
        }
        load().then(
            (resources) => callback(null, resources),
            (error: unknown) => callback(error instanceof Error ? error : new Error(String(error)), null),
        );
    },
};

/** Resolves once the detected language is loaded; render after it to avoid a flash of English. */
export const i18nReady = i18n
    .use(LanguageDetector)
    .use(localeBackend)
    .use(initReactI18next)
    .init({
        resources: { en: { translation: en } },
        partialBundledLanguages: true,
        fallbackLng: "en",
        debug: false,
        interpolation: {
            escapeValue: false,
        },
        detection: {
            convertDetectedLanguage: mapToSupportedLanguage,
            order: ["localStorage", "navigator", "htmlTag"],
            caches: ["localStorage"],
        },
        react: {
            useSuspense: false,
        },
    });

// Keep language and direction in sync for assistive technology and layout.
const syncDocumentLanguage = (lng?: string) => {
    if (typeof document === "undefined") return;
    const language = mapToSupportedLanguage(lng);
    document.documentElement.lang = toIntlLocale(language);
    document.documentElement.dir = language === "he" ? "rtl" : "ltr";
};
syncDocumentLanguage(i18n.resolvedLanguage ?? i18n.language);
i18n.on("languageChanged", syncDocumentLanguage);

export default i18n;
