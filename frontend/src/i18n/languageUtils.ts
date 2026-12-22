const supportedLanguages = ["en", "de", "fr", "tr", "zhCN", "zhTW", "pt_BR", "ru", "ko", "he", "es", "it"] as const;

type SupportedLanguage = (typeof supportedLanguages)[number];

const explicitMappings: Record<string, SupportedLanguage> = {
    en: "en",
    "en-US": "en",
    "en-GB": "en",
    de: "de",
    "de-DE": "de",
    fr: "fr",
    "fr-FR": "fr",
    tr: "tr",
    "tr-TR": "tr",
    zh: "zhCN",
    "zh-CN": "zhCN",
    zh_CN: "zhCN",
    zhCN: "zhCN",
    "zh-TW": "zhTW",
    zh_TW: "zhTW",
    zhTW: "zhTW",
    pt: "pt_BR",
    "pt-BR": "pt_BR",
    pt_BR: "pt_BR",
    ru: "ru",
    "ru-RU": "ru",
    ko: "ko",
    "ko-KR": "ko",
    he: "he",
    "he-IL": "he",
    iw: "he",
    "iw-IL": "he",
    iw_IL: "he",
    es: "es",
    "es-ES": "es",
    "es-CO": "es",
    "es-AR": "es",
    "es-MX": "es",
    "es-CL": "es",
    "es-PE": "es",
    "es-VE": "es",
    "es-EC": "es",
    "es-GT": "es",
    "es-CU": "es",
    "es-BO": "es",
    "es-HN": "es",
    "es-SV": "es",
    "es-NI": "es",
    "es-CR": "es",
    "es-PA": "es",
    "es-PY": "es",
    "es-UY": "es",
    "es-DO": "es",
    "es-PR": "es",
    es_ES: "es",
    es_CO: "es",
    es_AR: "es",
    es_MX: "es",
    es_CL: "es",
    es_PE: "es",
    es_VE: "es",
    es_EC: "es",
    es_GT: "es",
    es_CU: "es",
    es_BO: "es",
    es_HN: "es",
    es_SV: "es",
    es_NI: "es",
    es_CR: "es",
    es_PA: "es",
    es_PY: "es",
    es_UY: "es",
    es_DO: "es",
    es_PR: "es",
    es_US: "es",
    "es-US": "es",
    it: "it",
    "it-IT": "it",
    it_IT: "it",
};

export function mapToSupportedLanguage(lng?: string | null): SupportedLanguage {
    if (!lng) {
        return "en";
    }

    // A script tag takes precedence over the region, e.g. zh-Hans-TW.
    if (/^zh[-_]hans(?:[-_]|$)/i.test(lng)) return "zhCN";
    if (/^zh[-_](hant|tw|hk|mo)(?:[-_]|$)/i.test(lng)) return "zhTW";
    const direct = explicitMappings[lng];
    if (direct) {
        return direct;
    }

    const normalized = lng.replace("-", "_");
    const normalizedMapping = explicitMappings[normalized];
    if (normalizedMapping) {
        return normalizedMapping;
    }

    const condensed = normalized.replace("_", "");
    const condensedMapping = explicitMappings[condensed];
    if (condensedMapping) {
        return condensedMapping;
    }

    const lowerNormalized = normalized.toLowerCase();

    const exactMatch = supportedLanguages.find((lang) => lang.toLowerCase() === lowerNormalized);
    if (exactMatch) {
        return exactMatch;
    }

    const base = lowerNormalized.split("_")[0];
    const baseMatch = supportedLanguages.find((lang) => lang.toLowerCase().startsWith(base));

    return baseMatch ?? "en";
}

/** BCP 47 locale for Intl formatters, for an app language code ("zhCN" -> "zh-CN"). */
export const toIntlLocale = (appLanguage: string): string => appLanguage.replace(/^(zh|pt)_?([A-Z]{2})$/, "$1-$2");
