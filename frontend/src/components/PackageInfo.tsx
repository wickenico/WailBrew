import { Browser } from "@wailsio/runtime";
import { BarChart3, Calendar, ChevronDown, ExternalLink, GitBranch, Package, TrendingUp } from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GetInstalledDependencies, GetInstalledDependents } from "../../bindings/WailBrew/app";
import type { PackageEntry, Vulnerability } from "../types";
import { errorMessage } from "../utils/errors";
import { packageTarget } from "../utils/packages";
import { osvUrl } from "../utils/vulnerabilities";

interface PackageInfoProps {
    packageEntry: PackageEntry | null;
    loadingDetailsFor: string | null;
    view: string;
    onSelectDependency?: (dependencyName: string) => void;
    vulnerabilities?: Vulnerability[];
}

interface AnalyticsData {
    install: {
        "30d": { [key: string]: number };
        "90d": { [key: string]: number };
        "365d": { [key: string]: number };
    };
}

// Session-level cache: survives re-renders, reset on page reload
interface CacheEntry {
    analytics: AnalyticsData | null;
    brewPageUrl: string | null;
}
const analyticsCache = new Map<string, CacheEntry>();

const PackageInfo: React.FC<PackageInfoProps> = ({
    packageEntry,
    loadingDetailsFor,
    view,
    onSelectDependency,
    vulnerabilities,
}) => {
    const { t } = useTranslation();
    const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
    const [loadingAnalytics, setLoadingAnalytics] = useState(false);
    const [brewPageUrl, setBrewPageUrl] = useState<string | null>(null);
    const [showInstalledDeps, setShowInstalledDeps] = useState(false);
    const [installedDeps, setInstalledDeps] = useState<string[]>([]);
    // Shown instead of "none" when brew could not list them (#597).
    const [installedDepsError, setInstalledDepsError] = useState("");
    const [installedDependentsError, setInstalledDependentsError] = useState("");
    const [loadingInstalledDeps, setLoadingInstalledDeps] = useState(false);
    const [showInstalledDependents, setShowInstalledDependents] = useState(false);
    const [installedDependents, setInstalledDependents] = useState<string[]>([]);
    const [loadingInstalledDependents, setLoadingInstalledDependents] = useState(false);

    const dependencies = packageEntry?.dependencies || [];
    const conflicts = packageEntry?.conflicts?.filter(Boolean) || [];

    const activateOnKey = (e: React.KeyboardEvent, action: () => void) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            action();
        }
    };

    const isValidUrl = (url: string) => url && (url.startsWith("http://") || url.startsWith("https://"));

    const shortenUrl = (url: string) => {
        try {
            const u = new URL(url);
            return u.hostname + (u.pathname !== "/" ? u.pathname : "");
        } catch {
            return url;
        }
    };

    // Analytics fetch — with cache + isCask-aware endpoint selection
    const fetchRef = useRef<string | null>(null);
    useEffect(() => {
        if (!packageEntry?.name) {
            setAnalytics(null);
            setBrewPageUrl(null);
            return;
        }

        const name = packageTarget(packageEntry);
        fetchRef.current = name;
        if (name.includes("/")) {
            setAnalytics(null);
            setBrewPageUrl(null);
            setLoadingAnalytics(false);
            return;
        }

        // Cache hit → instant, no network needed
        const cached = analyticsCache.get(name);
        if (cached) {
            setAnalytics(cached.analytics);
            setBrewPageUrl(cached.brewPageUrl);
            setLoadingAnalytics(false);
            return;
        }

        setLoadingAnalytics(true);

        const fetchAnalytics = async () => {
            try {
                let analytics: AnalyticsData | null = null;
                let brewPageUrl: string | null = null;

                if (packageEntry.isCask === true) {
                    // Known cask → single targeted request
                    const res = await fetch(`https://formulae.brew.sh/api/cask/${name}.json`);
                    if (res.ok) {
                        const data = await res.json();
                        analytics = data.analytics?.install ? data.analytics : null;
                        brewPageUrl = `https://formulae.brew.sh/cask/${name}`;
                    }
                } else if (packageEntry.isCask === false) {
                    // Known formula → single targeted request
                    const res = await fetch(`https://formulae.brew.sh/api/formula/${name}.json`);
                    if (res.ok) {
                        const data = await res.json();
                        analytics = data.analytics?.install ? data.analytics : null;
                        brewPageUrl = `https://formulae.brew.sh/formula/${name}`;
                    }
                } else {
                    // Unknown type → fetch both in parallel, use whichever responds OK first
                    const [formulaRes, caskRes] = await Promise.all([
                        fetch(`https://formulae.brew.sh/api/formula/${name}.json`),
                        fetch(`https://formulae.brew.sh/api/cask/${name}.json`),
                    ]);
                    if (formulaRes.ok) {
                        const data = await formulaRes.json();
                        analytics = data.analytics?.install ? data.analytics : null;
                        brewPageUrl = `https://formulae.brew.sh/formula/${name}`;
                    } else if (caskRes.ok) {
                        const data = await caskRes.json();
                        analytics = data.analytics?.install ? data.analytics : null;
                        brewPageUrl = `https://formulae.brew.sh/cask/${name}`;
                    }
                }

                // Only apply if this fetch is still the current one (no stale updates)
                if (fetchRef.current !== name) return;

                analyticsCache.set(name, { analytics, brewPageUrl });
                setAnalytics(analytics);
                setBrewPageUrl(brewPageUrl);
            } catch {
                if (fetchRef.current !== name) return;
                analyticsCache.set(name, { analytics: null, brewPageUrl: null });
                setAnalytics(null);
                setBrewPageUrl(null);
            } finally {
                if (fetchRef.current === name) setLoadingAnalytics(false);
            }
        };

        fetchAnalytics();
    }, [packageEntry?.name, packageEntry?.fullName, packageEntry?.isCask]);

    // Reset installed deps/dependents when package changes
    useEffect(() => {
        setShowInstalledDeps(false);
        setInstalledDeps([]);
        setShowInstalledDependents(false);
        setInstalledDependents([]);
    }, [packageEntry?.name, packageEntry?.fullName]);

    // Fetch installed dependencies when panel is opened
    useEffect(() => {
        if (!showInstalledDeps || !packageEntry?.name) return;
        setLoadingInstalledDeps(true);
        setInstalledDepsError("");
        GetInstalledDependencies(packageTarget(packageEntry))
            .then((deps) => setInstalledDeps(deps ?? []))
            .catch((error) => {
                setInstalledDeps([]);
                setInstalledDepsError(errorMessage(error));
            })
            .finally(() => setLoadingInstalledDeps(false));
    }, [showInstalledDeps, packageEntry?.name, packageEntry?.fullName]);

    // Fetch installed dependents (brew uses --installed) when panel is opened
    useEffect(() => {
        if (!showInstalledDependents || !packageEntry?.name) return;
        setLoadingInstalledDependents(true);
        setInstalledDependentsError("");
        GetInstalledDependents(packageTarget(packageEntry))
            .then((deps) => setInstalledDependents(deps ?? []))
            .catch((error) => {
                setInstalledDependents([]);
                setInstalledDependentsError(errorMessage(error));
            })
            .finally(() => setLoadingInstalledDependents(false));
    }, [showInstalledDependents, packageEntry?.name, packageEntry?.fullName]);

    const formatNumber = (num: number): string => num.toLocaleString();

    const getInstallCount = (period: "30d" | "90d" | "365d"): number => {
        if (!analytics?.install?.[period]) return 0;
        const periodData = analytics.install[period];
        const mainPackage = Object.keys(periodData).find((key) => !key.includes("--HEAD"));
        return mainPackage ? periodData[mainPackage] : 0;
    };

    // ── Empty state ──────────────────────────────────────────────
    if (!packageEntry) {
        return (
            <div className="pi-container">
                <div className="pi-empty">
                    <Package className="pi-empty-icon" size={30} strokeWidth={1.5} aria-hidden="true" />
                    <span className="pi-empty-text">{t("packageInfo.noSelection")}</span>
                </div>
            </div>
        );
    }

    const homepage = packageEntry.homepage;
    const isLoading = loadingDetailsFor === packageTarget(packageEntry);
    const typeLabel = packageEntry.isCask ? "Cask" : "Formula";
    const typeBadgeClass = packageEntry.isCask ? "pi-type-badge cask" : "pi-type-badge formula";

    return (
        <div className="pi-container">
            {/* ── Left: main info ──────────────────────────────── */}
            <div className="pi-main">
                {/* Header — always visible immediately */}
                <div className="pi-header">
                    <div className="pi-header-left">
                        <span className="pi-name">{packageEntry.name}</span>
                        {packageEntry.isCask !== undefined && <span className={typeBadgeClass}>{typeLabel}</span>}
                        {packageEntry.isInstalled && (
                            <span className="pi-installed-badge">{t("packageInfo.installed")}</span>
                        )}
                        {view !== "all" && packageEntry.installedVersion && (
                            <span className="pi-version-badge">{packageEntry.installedVersion}</span>
                        )}
                    </div>
                </div>

                {/* Description — skeleton while loading */}
                {isLoading ? (
                    <div className="pi-skel pi-skel-desc" />
                ) : packageEntry.desc ? (
                    <p className="pi-desc">{packageEntry.desc}</p>
                ) : null}

                {vulnerabilities && vulnerabilities.length > 0 && (
                    <div className="pi-vulns">
                        <span className="pi-row-label">{t("security.packageSection")}</span>
                        <ul>
                            {vulnerabilities.map((vulnerability) => (
                                <li className="pi-vuln" key={vulnerability.id}>
                                    <span className={`vuln-badge vuln-${vulnerability.severity}`}>
                                        {t(`security.severityName.${vulnerability.severity}`)}
                                    </span>
                                    <button
                                        type="button"
                                        className="pi-link"
                                        onClick={() => Browser.OpenURL(osvUrl(vulnerability.id))}
                                        title={vulnerability.summary}
                                    >
                                        {vulnerability.id}
                                        <ExternalLink size={10} className="pi-link-icon" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* Meta rows — always show structure, skeleton values while loading */}
                <div className="pi-meta">
                    {/* Version/Status row */}
                    {view === "all" ? (
                        <div className="pi-row">
                            <span className="pi-row-label">{t("packageInfo.status")}</span>
                            <span
                                className={`pi-status-value ${packageEntry.isInstalled ? "installed" : "not-installed"}`}
                            >
                                {packageEntry.isInstalled ? t("packageInfo.installed") : t("packageInfo.notInstalled")}
                            </span>
                        </div>
                    ) : packageEntry.latestVersion && packageEntry.latestVersion !== packageEntry.installedVersion ? (
                        <div className="pi-row">
                            <span className="pi-row-label">{t("packageInfo.labelLatest")}</span>
                            <span className="pi-latest-badge standalone">→ {packageEntry.latestVersion}</span>
                        </div>
                    ) : null}

                    {/* Homepage */}
                    <div className="pi-row">
                        <span className="pi-row-label">{t("packageInfo.labelHomepage")}</span>
                        {isLoading ? (
                            <span className="pi-skel pi-skel-url" />
                        ) : homepage && isValidUrl(homepage) ? (
                            <span
                                className="pi-link"
                                onClick={() => Browser.OpenURL(homepage)}
                                onKeyDown={(e) => activateOnKey(e, () => Browser.OpenURL(homepage))}
                                role="link"
                                tabIndex={0}
                                title={homepage}
                            >
                                {shortenUrl(homepage)}
                                <ExternalLink size={10} className="pi-link-icon" />
                            </span>
                        ) : (
                            <span className="pi-row-value" style={{ opacity: 0.35 }}>
                                --
                            </span>
                        )}
                    </div>

                    {/* Brew page */}
                    <div className="pi-row">
                        <span className="pi-row-label">{t("packageInfo.labelBrewPage")}</span>
                        {loadingAnalytics ? (
                            <span className="pi-skel pi-skel-url" />
                        ) : brewPageUrl ? (
                            <span
                                className="pi-link"
                                onClick={() => Browser.OpenURL(brewPageUrl)}
                                onKeyDown={(e) => activateOnKey(e, () => Browser.OpenURL(brewPageUrl))}
                                role="link"
                                tabIndex={0}
                                title={brewPageUrl}
                            >
                                {shortenUrl(brewPageUrl)}
                                <ExternalLink size={10} className="pi-link-icon" />
                            </span>
                        ) : (
                            <span className="pi-row-value" style={{ opacity: 0.35 }}>
                                --
                            </span>
                        )}
                    </div>
                </div>

                {/* ── Dependencies — skeleton chips while loading ── */}
                <div className="pi-section">
                    <div className="pi-chips-row">
                        <span className="pi-chips-label">{t("packageInfo.labelDeps")}</span>
                        <div className="pi-chips">
                            {isLoading ? (
                                <>
                                    <span className="pi-skel pi-skel-chip" style={{ width: "52px" }} />
                                    <span className="pi-skel pi-skel-chip" style={{ width: "72px" }} />
                                    <span className="pi-skel pi-skel-chip" style={{ width: "40px" }} />
                                </>
                            ) : dependencies.length > 0 ? (
                                dependencies.map((dep) =>
                                    onSelectDependency ? (
                                        <span
                                            key={dep}
                                            className="pi-chip clickable"
                                            onClick={() => onSelectDependency(dep)}
                                            onKeyDown={(e) => activateOnKey(e, () => onSelectDependency(dep))}
                                            role="button"
                                            tabIndex={0}
                                            title={dep}
                                        >
                                            {dep}
                                        </span>
                                    ) : (
                                        <span key={dep} className="pi-chip" title={dep}>
                                            {dep}
                                        </span>
                                    ),
                                )
                            ) : (
                                <span className="pi-chip" style={{ opacity: 0.35 }}>
                                    --
                                </span>
                            )}
                        </div>
                    </div>

                    {!isLoading && conflicts.length > 0 && (
                        <div className="pi-chips-row">
                            <span className="pi-chips-label">{t("packageInfo.labelConflicts")}</span>
                            <div className="pi-chips">
                                {conflicts.map((c) =>
                                    onSelectDependency ? (
                                        <span
                                            key={c}
                                            className="pi-chip conflict clickable"
                                            onClick={() => onSelectDependency(c)}
                                            onKeyDown={(e) => activateOnKey(e, () => onSelectDependency(c))}
                                            role="button"
                                            tabIndex={0}
                                            title={c}
                                        >
                                            {c}
                                        </span>
                                    ) : (
                                        <span key={c} className="pi-chip conflict" title={c}>
                                            {c}
                                        </span>
                                    ),
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Installed deps / dependents toggles ── */}
                {packageEntry.isInstalled && !packageEntry.isCask && (
                    <div className="installed-deps-row">
                        {/* Dependencies: brew deps --installed */}
                        <div className="installed-deps-section">
                            <button
                                type="button"
                                className={`installed-deps-toggle${showInstalledDeps ? " open" : ""}`}
                                aria-expanded={showInstalledDeps}
                                onClick={() => {
                                    setShowInstalledDeps((prev) => !prev);
                                    setShowInstalledDependents(false);
                                }}
                            >
                                <GitBranch size={11} />
                                <span>{t("packageInfo.installedDepsTitle")}</span>
                                <ChevronDown
                                    size={11}
                                    className={`installed-deps-chevron${showInstalledDeps ? " rotated" : ""}`}
                                />
                            </button>

                            {showInstalledDeps && (
                                <div className="installed-deps-list">
                                    {loadingInstalledDeps ? (
                                        <span className="installed-dep-loading">{t("common.loading")}</span>
                                    ) : installedDepsError ? (
                                        <span className="installed-dep-error">
                                            {t("packageInfo.installedDepsError", { error: installedDepsError })}
                                        </span>
                                    ) : installedDeps.length === 0 ? (
                                        <span className="installed-dep-none">{t("packageInfo.installedDepsNone")}</span>
                                    ) : (
                                        installedDeps.map((dep) => (
                                            <span
                                                key={dep}
                                                className="installed-dep-chip"
                                                onClick={() => onSelectDependency?.(dep)}
                                                onKeyDown={(e) => activateOnKey(e, () => onSelectDependency?.(dep))}
                                                role="button"
                                                tabIndex={0}
                                                title={dep}
                                            >
                                                {dep}
                                            </span>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Dependents: brew uses --installed */}
                        <div className="installed-deps-section">
                            <button
                                type="button"
                                className={`installed-deps-toggle${showInstalledDependents ? " open" : ""}`}
                                aria-expanded={showInstalledDependents}
                                onClick={() => {
                                    setShowInstalledDependents((prev) => !prev);
                                    setShowInstalledDeps(false);
                                }}
                            >
                                <GitBranch size={11} style={{ transform: "scaleY(-1)" }} />
                                <span>{t("packageInfo.installedDependentsTitle")}</span>
                                <ChevronDown
                                    size={11}
                                    className={`installed-deps-chevron${showInstalledDependents ? " rotated" : ""}`}
                                />
                            </button>

                            {showInstalledDependents && (
                                <div className="installed-deps-list">
                                    {loadingInstalledDependents ? (
                                        <span className="installed-dep-loading">{t("common.loading")}</span>
                                    ) : installedDependentsError ? (
                                        <span className="installed-dep-error">
                                            {t("packageInfo.installedDependentsError", {
                                                error: installedDependentsError,
                                            })}
                                        </span>
                                    ) : installedDependents.length === 0 ? (
                                        <span className="installed-dep-none">
                                            {t("packageInfo.installedDependentsNone")}
                                        </span>
                                    ) : (
                                        installedDependents.map((dep) => (
                                            <span
                                                key={dep}
                                                className="installed-dep-chip"
                                                onClick={() => onSelectDependency?.(dep)}
                                                onKeyDown={(e) => activateOnKey(e, () => onSelectDependency?.(dep))}
                                                role="button"
                                                tabIndex={0}
                                                title={dep}
                                            >
                                                {dep}
                                            </span>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* ── Right: Analytics (layout unchanged) ─────────── */}
            <div className="package-analytics">
                {loadingAnalytics ? (
                    <div className="analytics-loading">{t("packageInfo.loadingAnalytics")}</div>
                ) : (
                    <>
                        <div className="analytics-header">
                            <BarChart3 size={16} />
                            <span>{t("packageInfo.downloadStatistics")}</span>
                        </div>
                        <div className="analytics-stats">
                            {(["30d", "90d", "365d"] as const).map((period, i) => {
                                const count = getInstallCount(period);
                                const isPlaceholder = !analytics;
                                const icons = [
                                    <Calendar key="30d" size={18} />,
                                    <TrendingUp key="90d" size={18} />,
                                    <BarChart3 key="365d" size={18} />,
                                ];
                                const labels = [
                                    t("packageInfo.last30Days"),
                                    t("packageInfo.last90Days"),
                                    t("packageInfo.last365Days"),
                                ];
                                return (
                                    <div
                                        key={period}
                                        className={`analytics-stat${isPlaceholder ? " analytics-stat-placeholder" : ""}`}
                                    >
                                        <div className="stat-icon">{icons[i]}</div>
                                        <div className="stat-content">
                                            <div className="stat-label">{labels[i]}</div>
                                            <div className="stat-value">
                                                {isPlaceholder ? "--" : formatNumber(count)}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default PackageInfo;
