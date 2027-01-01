const STORAGE_KEY = "wailbrew_search_history";
const MAX_ENTRIES = 10;

export function loadSearchHistory(): string[] {
    try {
        const history = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
        return Array.isArray(history) ? history : [];
    } catch {
        return [];
    }
}

function save(history: string[]): string[] {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch {
        // Without storage there is simply no history.
    }
    return history;
}

/** Remembers a search that led somewhere, not every half-typed word. */
export function rememberSearch(query: string): void {
    const entry = query.trim();
    if (entry) save([entry, ...loadSearchHistory().filter((item) => item !== entry)].slice(0, MAX_ENTRIES));
}

export const forgetSearch = (entry: string): string[] => save(loadSearchHistory().filter((item) => item !== entry));
