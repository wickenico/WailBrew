import type React from "react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { CancelRunningOperations, CheckForUpdates, PromptExportBrewfile } from "../bindings/WailBrew/app";
import type * as main from "../bindings/WailBrew/models";
import AboutDialog from "./components/AboutDialog";
import AdoptableAppsView from "./components/AdoptableAppsView";
import AnnouncementDialog from "./components/AnnouncementDialog";
import AppToaster from "./components/AppToaster";
import BrewLocationBanner from "./components/BrewLocationBanner";
import CleanupView from "./components/CleanupView";
import DoctorView from "./components/DoctorView";
import BrewfileDialogs from "./components/dialogs/BrewfileDialogs";
import InstallDialogs from "./components/dialogs/InstallDialogs";
import ServiceDialogs from "./components/dialogs/ServiceDialogs";
import SnapshotDialogs from "./components/dialogs/SnapshotDialogs";
import TapDialogs from "./components/dialogs/TapDialogs";
import TrustDialogs from "./components/dialogs/TrustDialogs";
import UninstallDialogs from "./components/dialogs/UninstallDialogs";
import UpdateDialogs from "./components/dialogs/UpdateDialogs";
import HistoryView from "./components/HistoryView";
import HomebrewView from "./components/HomebrewView";
import InstalledFilterPills from "./components/InstalledFilterPills";
import { LoadingTimer } from "./components/LoadingTimer";
import LogDialog from "./components/LogDialog";
import PackageInfoDialog from "./components/PackageInfoDialog";
import { InfoFooter } from "./components/PackageInfoFooter";
import { PackageListLayout } from "./components/PackageListLayout";
import type { PackageTableRef } from "./components/PackageTable";
import RepositoryInfo from "./components/RepositoryInfo";
import RepositoryTable from "./components/RepositoryTable";
import RestartDialog from "./components/RestartDialog";
import SearchEmptyState, { type OtherMatches } from "./components/SearchEmptyState";
import SecurityView from "./components/SecurityView";
import ServiceInfo from "./components/ServiceInfo";
import ServicesTable from "./components/ServicesTable";
import SettingsView from "./components/SettingsView";
import ShortcutsDialog from "./components/ShortcutsDialog";
import Sidebar from "./components/Sidebar";
import SnapshotsView from "./components/SnapshotsView";
import SponsorDialog from "./components/SponsorDialog";
import TitleBar from "./components/TitleBar";
import TrendingView from "./components/TrendingView";
import UntrustedTapsBanner from "./components/UntrustedTapsBanner";
import UpdateDialog from "./components/UpdateDialog";
import OutdatedView from "./components/views/OutdatedView";
import PackageView, { type PackageListState } from "./components/views/PackageView";
import XcodeLicenseBanner from "./components/XcodeLicenseBanner";
import { useAdoptableScan } from "./hooks/useAdoptableScan";
import { useAnnouncements } from "./hooks/useAnnouncements";
import { useAppShell } from "./hooks/useAppShell";
import { useBackendEvents } from "./hooks/useBackendEvents";
import { useBackgroundUpdates } from "./hooks/useBackgroundUpdates";
import { useBrewfileImport } from "./hooks/useBrewfileImport";
import { useBrewLocation } from "./hooks/useBrewLocation";
import { useCardView } from "./hooks/useCardView";
import { useCatalogs } from "./hooks/useCatalogs";
import { useCleanup } from "./hooks/useCleanup";
import { useDeepLinks } from "./hooks/useDeepLinks";
import { useDoctor } from "./hooks/useDoctor";
import { useFavoritesAndPins } from "./hooks/useFavoritesAndPins";
import type { useHideableOperation } from "./hooks/useHideableOperation";
import { useHomebrewUpdate } from "./hooks/useHomebrewUpdate";
import { useInstallOperation } from "./hooks/useInstallOperation";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useNavigation } from "./hooks/useNavigation";
import { useOpenPackage } from "./hooks/useOpenPackage";
import { useOutdatedMode } from "./hooks/useOutdatedMode";
import { usePackageDetails } from "./hooks/usePackageDetails";
import { usePackageFilters } from "./hooks/usePackageFilters";
import { usePackageInfo } from "./hooks/usePackageInfo";
import { usePackageRefresh } from "./hooks/usePackageRefresh";
import { usePackageSelection } from "./hooks/usePackageSelection";
import { useServices } from "./hooks/useServices";
import { useSidebar } from "./hooks/useSidebar";
import { useSnapshots } from "./hooks/useSnapshots";
import { useSponsorPrompt } from "./hooks/useSponsorPrompt";
import { useStartupData } from "./hooks/useStartupData";
import { useStartupUpdateToast } from "./hooks/useStartupUpdateToast";
import { useTaps } from "./hooks/useTaps";
import { useTapTrust } from "./hooks/useTapTrust";
import { useUninstallOperation } from "./hooks/useUninstallOperation";
import { useUpdatableSizes } from "./hooks/useUpdatableSizes";
import { useUpdateOperations } from "./hooks/useUpdateOperations";
import { getUpdateCheckStatus, useUpdateWarning } from "./hooks/useUpdateWarning";
import { useVulnerabilityScan } from "./hooks/useVulnerabilityScan";
import { useXcodeLicenseError } from "./hooks/useXcodeLicenseError";
import type { PackageEntry, RepositoryEntry, View } from "./types";
import { packageTarget } from "./utils/packages";
import { matchesSearch, searchPackages } from "./utils/search";
import { rememberSearch } from "./utils/searchHistory";
import { ALL_PACKAGES_COLUMNS, INSTALLED_COLUMNS, LEAVES_COLUMNS } from "./utils/tableColumns";
import { installedNameSet } from "./utils/trending";
import { findingUpdates } from "./utils/vulnerabilities";
import "./App.css";
import "./style.css";

// recharts is large and only the dashboard needs it, so it loads on demand.
const DashboardView = lazy(() => import("./components/DashboardView"));

const byTarget = (packages: PackageEntry[]) => new Map(packages.map((pkg) => [packageTarget(pkg), pkg]));

/** Sidebar labels of the lists whose label is not called like the view. */
const SEARCH_LABELS: Partial<Record<View, string>> = { updatable: "outdated", all: "allFormulae" };

/** Drops the selection if it is the given package. */
const clearIf = (target: string) => (current: PackageEntry | null) =>
    current && packageTarget(current) === target ? null : current;

const WailBrewApp = () => {
    const { t } = useTranslation();
    const [packages, setPackages] = useState<PackageEntry[]>([]);
    const [casks, setCasks] = useState<PackageEntry[]>([]);
    const [updatablePackages, setUpdatablePackages] = useState<PackageEntry[]>([]);
    const [leavesPackages, setLeavesPackages] = useState<PackageEntry[]>([]);
    const [repositories, setRepositories] = useState<RepositoryEntry[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string>("");
    const [updatableError, setUpdatableError] = useState<string>("");
    const [leavesError, setLeavesError] = useState<string>("");
    const [selectedPackage, setSelectedPackage] = useState<PackageEntry | null>(null);
    const [selectedDeprecatedPackage, setSelectedDeprecatedPackage] = useState<PackageEntry | null>(null);
    const [searchQuery, setSearchQuery] = useState<string>("");
    // Set when opening another list for the same search
    const keepSearchRef = useRef(false);
    const [showAbout, setShowAbout] = useState<boolean>(false);
    const [showUpdate, setShowUpdate] = useState<boolean>(false);
    const [showRestart, setShowRestart] = useState<boolean>(false);
    // Loading timer for development (DEV only — isolated to LoadingTimer component)
    const [loadingStartTime, setLoadingStartTime] = useState<number | null>(null);
    const packageTableRef = useRef<PackageTableRef | null>(null);

    const { view, lastPage, setView, closeTemporaryView } = useNavigation();
    const [cards, setCards] = useCardView();
    const installedFormulae = useMemo(() => byTarget(packages), [packages]);
    const installedCasks = useMemo(() => byTarget(casks), [casks]);
    const installedFormulaNames = useMemo(() => installedNameSet(packages), [packages]);
    const installedCaskNames = useMemo(() => installedNameSet(casks), [casks]);

    const { hasXcodeLicenseError, clearXcodeLicenseError } = useXcodeLicenseError();
    const brewLocation = useBrewLocation({ setError, refreshPackages: () => handleRefreshPackages() });
    const updateWarning = useUpdateWarning();
    const catalogs = useCatalogs({ view, startupLoading: loading });
    const { allPackages, allCasksAll } = catalogs;
    const favorites = useFavoritesAndPins({
        updatablePackages,
        setPackages,
        setCasks,
        setUpdatablePackages,
        onUpdatesPaused: (paused) => {
            // Its row is gone, so the details footer must not keep describing it.
            if (view !== "updatable") return;
            setSelectedPackage((prev) =>
                prev && packageTarget(prev) === packageTarget(paused) && !!prev.isCask === !!paused.isCask
                    ? null
                    : prev,
            );
        },
    });
    const trust = useTapTrust(() => refreshQuietly({ catalogs: true }));
    const { requestTrust } = trust;
    const { infoLogs, infoPackage, isInfoRunning, handleShowInfoLogs, closePackageInfo, resetPackageInfo } =
        usePackageInfo();
    const { vulnerabilityReport, scannedVersions, vulnerabilityError, scanningVulnerabilities, scanVulnerabilities } =
        useVulnerabilityScan(packages);
    const securityCount = vulnerabilityReport ? vulnerabilityReport.findings.length : -1;
    const { adoptResult, adoptError, scanningAdoptable, scanAdoptableApps } = useAdoptableScan(view === "adoptable");
    const doctor = useDoctor({
        setSelectedDeprecatedPackage,
        refreshPackages: () => refreshQuietly({ catalogs: true }),
    });
    const cleanup = useCleanup(() => refreshQuietly());
    const homebrew = useHomebrewUpdate(view === "homebrew");
    const sponsorPrompt = useSponsorPrompt();

    // Whether a newer WailBrew exists. Same check as the Update dialog (running
    // version vs. the wailbrew cask), so the title bar button and the dialog
    // always agree, also for non-Homebrew installs and dev builds.
    const [appUpdateInfo, setAppUpdateInfo] = useState<main.UpdateInfo | null>(null);
    const refreshAppUpdateInfo = async () => {
        try {
            setAppUpdateInfo(await CheckForUpdates());
        } catch (error) {
            console.error("WailBrew update check failed:", error);
        }
    };

    // Periodic `brew update` + outdated refresh (paused while the window is hidden)
    const background = useBackgroundUpdates({
        shownOutdated: loading || updatableError ? null : updatablePackages,
        setUpdatablePackages,
        setUpdatableError,
        onViewOutdated: () => setView("updatable"),
        onCheckFinished: () => void refreshAppUpdateInfo(),
    });

    // In small windows the content pane itself scrolls; start each view at its top.
    const contentRef = useRef<HTMLElement>(null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the view changes
    useEffect(() => {
        if (contentRef.current) contentRef.current.scrollTop = 0;
    }, [view]);

    const sidebar = useSidebar();

    const startupUpdatePending = useStartupData({
        setPackages,
        setCasks,
        setUpdatablePackages,
        setAllPackages: catalogs.setAllPackages,
        setLeavesPackages,
        setRepositories,
        setUpdatableError,
        setLeavesError,
        setError,
        setLoading,
        setLoadingStartTime,
        clearBrewLocationSuggestion: brewLocation.dismissBrewLocationSuggestion,
        checkBrewLocation: () => void brewLocation.checkBrewLocation(),
        rememberInstalledState: () => rememberInstalledState(),
        checkInitialUpdates: background.checkInitialUpdates,
        startBackgroundChecks: background.start,
        stopBackgroundChecks: background.stop,
    });

    // Homebrew-managed services (list loads lazily when the view opens)
    const services = useServices({ active: view === "services" && !loading });

    // Repositories (taps): selection, tap/untap flows and info dialog
    const taps = useTaps({
        refreshPackages: () => refreshQuietly({ catalogs: true }),
        requestTrust,
        requestUntrust: trust.requestUntrust,
        onViewAllPackages: () => setView("all"),
    });

    // Only one operation of a kind runs at a time: e.g. all updates share the
    // packageUpdateProgress and packageUpdateComplete events, so a second one
    // would receive the first one's output and completion (#542). Shows the
    // running operation instead and returns true.
    const revealIfRunning = (
        isRunning: boolean,
        op: ReturnType<typeof useHideableOperation>,
        messageKey: string,
    ): boolean => {
        if (!isRunning) return false;
        op.setIsHidden(false);
        toast(t(messageKey), { duration: 3000, position: "bottom-center" });
        return true;
    };

    const uninstall = useUninstallOperation({
        selectedPackage,
        selectPackage: setSelectedPackage,
        isCaskView: view === "casks" || view === "allCasks",
        isPinned: (pkg, isCask) =>
            (isCask ? casks : packages).some(
                (p) => p.isPinned && (p.name === pkg.name || packageTarget(p) === packageTarget(pkg)),
            ),
        refreshPackages: () => refreshQuietly(),
        revealIfRunning,
        onUninstalled: async (packageName) => {
            // Clear stale selection and cached details for the removed package
            setSelectedPackage(clearIf(packageName));
            setSelectedDeprecatedPackage(clearIf(packageName));
            forgetDetails(packageName);

            // If we're on the doctor view, refresh deprecated formulae
            if (view === "doctor") await doctor.refreshDeprecated();
        },
    });

    const install = useInstallOperation({
        selectedPackage,
        selectPackage: setSelectedPackage,
        refreshPackages: () => refreshQuietly(),
        rescanAdoptable: () => void scanAdoptableApps(),
        requestTrust,
        revealIfRunning,
    });

    const brewfile = useBrewfileImport({ refreshPackages: () => refreshQuietly({ catalogs: true }) });
    const snapshots = useSnapshots({
        active: view === "snapshots" && !loading,
        runRestore: brewfile.runBrewfileOperation,
    });

    const { showShortcuts, toggleShortcuts, closeShortcuts } = useKeyboardShortcuts(packageTableRef);
    const { appVersion, loadedAppVersion, showSessionLogs, sessionLogs, openSessionLogs, closeSessionLogs } =
        useAppShell(updatablePackages.length);
    const announcements = useAnnouncements(loadedAppVersion);
    useUpdatableSizes(updatablePackages, packages, casks, setUpdatablePackages);
    useStartupUpdateToast(
        updatablePackages,
        loading || startupUpdatePending,
        Boolean(error || updatableError),
        updateWarning,
        () => setShowUpdate(true),
    );
    useBackendEvents({
        inOutdatedView: view === "updatable",
        setView: (next) => setView(next as View),
        clearSelection: () => clearSelection(),
        refreshPackages: () => handleRefreshPackages(),
        requestTrust,
        showAbout: () => setShowAbout(true),
        showUpdate: () => setShowUpdate(true),
        showRestart: () => setShowRestart(true),
        toggleShortcuts,
        openSessionLogs,
    });

    // Settings and history are temporary views: keep the previous page's search
    // when opening and closing them, but reset on real page navigation.
    // biome-ignore lint/correctness/useExhaustiveDependencies: reset search on navigation.
    useEffect(() => {
        if (keepSearchRef.current) keepSearchRef.current = false;
        else setSearchQuery("");
    }, [lastPage]);

    const outdated = useOutdatedMode({
        active: view === "updatable",
        loading: loading || background.isRunning,
        updatablePackages,
        setUpdatablePackages,
        setUpdatableError,
        clearSelection: () => {
            selection.clear();
            setSelectedPackage(null);
        },
    });

    const filters = usePackageFilters({
        view,
        lists: {
            installed: packages,
            casks,
            updatable: updatablePackages,
            all: allPackages,
            allCasks: allCasksAll,
            leaves: leavesPackages,
        },
        searchQuery,
        catalog: catalogs.catalog,
        favorites: favorites.favorites,
        favoritesOnly: favorites.showFavoritesOnly,
        // Only these views have the pin filter button; elsewhere it could not be turned off.
        pinnedOnly: favorites.showPinnedOnly && (view === "installed" || view === "casks"),
        vulnerabilityReport,
    });
    const selection = usePackageSelection({
        packages: filters.typedPackages,
        visiblePackages: filters.filteredPackages,
    });

    const update = useUpdateOperations({
        selectedPackage,
        selectPackage: setSelectedPackage,
        updatablePackages,
        updateAllFilter: view === "updatable" ? filters.typeFilter : "all",
        selectedTargets: selection.selectedTargets,
        selectedFormulaTargets: selection.selectedFormulaTargets,
        selectedCaskTargets: selection.selectedCaskTargets,
        clearSelectedPackages: selection.clear,
        refreshPackages: () => refreshQuietly(),
        recordUpdates: (count) => sponsorPrompt.recordUpdates(count),
        rescanVulnerabilities: () => void scanVulnerabilities(),
        revealIfRunning,
    });

    const byName = ({ name }: { name: string }) => matchesSearch(searchQuery, name);

    const { loadingDetailsFor, handleSelect, handleSelectDeprecatedFormula, forgetDetails } = usePackageDetails({
        setSelectedPackage,
        clearSelectedRepository: taps.clearSelectedRepository,
        selectedDeprecatedPackage,
        setSelectedDeprecatedPackage,
        findKnownPackage: (name) =>
            packages.find((p) => p.name === name) ||
            updatablePackages.find((p) => p.name === name) ||
            leavesPackages.find((p) => p.name === name) ||
            allPackages.find((p) => p.name === name),
    });

    const { openFormula, openInstalled } = useOpenPackage({
        packages,
        casks,
        allPackages,
        allPackagesLoaded: catalogs.allPackagesLoaded,
        setView,
        clearSearch: () => setSearchQuery(""),
        selectPackage: handleSelect,
    });

    // "Update now" in the Update dialog: upgrade WailBrew through the regular
    // update flow; the backend then emits wailbrewUpdated, which offers a restart.
    const handleUpdateWailbrewNow = () => {
        setShowUpdate(false);
        // WailBrew's own entry in the outdated list, if any, carries the cask's full name
        const entry = updatablePackages.find((pkg) => pkg.name.toLowerCase() === "wailbrew");
        update.startPackageUpdate(entry ?? { name: "wailbrew", installedVersion: "", isCask: true });
    };

    // Clears the selection and closes contextual dialogs when navigating to
    // another view. The logs of running operations stay open, as users may want
    // to keep watching them.
    const clearSelection = () => {
        setSelectedPackage(null);
        taps.clearSelectedRepository();
        services.clearSelectedService();
        resetPackageInfo();
        uninstall.hideUninstallConfirm();
        install.hideInstallConfirm();
        update.hideUpdateConfirm();
        update.hideUpdateAllConfirm();
        selection.clear();
    };

    /** Opens another view from inside the app, like a click in the sidebar. */
    const navigate = (next: View) => {
        setView(next);
        clearSelection();
    };

    const updateCheckStatus = getUpdateCheckStatus(
        updateWarning,
        loading || startupUpdatePending || background.isRunning || outdated.switchingOutdatedMode,
        Boolean(error || updatableError),
    );

    useDeepLinks({
        updateCheckStatus,
        startupUpdatePending,
        loading,
        packages,
        casks,
        updatableCount: updatablePackages.length,
        showUpdatable: () => navigate("updatable"),
        updateAll: update.handleUpdateAll,
        install: install.handleInstallPackage,
        showInfo: handleShowInfoLogs,
        refreshPackages: () => handleRefreshPackages(),
        importBrewfile: brewfile.handleStartBrewfileImport,
        exportBrewfile: () => PromptExportBrewfile(),
    });

    const { handleRefreshPackages, refreshQuietly, rememberInstalledState } = usePackageRefresh({
        loading,
        operationRunning:
            update.isUpdateRunning ||
            install.isInstallRunning ||
            uninstall.isUninstallRunning ||
            cleanup.isCleanupRunning ||
            background.isRunning,
        waitForBackgroundCheck: background.waitForCheck,
        packages,
        casks,
        setLoading,
        setError,
        setUpdatableError,
        setLeavesError,
        clearBrewLocationSuggestion: brewLocation.dismissBrewLocationSuggestion,
        setPackages,
        setCasks,
        setUpdatablePackages,
        setLeavesPackages,
        setAllPackages: catalogs.setAllPackages,
        setAllCasksAll: catalogs.setAllCasksAll,
        setRepositories,
        resetCatalogs: catalogs.resetCatalogs,
        resetServices: services.resetServices,
        reloadCatalogs: catalogs.reloadCatalogs,
        reloadServices: services.reloadServices,
        clearXcodeLicenseError,
        checkBrewLocation: brewLocation.checkBrewLocation,
        runBackgroundCheckIfOverdue: background.runIfOverdue,
    });

    const showPausedPackages = (target: "installed" | "casks") => {
        // Other filters could hide some of the packages the link has counted.
        setSearchQuery("");
        favorites.setShowFavoritesOnly(false);
        filters.setInstalledFilter("all");
        favorites.setShowPinnedOnly(true);
        navigate(target);
    };

    /** Opens another list and keeps the search. */
    const searchIn = (target: OtherMatches["view"]) => {
        keepSearchRef.current = true;
        // Filters could hide the matches the link has counted.
        favorites.setShowFavoritesOnly(false);
        favorites.setShowPinnedOnly(false);
        filters.setInstalledFilter("all");
        navigate(target);
    };

    const { appliedSearch } = filters;
    /** The other lists that have matches, if the open one has none. */
    const otherMatches = (): OtherMatches[] => {
        if (!appliedSearch || filters.filteredPackages.length > 0) return [];
        const { catalog } = catalogs;
        // The catalogs themselves may not be loaded yet.
        const named = (names: Iterable<string>, isCask: boolean): PackageEntry[] =>
            Array.from(names, (name) => ({ name, installedVersion: "", isCask }));
        const candidates: [OtherMatches["view"], PackageEntry[]][] = [
            ["installed", packages],
            ["casks", casks],
            ["all", named(catalog.formulae.keys(), false)],
            ["allCasks", named(catalog.casks.keys(), true)],
        ];
        return candidates.flatMap(([target, entries]) => {
            const count = target === view ? 0 : searchPackages(entries, appliedSearch, catalog).length;
            return count > 0 ? [{ view: target, count }] : [];
        });
    };
    const searchPlaceholder = (label: string) => t("search.inList", { list: t(`sidebar.${label}`) });

    const otherDialogOpen =
        [uninstall, install, update, taps, trust, brewfile, snapshots, services].some((flow) => flow.dialogOpen) ||
        Boolean(infoLogs) ||
        showSessionLogs ||
        showAbout ||
        showUpdate ||
        showRestart ||
        showShortcuts;
    const showAnnouncement = !loading && !otherDialogOpen && Boolean(announcements.announcement);

    const list: PackageListState = {
        view,
        packages: filters.filteredPackages,
        tableRef: packageTableRef,
        cards,
        onCardsChange: setCards,
        searchQuery,
        onSearchChange: setSearchQuery,
        searchPlaceholder: searchPlaceholder(SEARCH_LABELS[view] ?? view),
        appliedSearch,
        searchEmptyState: <SearchEmptyState query={appliedSearch} others={otherMatches()} onOpen={searchIn} />,
        favorites,
        selectedPackage,
        onSelect: (pkg) => {
            rememberSearch(appliedSearch);
            void handleSelect(pkg);
        },
        onShowInfo: handleShowInfoLogs,
        loadingDetailsFor,
        onSelectDependency: openFormula,
        vulnerabilityReport,
    };
    const refresh = { onClick: handleRefreshPackages, disabled: loading };
    const installedTable = {
        onTogglePin: favorites.handleTogglePin,
        onUninstall: uninstall.handleUninstallPackage,
    };
    const untrustedTapsBanner = (
        <UntrustedTapsBanner
            taps={catalogs.untrustedTaps}
            onTrust={(tap) => requestTrust(tap, () => refreshQuietly({ catalogs: true }))}
        />
    );

    return (
        <div style={{ display: "flex", flexDirection: "column", height: "100vh", width: "100vw" }}>
            <TitleBar
                setView={setView}
                isSidebarCollapsed={sidebar.isSidebarCollapsed}
                onToggleSidebarCollapsed={sidebar.toggleSidebarCollapsed}
                isBackgroundCheckRunning={background.isRunning}
                getSecondsUntilNextCheck={background.getSecondsUntilNextCheck}
                appUpdateVersion={
                    appUpdateInfo?.available && !update.isUpdateRunning ? appUpdateInfo.latestVersion : undefined
                }
                onShowAppUpdate={() => setShowUpdate(true)}
                hiddenOperations={[
                    ...(update.isUpdateRunning && update.updateOp.isHidden
                        ? [{ kind: "update" as const, onShow: () => update.updateOp.setIsHidden(false) }]
                        : []),
                    ...(install.isInstallRunning && install.installOp.isHidden
                        ? [{ kind: "install" as const, onShow: () => install.installOp.setIsHidden(false) }]
                        : []),
                    ...(uninstall.isUninstallRunning && uninstall.uninstallOp.isHidden
                        ? [{ kind: "uninstall" as const, onShow: () => uninstall.uninstallOp.setIsHidden(false) }]
                        : []),
                ]}
            />
            <div
                className={`wailbrew-container${sidebar.isMacInsetTitleBar ? " mac-inset-titlebar" : ""}`}
                style={{ flex: 1, height: "auto", minHeight: 0 }}
            >
                <Sidebar
                    view={view}
                    setView={setView}
                    packagesCount={packages.length}
                    casksCount={casks.length}
                    updatableCount={updatablePackages.length}
                    allCount={catalogs.allPackagesLoaded ? allPackages.length : -1}
                    allCasksCount={catalogs.allCasksLoaded ? allCasksAll.length : -1}
                    adoptableCount={adoptResult ? adoptResult.apps.length : -1}
                    leavesCount={leavesPackages.length}
                    repositoriesCount={repositories.length}
                    servicesCount={services.services.length}
                    securityCount={securityCount}
                    onClearSelection={clearSelection}
                    appVersion={appVersion}
                    onOpenAbout={() => setShowAbout(true)}
                    sidebarWidth={sidebar.sidebarWidth}
                    sidebarRef={sidebar.sidebarRef}
                    isCollapsed={sidebar.isSidebarCollapsed}
                />
                {!sidebar.isSidebarCollapsed && (
                    // biome-ignore lint/a11y/useSemanticElements: a focusable separator with aria-valuenow is the ARIA window-splitter pattern; <hr> cannot be focusable or adjustable
                    <div
                        className="sidebar-resize-handle"
                        onMouseDown={sidebar.handleResizeStart}
                        onKeyDown={sidebar.handleResizeKeyDown}
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={t("sidebar.resize")}
                        aria-valuenow={sidebar.sidebarWidth}
                        aria-valuemin={sidebar.minWidth}
                        aria-valuemax={sidebar.maxWidth}
                        tabIndex={0}
                    />
                )}
                <main className="content" ref={contentRef}>
                    {hasXcodeLicenseError && <XcodeLicenseBanner onRetry={handleRefreshPackages} loading={loading} />}
                    <div
                        className="content-drag-region"
                        style={{ "--wails-draggable": "drag" } as React.CSSProperties}
                    />
                    {/* Loading timer for development only */}
                    {import.meta.env.DEV && loadingStartTime !== null && <LoadingTimer startTime={loadingStartTime} />}
                    <BrewLocationBanner location={brewLocation} onRetry={handleRefreshPackages} />
                    {view === "installed" && (
                        <PackageView
                            list={list}
                            title={t("headers.installedFormulas", { count: packages.length })}
                            footerKey="footers.installedFormulas"
                            columns={INSTALLED_COLUMNS}
                            loading={loading}
                            errors={[error]}
                            withCards
                            withPinnedFilter
                            refresh={refresh}
                            toolbar={
                                <InstalledFilterPills
                                    packages={packages}
                                    filter={filters.installedFilter}
                                    onChange={filters.setInstalledFilter}
                                />
                            }
                            table={installedTable}
                        />
                    )}
                    {view === "casks" && (
                        <PackageView
                            list={list}
                            title={t("headers.installedCasks", { count: casks.length })}
                            footerKey="footers.installedCasks"
                            columns={INSTALLED_COLUMNS}
                            loading={loading}
                            errors={[error]}
                            withCards
                            withPinnedFilter
                            refresh={refresh}
                            table={installedTable}
                        />
                    )}
                    {view === "updatable" && (
                        <OutdatedView
                            list={list}
                            filters={{
                                outdated,
                                checkRunning: background.isRunning,
                                typeFilter: filters.typeFilter,
                                onTypeFilterChange: filters.setTypeFilter,
                                pausedFormulae: packages.filter((pkg) => pkg.isPinned).length,
                                pausedCasks: casks.filter((pkg) => pkg.isPinned).length,
                                onShowPaused: showPausedPackages,
                            }}
                            updatablePackages={updatablePackages}
                            installedCasks={installedCasks}
                            loading={loading}
                            error={error}
                            updatableError={updatableError}
                            status={updateCheckStatus}
                            warning={{
                                warning: updateWarning,
                                repositories,
                                onManage: () => setView("repositories"),
                                onUntap: (tap) => taps.requestUntap({ name: tap, status: "Active" }),
                            }}
                            update={update}
                            selection={selection}
                            onRefresh={handleRefreshPackages}
                            onUninstall={uninstall.handleUninstallPackage}
                        />
                    )}
                    {view === "all" && (
                        <PackageView
                            list={list}
                            title={t("headers.allFormulas", { count: allPackages.length })}
                            footerKey="footers.allFormulas"
                            columns={ALL_PACKAGES_COLUMNS}
                            loading={loading || catalogs.loadingAllPackages}
                            errors={[error, catalogs.allPackagesError]}
                            withCards
                            refresh={{
                                onClick: catalogs.loadAllPackages,
                                disabled: catalogs.loadingAllPackages,
                                spinning: catalogs.loadingAllPackages,
                            }}
                            notices={untrustedTapsBanner}
                            table={{
                                packageMetadata: installedFormulae,
                                onInstall: install.handleInstallPackage,
                                showDescriptions: true,
                            }}
                        />
                    )}
                    {view === "allCasks" && (
                        <PackageView
                            list={list}
                            title={t("headers.allCasks", { count: allCasksAll.length })}
                            footerKey="footers.allCasks"
                            columns={ALL_PACKAGES_COLUMNS}
                            loading={loading || catalogs.loadingAllCasks}
                            errors={[error, catalogs.allCasksError]}
                            withCards
                            refresh={{
                                onClick: catalogs.loadAllCasks,
                                disabled: catalogs.loadingAllCasks,
                                spinning: catalogs.loadingAllCasks,
                            }}
                            notices={untrustedTapsBanner}
                            table={{
                                packageMetadata: installedCasks,
                                onInstall: install.handleInstallPackage,
                                showDescriptions: true,
                            }}
                        />
                    )}
                    {view === "leaves" && (
                        <PackageView
                            list={list}
                            title={t("headers.leaves", { count: leavesPackages.length })}
                            footerKey="footers.leaves"
                            columns={LEAVES_COLUMNS}
                            loading={loading}
                            errors={[error, leavesError]}
                            table={{ onUninstall: uninstall.handleUninstallPackage }}
                        />
                    )}
                    {view === "repositories" && (
                        <PackageListLayout
                            title={t("headers.repositories", { count: repositories.length })}
                            actions={
                                <button type="button" className="doctor-button" onClick={taps.openTapInput}>
                                    {t("buttons.tap")}
                                </button>
                            }
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            searchPlaceholder={searchPlaceholder("repositories")}
                            resultCount={repositories.filter(byName).length}
                            errors={[error]}
                            content={
                                <RepositoryTable
                                    repositories={repositories.filter(byName)}
                                    selectedRepository={taps.selectedRepository}
                                    loading={loading}
                                    onSelect={(repo) => {
                                        taps.selectRepository(repo);
                                        setSelectedPackage(null);
                                    }}
                                    onUntap={taps.requestUntap}
                                    onShowInfo={taps.handleShowRepositoryInfo}
                                    pendingTrustTaps={trust.pendingTrustTaps}
                                    onTrust={taps.requestTrustForRepository}
                                    onUntrust={taps.requestUntrustForRepository}
                                />
                            }
                            infoFooter={
                                <InfoFooter footer={t("footers.repositories")}>
                                    <RepositoryInfo repository={taps.selectedRepository} />
                                </InfoFooter>
                            }
                        />
                    )}
                    {view === "services" && (
                        <PackageListLayout
                            title={t("headers.services", { count: services.services.length })}
                            actions={
                                <button type="button" className="doctor-button" onClick={services.refreshServices}>
                                    {t("buttons.refresh")}
                                </button>
                            }
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            searchPlaceholder={searchPlaceholder("services")}
                            resultCount={services.services.filter(byName).length}
                            errors={[error, services.servicesError]}
                            content={
                                <ServicesTable
                                    services={services.services.filter(byName)}
                                    selectedService={services.selectedService}
                                    loading={services.loadingServices}
                                    onSelect={services.handleServiceSelect}
                                    onStart={services.handleStartService}
                                    onStop={services.handleStopService}
                                    onRestart={services.handleRestartService}
                                    onRun={services.handleRunService}
                                    onShowInfo={services.handleShowServiceInfo}
                                />
                            }
                            infoFooter={
                                <InfoFooter footer={t("footers.services")}>
                                    <ServiceInfo service={services.selectedService} />
                                </InfoFooter>
                            }
                        />
                    )}
                    {view === "homebrew" && (
                        <HomebrewView
                            homebrewLog={homebrew.homebrewLog}
                            homebrewVersion={homebrew.homebrewVersion}
                            isUpdating={homebrew.isUpdatingHomebrew}
                            isUpToDate={homebrew.isUpToDate}
                            latestVersion={homebrew.latestVersion}
                            onClearLog={homebrew.clearHomebrewLog}
                            onUpdateHomebrew={homebrew.updateHomebrew}
                        />
                    )}
                    {view === "adoptable" && (
                        <AdoptableAppsView
                            result={adoptResult}
                            error={adoptError}
                            scanning={scanningAdoptable}
                            adoptDisabled={install.isInstallRunning}
                            onScan={() => void scanAdoptableApps()}
                            onAdopt={install.handleAdoptApp}
                        />
                    )}
                    {view === "trending" && (
                        <TrendingView
                            installedFormulae={installedFormulaNames}
                            installedCasks={installedCaskNames}
                            installDisabled={install.isInstallRunning}
                            onInstall={install.handleInstallPackage}
                        />
                    )}
                    {view === "security" && (
                        <SecurityView
                            report={vulnerabilityReport}
                            error={vulnerabilityError}
                            scanning={scanningVulnerabilities}
                            onScan={scanVulnerabilities}
                            updates={findingUpdates(vulnerabilityReport?.findings ?? [], {
                                packages,
                                updatablePackages: loading || updatableError ? null : updatablePackages,
                                scannedVersions,
                            })}
                            updateDisabled={update.isUpdateRunning}
                            onUpdate={update.handleUpdateAffected}
                            onOpenFormula={(name) => {
                                const pkg = packages.find((item) => item.name === name) ?? {
                                    name,
                                    installedVersion: "",
                                    isInstalled: true,
                                };
                                setView("installed");
                                void handleSelect(pkg);
                            }}
                        />
                    )}
                    {view === "doctor" && (
                        <DoctorView
                            doctorLog={doctor.doctorLog}
                            deprecatedFormulae={doctor.deprecatedFormulae}
                            selectedDeprecatedPackage={selectedDeprecatedPackage}
                            loadingDetailsFor={loadingDetailsFor}
                            runningCommand={doctor.runningDoctorCommand}
                            onClearLog={doctor.clearDoctor}
                            onRunDoctor={doctor.runDoctor}
                            onRunCommand={doctor.runDoctorCommand}
                            onSelectDeprecated={handleSelectDeprecatedFormula}
                            onSelectDependency={openFormula}
                            onUninstallDeprecated={uninstall.requestFormulaUninstall}
                        />
                    )}
                    {view === "cleanup" && (
                        <CleanupView
                            cleanupLog={cleanup.cleanupLog}
                            cleanupEstimate={cleanup.cleanupEstimate}
                            isRunning={cleanup.isCleanupRunning}
                            status={cleanup.cleanupStatus}
                            onCancel={() => CancelRunningOperations()}
                            onClearLog={cleanup.clearCleanupLog}
                            onRunDryRun={cleanup.runDryRun}
                            onRunCleanup={cleanup.runCleanup}
                            onRunAutoremoveDryRun={cleanup.runAutoremoveDryRun}
                            onRunAutoremove={cleanup.runAutoremove}
                            onCheckEstimate={cleanup.checkEstimate}
                        />
                    )}
                    {view === "dashboard" && (
                        <Suspense fallback={null}>
                            <DashboardView
                                updateCheckStatus={updateCheckStatus}
                                formulae={packages}
                                casks={casks}
                                updatablePackages={updatablePackages}
                                securityCount={securityCount}
                                loading={loading}
                                loadError={error}
                                onNavigate={navigate}
                            />
                        </Suspense>
                    )}
                    {view === "snapshots" && (
                        <SnapshotsView
                            snapshots={snapshots.snapshots}
                            loading={snapshots.loadingSnapshots}
                            creating={snapshots.creatingSnapshot}
                            onNew={snapshots.handleNewSnapshot}
                            onImport={brewfile.handleStartBrewfileImport}
                            importing={brewfile.isBrewfileImportRunning}
                            // While one is running, this brings back its log instead
                            onRestore={
                                brewfile.isBrewfileImportRunning
                                    ? brewfile.handleStartBrewfileImport
                                    : snapshots.handleRestoreSnapshot
                            }
                            onDelete={snapshots.handleDeleteSnapshot}
                            onReveal={snapshots.handleRevealSnapshot}
                        />
                    )}
                    {view === "history" && <HistoryView onShowInfo={handleShowInfoLogs} onClose={closeTemporaryView} />}
                    {view === "settings" && (
                        <SettingsView
                            onRefreshPackages={handleRefreshPackages}
                            onSortFavoritesToTopChange={favorites.setSortFavoritesToTop}
                            cards={cards}
                            onPackageViewChange={setCards}
                            onClose={closeTemporaryView}
                            escapeDisabled={otherDialogOpen || showAnnouncement}
                        />
                    )}
                    <UninstallDialogs
                        uninstall={uninstall}
                        selectedPackage={selectedPackage}
                        onSelectDependency={openFormula}
                    />
                    <InstallDialogs install={install} selectedPackage={selectedPackage} />
                    <UpdateDialogs update={update} selectedPackage={selectedPackage} selection={selection} />
                    <TapDialogs taps={taps} onShowPackage={openInstalled} />
                    <TrustDialogs trust={trust} />
                    <BrewfileDialogs brewfile={brewfile} />
                    <SnapshotDialogs snapshots={snapshots} />
                    <ServiceDialogs services={services} />
                    <PackageInfoDialog
                        open={!!infoLogs}
                        title={t("dialogs.packageInfo", { name: infoPackage?.name })}
                        packageEntry={infoPackage}
                        log={infoLogs}
                        isRunning={isInfoRunning}
                        onNavigateToOutdated={() => {
                            closePackageInfo();
                            setView("updatable");
                        }}
                        onSelectDependency={(dependencyName) => {
                            closePackageInfo();
                            openFormula(dependencyName);
                        }}
                        onClose={closePackageInfo}
                    />
                    <LogDialog
                        open={showSessionLogs}
                        title={t("dialogs.sessionLogs")}
                        log={sessionLogs.join("\n")}
                        entries={sessionLogs}
                        status={null}
                        appVersion={appVersion}
                        onClose={closeSessionLogs}
                    />
                    <AboutDialog
                        open={showAbout}
                        onClose={() => setShowAbout(false)}
                        appVersion={appVersion}
                        onPreviewAnnouncement={() => {
                            setShowAbout(false);
                            announcements.preview("welcome-1.0");
                        }}
                    />
                    <UpdateDialog
                        isOpen={showUpdate}
                        onClose={() => setShowUpdate(false)}
                        onUpdateNow={handleUpdateWailbrewNow}
                        onChecked={setAppUpdateInfo}
                    />
                    <RestartDialog isOpen={showRestart} onClose={() => setShowRestart(false)} />
                    {showAnnouncement && announcements.announcement && (
                        <AnnouncementDialog
                            key={announcements.announcement.id}
                            announcement={announcements.announcement}
                            isPreview={announcements.isPreview}
                            onClose={announcements.dismiss}
                            onNavigate={(nextView) => {
                                if (view !== nextView) clearSelection();
                                setView(nextView);
                            }}
                        />
                    )}
                    <SponsorDialog
                        isOpen={
                            sponsorPrompt.isPending &&
                            !showAnnouncement &&
                            !otherDialogOpen &&
                            update.updateLogs === null
                        }
                        updatedCount={sponsorPrompt.updatedCount}
                        onClose={sponsorPrompt.dismiss}
                    />
                    <ShortcutsDialog open={showShortcuts} onClose={closeShortcuts} />
                    <AppToaster />
                </main>
            </div>
        </div>
    );
};

export default WailBrewApp;
