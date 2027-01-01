import { useTranslation } from "react-i18next";
import type { PackageEntry } from "../types";
import { highlightParts } from "../utils/search";

interface HighlightProps {
    text: string;
    query?: string;
    /** Mark only matches at the start of a word, like the search in descriptions. */
    wordStart?: boolean;
}

/** Text with the parts marked that match the search. */
export function Highlight({ text, query, wordStart = false }: HighlightProps) {
    if (!query) return text;
    let offset = 0;
    return highlightParts(text, query, wordStart).map((part) => {
        const key = offset;
        offset += part.text.length;
        return part.hit ? (
            <mark key={key} className="search-hit">
                {part.text}
            </mark>
        ) : (
            part.text
        );
    });
}

/** Why the search found a package although its name does not match, e.g. "Command: rg". */
export function MatchReason({ match, query }: { match: PackageEntry["match"]; query?: string }) {
    const { t } = useTranslation();
    if (!match || match.kind === "description") return null;
    const marked = <Highlight text={match.text} query={query} />;
    if (match.kind === "appName") return <span className="match-reason">{marked}</span>;
    return (
        <span className="match-reason">
            {t(match.kind === "alias" ? "search.matchedAlias" : "search.matchedCommand")} {marked}
        </span>
    );
}
