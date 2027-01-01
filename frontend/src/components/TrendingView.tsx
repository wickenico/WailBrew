import { Browser } from "@wailsio/runtime";
import { CircleCheck, ExternalLink, LoaderCircle, PackagePlus, TrendingUp } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GetTrendingPackages } from "../../bindings/WailBrew/app";
import { mapToSupportedLanguage, toIntlLocale } from "../i18n/languageUtils";
import type { PackageEntry, TrendingKind, TrendingMetric, TrendingPeriod, TrendingResult } from "../types";
import {
    filterTrendingPackages,
    TRENDING_METRICS,
    TRENDING_PERIODS,
    trendingResultMatches,
    trendingToPackageEntry,
} from "../utils/trending";
import HeaderRow from "./HeaderRow";
import "./TrendingView.css";

interface TrendingViewProps {
    installedFormulae: Set<string>;
    installedCasks: Set<string>;
    installDisabled: boolean;
    onInstall: (pkg: PackageEntry) => void;
}

const TRENDING_KINDS: TrendingKind[] = ["formulae", "casks"];

const TrendingView: React.FC<TrendingViewProps> = ({
    installedFormulae,
    installedCasks,
    installDisabled,
    onInstall,
}) => {
    const { t, i18n } = useTranslation();
    const [kind, setKind] = useState<TrendingKind>("formulae");
    const [metric, setMetric] = useState<TrendingMetric>("install-on-request");
    const [period, setPeriod] = useState<TrendingPeriod>("30d");
    const [result, setResult] = useState<TrendingResult | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState("");
    const requestRef = useRef(0);

    const load = useCallback(async (nextKind: TrendingKind, nextMetric: TrendingMetric, nextPeriod: TrendingPeriod) => {
        const requestId = ++requestRef.current;
        setLoading(true);
        setError(null);
        try {
            const data = (await GetTrendingPackages(nextKind, nextMetric, nextPeriod)) as TrendingResult | null;
            if (requestId !== requestRef.current) return;
            setResult(data);
        } catch (err) {
            if (requestId !== requestRef.current) return;
            setResult(null);
            setError(String(err));
        } finally {
            if (requestId === requestRef.current) setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load(kind, metric, period);
    }, [kind, metric, period, load]);

    const numberLocale = toIntlLocale(mapToSupportedLanguage(i18n.resolvedLanguage ?? i18n.language));
    const countFormat = useMemo(() => new Intl.NumberFormat(numberLocale), [numberLocale]);
    const percentFormat = useMemo(
        () => new Intl.NumberFormat(numberLocale, { style: "percent", maximumFractionDigits: 2 }),
        [numberLocale],
    );
    const dateFormat = useMemo(() => new Intl.DateTimeFormat(numberLocale, { dateStyle: "medium" }), [numberLocale]);
    const formatDate = (value: string): string => {
        const date = new Date(`${value}T00:00:00`);
        return Number.isNaN(date.getTime()) ? value : dateFormat.format(date);
    };

    // A result for another selection may still be on screen while loading.
    const current = result && trendingResultMatches(result, kind, metric, period) ? result : null;
    const packages = current?.packages ?? [];
    const visible = useMemo(() => filterTrendingPackages(packages, query), [packages, query]);
    const installedNames = kind === "casks" ? installedCasks : installedFormulae;

    return (
        <div className="trending-view">
            <HeaderRow
                title={t("headers.trending")}
                searchQuery={query}
                onSearchChange={setQuery}
                onClearSearch={() => setQuery("")}
                placeholder={t("trending.searchPlaceholder")}
                resultCount={visible.length}
            />

            <div className="trending-controls">
                <div className="trending-tabs" role="tablist" aria-label={t("trending.kindLabel")}>
                    {TRENDING_KINDS.map((value) => (
                        <button
                            key={value}
                            type="button"
                            role="tab"
                            aria-selected={kind === value}
                            className={`trending-tab${kind === value ? " active" : ""}`}
                            onClick={() => setKind(value)}
                        >
                            {t(`trending.kind.${value}`)}
                        </button>
                    ))}
                </div>
                <div className="trending-selects">
                    {kind === "formulae" && (
                        <label className="trending-select">
                            <span>{t("trending.metricLabel")}</span>
                            <select
                                value={metric}
                                onChange={(event) => setMetric(event.target.value as TrendingMetric)}
                            >
                                {TRENDING_METRICS.map((value) => (
                                    <option key={value} value={value}>
                                        {t(`trending.metric.${value}`)}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <label className="trending-select">
                        <span>{t("trending.periodLabel")}</span>
                        <select value={period} onChange={(event) => setPeriod(event.target.value as TrendingPeriod)}>
                            {TRENDING_PERIODS.map((value) => (
                                <option key={value} value={value}>
                                    {t(`trending.period.${value}`)}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            </div>

            <div className="trending-body">
                {loading && !current && (
                    <div className="security-status" role="status">
                        <LoaderCircle className="security-spinner" size={18} />
                        <p>{t("trending.loading")}</p>
                    </div>
                )}

                {error && !loading && (
                    <div className="security-error" role="alert">
                        <h4>{t("trending.error")}</h4>
                        <p>{t("trending.errorDetail")}</p>
                        <p className="trending-error-detail">{error}</p>
                    </div>
                )}

                {current?.stale && (
                    <div className="security-incomplete" role="status">
                        <p>{t("trending.stale")}</p>
                    </div>
                )}

                {current &&
                    (visible.length === 0 ? (
                        <div className="security-empty">
                            <TrendingUp size={36} strokeWidth={1.5} />
                            <p>{packages.length === 0 ? t("trending.none") : t("trending.filteredEmpty")}</p>
                        </div>
                    ) : (
                        <ol className="trending-list">
                            {visible.map((pkg) => {
                                const installed = installedNames.has(pkg.name);
                                return (
                                    <li className="trending-item" key={pkg.name} value={pkg.rank}>
                                        <span className="trending-rank" aria-hidden="true">
                                            {pkg.rank}
                                        </span>
                                        <div className="trending-item-main">
                                            <div className="trending-item-title">
                                                <span className="trending-name">{pkg.name}</span>
                                                {pkg.homepage && (
                                                    <button
                                                        type="button"
                                                        className="trending-homepage"
                                                        onClick={() => Browser.OpenURL(pkg.homepage)}
                                                        aria-label={t("trending.openHomepage", { name: pkg.name })}
                                                        title={t("trending.openHomepage", { name: pkg.name })}
                                                    >
                                                        <ExternalLink size={12} />
                                                    </button>
                                                )}
                                            </div>
                                            {pkg.desc && <p className="trending-desc">{pkg.desc}</p>}
                                        </div>
                                        <div className="trending-stats">
                                            <span className="trending-count">
                                                {t("trending.installs", { formatted: countFormat.format(pkg.count) })}
                                            </span>
                                            <span className="trending-percent">
                                                {percentFormat.format(pkg.percent / 100)}
                                            </span>
                                        </div>
                                        <div className="trending-actions">
                                            {installed ? (
                                                <span className="trending-installed">
                                                    <CircleCheck size={14} />
                                                    {t("trending.installed")}
                                                </span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className="trending-install"
                                                    disabled={installDisabled}
                                                    onClick={() => onInstall(trendingToPackageEntry(pkg))}
                                                    aria-label={t("trending.installPackage", { name: pkg.name })}
                                                >
                                                    <PackagePlus size={14} />
                                                    {t("trending.install")}
                                                </button>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ol>
                    ))}
            </div>

            <div className="package-footer">
                {current
                    ? t("trending.footer", {
                          start: formatDate(current.startDate),
                          end: formatDate(current.endDate),
                      })
                    : t("trending.footerIdle")}
            </div>
        </div>
    );
};

export default TrendingView;
