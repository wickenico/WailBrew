import { SearchX } from "lucide-react";
import { useTranslation } from "react-i18next";

/** Another list that has matches for the search. */
export interface OtherMatches {
    view: "installed" | "casks" | "all" | "allCasks";
    count: number;
}

const LABEL_KEYS = {
    installed: "sidebar.installed",
    casks: "sidebar.casks",
    all: "sidebar.allFormulae",
    allCasks: "sidebar.allCasks",
} as const;

interface SearchEmptyStateProps {
    query: string;
    others: OtherMatches[];
    onOpen: (view: OtherMatches["view"]) => void;
}

/** Nothing found in this list: says where the search would find something. */
export default function SearchEmptyState({ query, others, onOpen }: SearchEmptyStateProps) {
    const { t } = useTranslation();
    return (
        <div className="search-empty">
            <SearchX size={32} strokeWidth={1.5} />
            <p>{t("search.noResults", { query })}</p>
            {others.length > 0 && (
                <>
                    <p className="search-empty-hint">{t("search.foundElsewhere")}</p>
                    <div className="search-empty-lists">
                        {others.map(({ view, count }) => (
                            <button
                                key={view}
                                type="button"
                                className="installed-filter-pill"
                                onClick={() => onOpen(view)}
                            >
                                {t(LABEL_KEYS[view])} ({count})
                            </button>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
