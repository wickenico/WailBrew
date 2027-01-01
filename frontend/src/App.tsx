import { Browser } from "@wailsio/runtime";
import type React from "react";
import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import toast, { Toaster } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import {
    CancelRunningOperations,
    CheckForUpdates,
    GetLandingTab,
    OpenAppManagementSettings,
    OpenFullDiskAccessSettings,
    PromptExportBrewfile,
    RetryFailedRefresh,
    TrustBrewTap,
    UntrustBrewTap,
} from "../bindings/WailBrew/app";
import type * as main from "../bindings/WailBrew/models";
import { useAdoptableScan } from "./hooks/useAdoptableScan";
import { useAnnouncements } from "./hooks/useAnnouncements";
import { useAppShell } from "./hooks/useAppShell";
import { useBackendEvents } from "./hooks/useBackendEvents";
import { useBackgroundUpdates } from "./hooks/useBackgroundUpdates";
import { useBrewfileImport } from "./hooks/useBrewfileImport";
import { useBrewLocation } from "./hooks/useBrewLocation";
import { useCatalogs } from "./hooks/useCatalogs";
import { useCleanup } from "./hooks/useCleanup";
import { useDebouncedValue } from "./hooks/useDebouncedValue";
import { useDeepLinks } from "./hooks/useDeepLinks";
import { useDoctor } from "./hooks/useDoctor";
import { useFavoritesAndPins } from "./hooks/useFavoritesAndPins";
import type { useHideableOperation } from "./hooks/useHideableOperation";
import { useHomebrewUpdate } from "./hooks/useHomebrewUpdate";
import { useInstallOperation } from "./hooks/useInstallOperation";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useOutdatedMode } from "./hooks/useOutdatedMode";
import { usePackageDetails } from "./hooks/usePackageDetails";
import { usePackageInfo } from "./hooks/usePackageInfo";
import { usePackageRefresh } from "./hooks/usePackageRefresh";
import { useServices } from "./hooks/useServices";
import { useSidebar } from "./hooks/useSidebar";
import { useSnapshots } from "./hooks/useSnapshots";
import { useSponsorPrompt } from "./hooks/useSponsorPrompt";
import { useStartupData } from "./hooks/useStartupData";
import { useStartupUpdateToast } from "./hooks/useStartupUpdateToast";
import { useTaps } from "./hooks/useTaps";
import { useUninstallOperation } from "./hooks/useUninstallOperation";
import { useUpdatableSizes } from "./hooks/useUpdatableSizes";
import { useUpdateOperations } from "./hooks/useUpdateOperations";
import { getUpdateCheckStatus, useUpdateWarning } from "./hooks/useUpdateWarning";
import { useVulnerabilityScan } from "./hooks/useVulnerabilityScan";
import { useXcodeLicenseError } from "./hooks/useXcodeLicenseError";
import { errorMessage } from "./utils/errors";
import { packageTarget } from "./utils/packages";
import {
    ALL_PACKAGES_COLUMNS,
    INSTALLED_COLUMNS,
    LEAVES_COLUMNS,
    translateColumns,
    UPDATABLE_COLUMNS,
} from "./utils/tableColumns";
import { annotatePackage, openVulnerabilities } from "./utils/vulnerabilities";
import "./App.css";
import "./style.css";

import AboutDialog from "./components/AboutDialog";
import AdoptableAppsView from "./components/AdoptableAppsView";
import AnnouncementDialog from "./components/AnnouncementDialog";
import BrewfileImportDialog from "./components/BrewfileImportDialog";
import CleanupView from "./components/CleanupView";
import ConfirmDialog from "./components/ConfirmDialog";
import DoctorView from "./components/DoctorView";
import HomebrewView from "./components/HomebrewView";
import { LoadingTimer } from "./components/LoadingTimer";
import LogDialog from "./components/LogDialog";
import PackageInfoDialog from "./components/PackageInfoDialog";
import PackageInfoFooter, { InfoFooter } from "./components/PackageInfoFooter";
import {
    FavoritesFilterButton,
    PackageListLayout,
    PackageToolbarGroup,
    PackageViewToggle,
    PausedPackagesLinks,
    PinnedFilterButton,
    RefreshButton,
} from "./components/PackageListLayout";
import PackageTable from "./components/PackageTable";
import PermissionDialog from "./components/PermissionDialog";
import RepositoryInfo from "./components/RepositoryInfo";
import RepositoryTable from "./components/RepositoryTable";
import RestartDialog from "./components/RestartDialog";
import SecurityView from "./components/SecurityView";
import ServiceInfo from "./components/ServiceInfo";
import ServicesTable from "./components/ServicesTable";
import SettingsView from "./components/SettingsView";
import ShortcutsDialog from "./components/ShortcutsDialog";
import Sidebar from "./components/Sidebar";
import SnapshotNameDialog from "./components/SnapshotNameDialog";
import SnapshotsView from "./components/SnapshotsView";
import SponsorDialog from "./components/SponsorDialog";
import TapInputDialog from "./components/TapInputDialog";
import TitleBar from "./components/TitleBar";
import TrendingView from "./components/TrendingView";
import UntrustedTapsBanner from "./components/UntrustedTapsBanner";
import UpdateDialog from "./components/UpdateDialog";
import UpdateWarningBanner, { OutdatedEmptyState } from "./components/UpdateWarningBanner";
import UpgradeQueueList from "./components/UpgradeQueueList";
import XcodeLicenseBanner from "./components/XcodeLicenseBanner";
import type { PackageEntry, RepositoryEntry, View } from "./types";
import { installedNameSet } from "./utils/trending";

// recharts is large and only the dashboard needs it, so it loads on demand.
const DashboardView = lazy(() => import("./components/DashboardView"));

// How long after trusting a tap a new trust request for it counts as a loop.
const TRUST_RETRY_WINDOW_MS = 60_000;

/** Aborts the running install, upgrade or uninstall; the backend reports it as cancelled through the usual events. */
const cancelRunningOperations = () => CancelRunningOperations();

const WailBrewApp = () => {
    const { t } = useTranslation();
    const [packages, setPackages] = useState<PackageEntry[]>([]);
    const [casks, setCasks] = useState<PackageEntry[]>([]);
    const [updatablePackages, setUpdatablePackages] = useState<PackageEntry[]>([]);
    const [leavesPackages, setLeavesPackages] = useState<PackageEntry[]>([]);
    const [repositories, setRepositories] = useState<RepositoryEntry[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string>("");
    const { hasXcodeLicenseError, clearXcodeLicenseError } = useXcodeLicenseError();
    const [cards, setCards] = useState(() => {
        try {
            return localStorage.getItem("wailbrew_package_view") === "cards";
        } catch {
            return false;
        }
    });
    const changePackageView = (value: boolean) => {
        setCards(value);
        try {
            localStorage.setItem("wailbrew_package_view", value ? "cards" : "list");
        } catch {
            // The current session still retains the preference.
        }
    };
    const installedFormulaMetadata = useMemo(
        () => new Map(packages.map((pkg) => [packageTarget(pkg), pkg])),
        [packages],
    );
    const installedCaskMetadata = useMemo(() => new Map(casks.map((pkg) => [packageTarget(pkg), pkg])), [casks]);
    const [{ view, lastPage }, setNavigation] = useState<{
        view: View;
        lastPage: Exclude<View, "settings">;
    }>({ view: "installed", lastPage: "installed" });
    const setInitialView = useCallback((next: View) => {
        setNavigation((previous) => ({
            view: next,
            lastPage: next === "settings" ? previous.lastPage : next,
        }));
    }, []);
    const navigatedRef = useRef(false);
    const setView = useCallback(
        (next: View) => {
            navigatedRef.current = true;
            setInitialView(next);
        },
        [setInitialView],
    );
    const closeSettings = useCallback(() => {
        setNavigation((previous) =>
            previous.view === "settings" ? { ...previous, view: previous.lastPage } : previous,
        );
    }, []);
    const {
        brewLocationSuggestion,
        brewNotInstalled,
        switchingBrewPath,
        checkBrewLocation,
        handleSwitchBrewPath,
        dismissBrewLocationSuggestion,
    } = useBrewLocation({ setError, refreshPackages: () => handleRefreshPackages() });
    const updateWarning = useUpdateWarning();
    const {
        allPackages,
        setAllPackages,
        allPackagesLoaded,
        loadingAllPackages,
        allCasksAll,
        setAllCasksAll,
        allCasksLoaded,
        loadingAllCasks,
        untrustedTaps,
        loadAllPackages,
        loadAllCasks,
        resetCatalogs,
    } = useCatalogs({ view, startupLoading: loading, setError });
    const {
        favorites,
        sortFavoritesToTop,
        setSortFavoritesToTop,
        showFavoritesOnly,
        setShowFavoritesOnly,
        showPinnedOnly,
        setShowPinnedOnly,
        handleToggleFavorite,
        handleTogglePin,
    } = useFavoritesAndPins({
        updatablePackages,
        setPackages,
        setCasks,
        setUpdatablePackages,
        noteOutdatedCount: (count) => background.noteOutdatedCount(count),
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
    // Only these views have the pin filter button; elsewhere it could not be turned off.
    const pinnedFilterActive = showPinnedOnly && (view === "installed" || view === "casks");
    const [selectedPackage, setSelectedPackage] = useState<PackageEntry | null>(null);
    const [searchQuery, setSearchQuery] = useState<string>("");
    // Homebrew 6 tap trust: when a tap/install is blocked because the tap is not
    // trusted, we prompt the user to trust it and then retry the original action.
    const [trustPrompt, setTrustPrompt] = useState<{ tap: string; retry: () => void | Promise<void> } | null>(null);
    // The tap trusted last and when. If the retry right after trusting asks
    // for the same tap again, trusting did not help, so the prompt would only
    // loop; an error is shown instead (#597).
    const [untrustPrompt, setUntrustPrompt] = useState<string | null>(null);
    const pendingTrustRef = useRef(new Set<string>());
    const [pendingTrustTaps, setPendingTrustTaps] = useState<ReadonlySet<string>>(() => new Set());
    const beginTrustOperation = (tap: string) => {
        if (pendingTrustRef.current.has(tap)) return false;
        pendingTrustRef.current.add(tap);
        setPendingTrustTaps(new Set(pendingTrustRef.current));
        return true;
    };
    const endTrustOperation = (tap: string) => {
        pendingTrustRef.current.delete(tap);
        setPendingTrustTaps(new Set(pendingTrustRef.current));
    };
    const lastTrustedRef = useRef<{ tap: string; at: number } | null>(null);
    const requestTrust = (tap: string, retry: () => void | Promise<void>) => {
        const last = lastTrustedRef.current;
        if (last && last.tap === tap && Date.now() - last.at < TRUST_RETRY_WINDOW_MS) {
            lastTrustedRef.current = null;
            toast.error(t("dialogs.trustDidNotHelp", { name: tap }));
            return;
        }
        if (pendingTrustRef.current.has(tap)) return;
        setTrustPrompt({ tap, retry });
    };
    const { infoLogs, infoPackage, isInfoRunning, handleShowInfoLogs, closePackageInfo, resetPackageInfo } =
        usePackageInfo();
    const [selectedPackages, setSelectedPackages] = useState<Set<string>>(new Set());
    const { vulnerabilityReport, vulnerabilityError, scanningVulnerabilities, scanVulnerabilities } =
        useVulnerabilityScan();
    const { adoptResult, adoptError, scanningAdoptable, scanAdoptableApps } = useAdoptableScan(view === "adoptable");
    const [selectedDeprecatedPackage, setSelectedDeprecatedPackage] = useState<PackageEntry | null>(null);
    const {
        doctorLog,
        deprecatedFormulae,
        runningDoctorCommand,
        clearDoctor,
        runDoctor,
        runDoctorCommand,
        refreshDeprecated,
    } = useDoctor({ setSelectedDeprecatedPackage, refreshPackages: () => handleRefreshPackages() });
    const {
        cleanupLog,
        cleanupEstimate,
        cleanupStatus,
        isCleanupRunning,
        clearCleanupLog,
        runDryRun,
        runCleanup,
        runAutoremoveDryRun,
        runAutoremove,
        checkEstimate,
    } = useCleanup(() => handleRefreshPackages());
    const {
        homebrewLog,
        homebrewVersion,
        isUpdatingHomebrew,
        isUpToDate,
        latestVersion,
        clearHomebrewLog,
        updateHomebrew,
    } = useHomebrewUpdate(view === "homebrew");
    const [updatableError, setUpdatableError] = useState<string>("");
    const [leavesError, setLeavesError] = useState<string>("");
    const [installedFilter, setInstalledFilter] = useState<"all" | "on_request" | "dependency">("all");
    const [updatableTypeFilter, setUpdatableTypeFilter] = useState<"all" | "formulae" | "casks">("all");
    // Log dialog titles are fixed when an operation starts, so selecting another
    // package while it runs doesn't relabel the dialog.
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
        setUpdatablePackages,
        setUpdatableError,
        onViewOutdated: () => setView("updatable"),
        onCheckFinished: () => void refreshAppUpdateInfo(),
    });
    const [showAbout, setShowAbout] = useState<boolean>(false);
    const [showUpdate, setShowUpdate] = useState<boolean>(false);
    const [showRestart, setShowRestart] = useState<boolean>(false);
    const isInitialLoad = useRef<boolean>(true);

    // Loading timer for development (DEV only — isolated to LoadingTimer component)
    const [loadingStartTime, setLoadingStartTime] = useState<number | null>(null);

    // In small windows the content pane itself scrolls; start each view at its top.
    const contentRef = useRef<HTMLElement>(null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the view changes
    useEffect(() => {
        if (contentRef.current) contentRef.current.scrollTop = 0;
    }, [view]);

    // Sidebar resize state
    const {
        sidebarWidth,
        sidebarRef,
        isSidebarCollapsed,
        toggleSidebarCollapsed,
        isMacInsetTitleBar,
        handleResizeStart,
        handleResizeKeyDown: handleSidebarResizeKeyDown,
        minWidth: sidebarMinWidth,
        maxWidth: sidebarMaxWidth,
    } = useSidebar();

    useEffect(() => {
        let cancelled = false;
        GetLandingTab()
            .then((tab) => {
                if (!cancelled && !navigatedRef.current && tab) setInitialView(tab as View);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [setInitialView]);

    const startupUpdatePending = useStartupData({
        setPackages,
        setCasks,
        setUpdatablePackages,
        setAllPackages,
        setLeavesPackages,
        setRepositories,
        setUpdatableError,
        setLeavesError,
        setError,
        setLoading,
        setLoadingStartTime,
        clearBrewLocationSuggestion: dismissBrewLocationSuggestion,
        checkBrewLocation: () => void checkBrewLocation(),
        rememberInstalledState: () => rememberInstalledState(),
        checkInitialUpdates: background.checkInitialUpdates,
        startBackgroundChecks: background.start,
        stopBackgroundChecks: background.stop,
        markInitialLoadDone: () => {
            isInitialLoad.current = false;
        },
    });

    // Homebrew-managed services (list loads lazily when the view opens)
    const {
        services,
        loadingServices,
        selectedService,
        serviceActionLogs,
        serviceActionStatus,
        isServiceActionRunning,
        serviceInfoLogs,
        showServiceInfo,
        refreshServices,
        resetServices,
        clearSelectedService,
        handleServiceSelect,
        handleShowServiceInfo,
        handleStartService,
        handleStopService,
        handleRestartService,
        handleRunService,
        closeServiceActionLogs,
        closeServiceInfo,
    } = useServices({ active: view === "services" && !loading, setError });

    // Repositories (taps): selection, tap/untap flows and info dialog
    const {
        selectedRepository,
        selectRepository,
        clearSelectedRepository,
        showUntapConfirm,
        cancelUntap,
        requestUntap,
        requestTrustForRepository,
        requestUntrustForRepository,
        handleUntapConfirmed,
        untapLogs,
        untapLogPackages,
        untapStatus,
        tapStatus,
        handleForceUntap,
        closeUntapLogs,
        showTapInput,
        openTapInput,
        closeTapInput,
        handleTapConfirmed,
        tapLogs,
        tappingRepository,
        closeTapLogs,
        infoRepository,
        repositoryInfoLogs,
        isRepositoryInfoRunning,
        handleShowRepositoryInfo,
        closeRepositoryInfo,
    } = useTaps({
        refreshPackages: () => handleRefreshPackages(),
        requestTrust,
        requestUntrust: (tap) => {
            if (!pendingTrustRef.current.has(tap)) setUntrustPrompt(tap);
        },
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
    // Uninstalling formulae and casks
    const {
        showConfirm,
        uninstallDependents,
        uninstallIsCask,
        uninstallIsPinned,
        zapUninstall,
        uninstallLogs,
        uninstallLogTitle,
        uninstallStatus,
        isUninstallRunning,
        fullDiskAccessRequired,
        diskAccessPaths,
        dismissFullDiskAccess,
        retryUninstall,
        blockingPackages,
        appManagementBlockedApp: uninstallBlockedApp,
        dismissAppManagementBlocked: dismissUninstallBlocked,
        uninstallOp,
        handleUninstallPackage,
        requestFormulaUninstall,
        handleToggleZapUninstall,
        confirmUninstall,
        cancelUninstall,
        hideUninstallConfirm,
        closeUninstallLogs,
    } = useUninstallOperation({
        selectedPackage,
        selectPackage: setSelectedPackage,
        isCaskView: view === "casks" || view === "allCasks",
        isPinned: (pkg, isCask) =>
            (isCask ? casks : packages).some(
                (p) => p.isPinned && (p.name === pkg.name || packageTarget(p) === packageTarget(pkg)),
            ),
        refreshPackages: () => handleRefreshPackages(),
        revealIfRunning,
        onUninstalled: async (packageName) => {
            // Clear stale selection and cached details for the removed package
            setSelectedPackage((prev) => (prev && packageTarget(prev) === packageName ? null : prev));
            setSelectedDeprecatedPackage((prev) => (prev && packageTarget(prev) === packageName ? null : prev));
            forgetDetails(packageName);

            // If we're on the doctor view, refresh deprecated formulae
            if (view === "doctor") await refreshDeprecated();
        },
    });

    const {
        showInstallConfirm,
        installLogs,
        installLogTitle,
        installStatus,
        isInstallRunning,
        installOp,
        adoptPrompt,
        appManagementBlockedApp,
        handleInstallPackage,
        handleInstallConfirmed,
        handleAdoptApp,
        handleAdoptConfirmed,
        adoptPromptMessage,
        closeInstallLogs,
        hideInstallConfirm,
        dismissAdoptPrompt,
        dismissAppManagementBlocked,
    } = useInstallOperation({
        selectedPackage,
        selectPackage: setSelectedPackage,
        refreshPackages: () => handleRefreshPackages(),
        rescanAdoptable: () => void scanAdoptableApps(),
        requestTrust,
        revealIfRunning,
    });

    const {
        brewfilePreview,
        brewfileCleanup,
        setBrewfileCleanup,
        brewfileLogs,
        brewfileLogTitle,
        brewfileLogOpen,
        brewfileStatus,
        isBrewfileImportRunning,
        handleStartBrewfileImport,
        handleConfirmBrewfileImport,
        runBrewfileOperation,
        handleCloseBrewfileLog,
        cancelBrewfilePreview,
    } = useBrewfileImport({ refreshPackages: () => handleRefreshPackages() });

    const {
        snapshots,
        loadingSnapshots,
        creatingSnapshot,
        showSnapshotNameDialog,
        snapshotToRestore,
        snapshotToDelete,
        restoreCleanup,
        setRestoreCleanup,
        handleNewSnapshot,
        handleConfirmNewSnapshot,
        handleRestoreSnapshot,
        handleConfirmRestoreSnapshot,
        handleDeleteSnapshot,
        handleConfirmDeleteSnapshot,
        handleRevealSnapshot,
        cancelNewSnapshot,
        cancelRestoreSnapshot,
        cancelDeleteSnapshot,
    } = useSnapshots({
        active: view === "snapshots" && !loading,
        runRestore: runBrewfileOperation,
    });

    // Refs for PackageTable components to focus on Cmd+T
    const packageTableRef = useRef<import("./components/PackageTable").PackageTableRef | null>(null);

    // Pending dependency selection: set when allPackages isn't loaded yet
    const pendingDependencyRef = useRef<string | null>(null);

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
        isInitialLoad: () => isInitialLoad.current,
    });

    // Settings is a temporary view: keep the previous page's search when
    // opening and closing it, but reset on real page navigation.
    // biome-ignore lint/correctness/useExhaustiveDependencies: reset search on navigation.
    useEffect(() => {
        setSearchQuery("");
    }, [lastPage]);

    const { outdatedMode, outdatedCounts, switchingOutdatedMode, switchOutdatedMode } = useOutdatedMode({
        active: view === "updatable",
        loading: loading || background.isRunning,
        updatablePackages,
        setUpdatablePackages,
        setUpdatableError,
        clearSelection: () => {
            setSelectedPackages(new Set());
            setSelectedPackage(null);
        },
    });

    const getActivePackages = () => {
        switch (view) {
            case "installed":
                return packages;
            case "casks":
                return casks;
            case "updatable":
                return updatablePackages;
            case "all":
                return allPackages;
            case "allCasks":
                return allCasksAll;
            case "leaves":
                return leavesPackages;
            default:
                return [];
        }
    };

    const getActiveRepositories = () => {
        return repositories;
    };

    const activePackages = getActivePackages();
    const activeRepositories = getActiveRepositories();
    const debouncedSearchQuery = useDebouncedValue(searchQuery, 200);

    const updatableTypePackages = useMemo(() => {
        if (view !== "updatable" || updatableTypeFilter === "all") return activePackages;
        return activePackages.filter((pkg) => (updatableTypeFilter === "casks" ? pkg.isCask : !pkg.isCask));
    }, [view, activePackages, updatableTypeFilter]);

    const installedFilteredPackages = useMemo(() => {
        if (view !== "installed") return activePackages;
        return activePackages.filter((pkg) => {
            if (installedFilter === "all") return true;
            return pkg.installReason === installedFilter;
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view, activePackages, installedFilter]);

    const filteredPackages = useMemo(() => {
        const query = debouncedSearchQuery.toLowerCase();
        return (view === "updatable" ? updatableTypePackages : installedFilteredPackages)
            .filter((pkg) => pkg.name.toLowerCase().includes(query))
            .map((pkg) => {
                const withFavorite =
                    favorites.has(pkg.name) === !!pkg.isFavorite
                        ? pkg
                        : { ...pkg, isFavorite: favorites.has(pkg.name) };
                return annotatePackage(withFavorite, vulnerabilityReport);
            })
            .filter((pkg) => !showFavoritesOnly || favorites.has(pkg.name))
            .filter((pkg) => !pinnedFilterActive || pkg.isPinned);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        installedFilteredPackages,
        updatableTypePackages,
        view,
        debouncedSearchQuery,
        favorites,
        showFavoritesOnly,
        pinnedFilterActive,
        vulnerabilityReport,
    ]);

    // Formulae and casks are upgraded in separate brew runs so casks get --cask.
    const { selectedFormulaTargets, selectedCaskTargets } = useMemo(() => {
        const selected = updatableTypePackages.filter((pkg) => selectedPackages.has(pkg.name));
        return {
            selectedFormulaTargets: selected.filter((pkg) => !pkg.isCask).map(packageTarget),
            selectedCaskTargets: selected.filter((pkg) => pkg.isCask).map(packageTarget),
        };
    }, [selectedPackages, updatableTypePackages]);
    const selectedTargets = useMemo(
        () => [...selectedFormulaTargets, ...selectedCaskTargets],
        [selectedFormulaTargets, selectedCaskTargets],
    );

    const {
        showUpdateConfirm,
        showUpdateAllConfirm,
        showUpdateSelectedConfirm,
        updateLogs,
        updateStatus,
        isUpdateRunning,
        updateOp,
        getUpdateLogTitle,
        startPackageUpdate,
        handleUpdate,
        handleUpdateConfirmed,
        handleUpdateAll,
        handleUpdateAllConfirmed,
        handleUpdateSelected,
        handleUpdateSelectedConfirmed,
        closeUpdateLogs,
        hideUpdateConfirm,
        hideUpdateAllConfirm,
        hideUpdateSelectedConfirm,
        upgradeQueue,
        runningUpdateTarget,
        removeFromUpgradeQueue,
        clearUpgradeQueue,
    } = useUpdateOperations({
        selectedPackage,
        selectPackage: setSelectedPackage,
        updatablePackages,
        setUpdatablePackages,
        setCasks,
        updateAllFilter: view === "updatable" ? updatableTypeFilter : "all",
        selectedTargets,
        selectedFormulaTargets,
        selectedCaskTargets,
        clearSelectedPackages: () => setSelectedPackages(new Set()),
        refreshPackages: () => handleRefreshPackages(),
        recordUpdates: (count) => sponsorPrompt.recordUpdates(count),
        revealIfRunning,
    });
    const queuedTargets = useMemo(() => new Set(upgradeQueue.map(packageTarget)), [upgradeQueue]);

    const filteredRepositories = activeRepositories.filter((repo) =>
        repo.name.toLowerCase().includes(searchQuery.toLowerCase()),
    );
    const filteredServices = services.filter((service) =>
        service.name.toLowerCase().includes(searchQuery.toLowerCase()),
    );
    const installedOnRequestCount = packages.filter((pkg) => pkg.installReason === "on_request").length;
    const installedDependencyCount = packages.filter((pkg) => pkg.installReason === "dependency").length;

    const { loadingDetailsFor, handleSelect, handleSelectDeprecatedFormula, forgetDetails } = usePackageDetails({
        setSelectedPackage,
        clearSelectedRepository,
        selectedDeprecatedPackage,
        setSelectedDeprecatedPackage,
        findKnownPackage: (name) =>
            packages.find((p) => p.name === name) ||
            updatablePackages.find((p) => p.name === name) ||
            leavesPackages.find((p) => p.name === name) ||
            allPackages.find((p) => p.name === name),
    });

    // Apply pending dependency selection once allPackages has finished loading
    const selectPendingDependency = useEffectEvent(() => {
        if (!allPackagesLoaded || !pendingDependencyRef.current) return;
        const name = pendingDependencyRef.current;
        pendingDependencyRef.current = null;
        const pkg = allPackages.find((p) => p.name === name) ||
            packages.find((p) => p.name === name) || {
                name,
                installedVersion: "",
                isInstalled: false,
            };
        // Small tick to let the table render its rows before scrolling
        setTimeout(() => handleSelect(pkg), 50);
    });
    // biome-ignore lint/correctness/useExhaustiveDependencies: wait for the catalogue to become available.
    useEffect(() => {
        selectPendingDependency();
    }, [allPackagesLoaded, allPackages]);

    const handleRepositorySelect = (repo: RepositoryEntry) => {
        selectRepository(repo);
        setSelectedPackage(null);
    };

    const handleSelectDependency = async (dependencyName: string) => {
        // Clear search first to ensure package is visible
        setSearchQuery("");

        // Switch to "all" view
        setView("all");

        if (allPackagesLoaded) {
            // Packages already loaded — find & select immediately
            const pkg = allPackages.find((p) => p.name === dependencyName) ||
                packages.find((p) => p.name === dependencyName) || {
                    name: dependencyName,
                    installedVersion: "",
                    isInstalled: false,
                };
            // Small tick so the table has rendered after the view switch
            setTimeout(() => handleSelect(pkg), 50);
        } else {
            // allPackages not loaded yet — store name and let the effect handle it
            // once loadAllPackages() finishes (triggered by the view === "all" effect above)
            pendingDependencyRef.current = dependencyName;
        }
    };

    const handleUntapPackageClick = async (packageName: string) => {
        // Close the log dialog
        closeUntapLogs();

        // Navigate to the package in "installed" view
        setSearchQuery("");

        // Try to find the package in installed packages first
        const cask = casks.find((p) => p.name === packageName);
        let pkg = packages.find((p) => p.name === packageName) ?? cask;

        // If not found in installed packages, check all packages
        if (!pkg) {
            pkg = allPackages.find((p) => p.name === packageName);
        }

        if (!pkg) {
            // Create a minimal package entry if not found
            pkg = {
                name: packageName,
                installedVersion: "",
                isInstalled: false,
            };
        }

        setView(pkg === cask ? "casks" : "installed");

        // Use setTimeout to ensure view renders and then select & scroll to package
        const target = pkg;
        setTimeout(async () => {
            await handleSelect(target);
        }, 200);
    };

    // WailBrew's own entry in the outdated list, if any (carries the cask's full name)
    const wailbrewUpdate = updatablePackages.find((pkg) => pkg.name.toLowerCase() === "wailbrew");

    // "Update now" in the Update dialog: upgrade WailBrew through the regular
    // update flow; the backend then emits wailbrewUpdated, which offers a restart.
    const handleUpdateWailbrewNow = () => {
        setShowUpdate(false);
        startPackageUpdate(wailbrewUpdate ?? { name: "wailbrew", installedVersion: "", isCask: true });
    };

    const togglePackageSelection = (packageName: string) => {
        const newSelected = new Set(selectedPackages);
        if (newSelected.has(packageName)) {
            newSelected.delete(packageName);
        } else {
            newSelected.add(packageName);
        }
        setSelectedPackages(newSelected);
    };

    const selectAllPackages = () => {
        const allNames = new Set(filteredPackages.map((pkg) => pkg.name));
        setSelectedPackages(allNames);
    };

    const deselectAllPackages = () => {
        setSelectedPackages(new Set());
    };

    // Helper for clearing selection and closing contextual dialogs
    const clearSelection = () => {
        setSelectedPackage(null);
        clearSelectedRepository();
        clearSelectedService();

        // Close contextual dialogs when navigating to a different view
        // Info logs are specific to a package in a view, so close them
        resetPackageInfo();

        // Close confirmation dialogs as they're contextual to the current view
        hideUninstallConfirm();
        hideInstallConfirm();
        hideUpdateConfirm();

        // Clear selected package set when changing views
        setSelectedPackages(new Set());
        hideUpdateAllConfirm();

        // Note: We keep update/install/uninstall logs open if operations are running
        // as these are long-running operations that users may want to monitor
    };

    const installedFormulaNames = useMemo(() => installedNameSet(packages), [packages]);
    const installedCaskNames = useMemo(() => installedNameSet(casks), [casks]);

    const handleTrustConfirmed = async () => {
        if (!trustPrompt) return;
        const { tap, retry } = trustPrompt;
        setTrustPrompt(null);
        if (!beginTrustOperation(tap)) return;
        try {
            if (tap) {
                try {
                    // Rejects when brew trust failed; retrying would only fail again.
                    const message = await TrustBrewTap(tap);
                    lastTrustedRef.current = { tap, at: Date.now() };
                    if (message) toast.success(message);
                } catch (error) {
                    toast.error(t("dialogs.trustFailed", { name: tap, error: errorMessage(error) }));
                    return;
                }
            }
            try {
                await retry();
            } catch (error) {
                toast.error(errorMessage(error));
            }
        } finally {
            endTrustOperation(tap);
        }
    };

    const handleUntrustConfirmed = async () => {
        const tap = untrustPrompt;
        setUntrustPrompt(null);
        if (!tap || !beginTrustOperation(tap)) return;
        try {
            const message = await UntrustBrewTap(tap);
            // An explicit revoke invalidates the previous successful trust attempt.
            if (lastTrustedRef.current?.tap === tap) lastTrustedRef.current = null;
            if (message) toast.success(message);
            await handleRefreshPackages();
        } catch (error) {
            toast.error(t("dialogs.untrustFailed", { name: tap, error: errorMessage(error) }));
        } finally {
            endTrustOperation(tap);
        }
    };

    const handleShowPackageInfo = (pkg: PackageEntry) => {
        handleShowInfoLogs(pkg);
    };

    const updateCheckStatus = getUpdateCheckStatus(
        updateWarning,
        loading || startupUpdatePending || background.isRunning || switchingOutdatedMode,
        Boolean(error || updatableError),
    );

    useDeepLinks({
        updateCheckStatus,
        startupUpdatePending,
        loading,
        packages,
        casks,
        updatableCount: updatablePackages.length,
        showUpdatable: () => {
            setView("updatable");
            clearSelection();
        },
        updateAll: handleUpdateAll,
        install: handleInstallPackage,
        showInfo: handleShowInfoLogs,
        refreshPackages: () => handleRefreshPackages(),
        importBrewfile: handleStartBrewfileImport,
        exportBrewfile: () => PromptExportBrewfile(),
    });

    const handleTrustUntrustedTap = (tap: string) => {
        requestTrust(tap, () => handleRefreshPackages());
    };

    const { handleRefreshPackages, rememberInstalledState } = usePackageRefresh({
        loading,
        operationRunning:
            isUpdateRunning || isInstallRunning || isUninstallRunning || isCleanupRunning || background.isRunning,
        waitForBackgroundCheck: background.waitForCheck,
        packages,
        casks,
        allPackagesLoaded,
        allCasksLoaded,
        setLoading,
        setError,
        setUpdatableError,
        setLeavesError,
        clearBrewLocationSuggestion: dismissBrewLocationSuggestion,
        setPackages,
        setCasks,
        setUpdatablePackages,
        setLeavesPackages,
        setAllPackages,
        setAllCasksAll,
        setRepositories,
        resetCatalogs,
        resetServices,
        clearXcodeLicenseError,
        checkBrewLocation,
        noteOutdatedCount: background.noteOutdatedCount,
        runBackgroundCheckIfOverdue: background.runIfOverdue,
    });

    // Table columns config (definitions live in utils/tableColumns)
    const columnsInstalled = translateColumns(INSTALLED_COLUMNS, t);
    const columnsUpdatable = translateColumns(UPDATABLE_COLUMNS, t);
    const columnsAll = translateColumns(ALL_PACKAGES_COLUMNS, t);
    const columnsLeaves = translateColumns(LEAVES_COLUMNS, t);

    // Hide the outdated filters when there is nothing to filter. Keep the mode
    // picker while another mode (e.g. greedy) still reports outdated packages,
    // otherwise there would be no way to switch to it.
    const nothingOutdated = updatablePackages.length === 0 && !loading && !switchingOutdatedMode && !updatableError;
    const showUpdateModeFilter = !nothingOutdated || Object.values(outdatedCounts).some((count) => (count ?? 0) > 0);
    const showPackageTypeFilter = !nothingOutdated;
    const pausedFormulae = packages.filter((pkg) => pkg.isPinned).length;
    const pausedCasks = casks.filter((pkg) => pkg.isPinned).length;

    const showPausedPackages = (target: "installed" | "casks") => {
        // Other filters could hide some of the packages the link has counted.
        setSearchQuery("");
        setShowFavoritesOnly(false);
        setInstalledFilter("all");
        setShowPinnedOnly(true);
        setView(target);
        clearSelection();
    };

    const otherDialogOpen = Boolean(
        showConfirm ||
            showInstallConfirm ||
            showUpdateConfirm ||
            showUpdateAllConfirm ||
            showUpdateSelectedConfirm ||
            showUntapConfirm ||
            trustPrompt ||
            untrustPrompt ||
            appManagementBlockedApp ||
            uninstallBlockedApp ||
            fullDiskAccessRequired ||
            adoptPrompt ||
            brewfilePreview ||
            (brewfileLogs !== null && brewfileLogOpen) ||
            showSnapshotNameDialog ||
            snapshotToRestore ||
            snapshotToDelete ||
            (updateLogs !== null && !updateOp.isHidden) ||
            (installLogs !== null && !installOp.isHidden) ||
            (uninstallLogs !== null && !uninstallOp.isHidden) ||
            untapLogs !== null ||
            tapLogs !== null ||
            showTapInput ||
            infoLogs ||
            infoRepository ||
            serviceActionLogs !== null ||
            showServiceInfo ||
            showSessionLogs ||
            showAbout ||
            showUpdate ||
            showRestart ||
            showShortcuts,
    );
    const showAnnouncement = !loading && !otherDialogOpen && Boolean(announcements.announcement);

    const renderInfoFooter = (footerKey: string, hideDetails = false) =>
        hideDetails ? (
            <InfoFooter footer={t(footerKey)} />
        ) : (
            <PackageInfoFooter
                footer={t(footerKey)}
                packageEntry={selectedPackage}
                loadingDetailsFor={loadingDetailsFor}
                view={view}
                onSelectDependency={handleSelectDependency}
                vulnerabilities={openVulnerabilities(vulnerabilityReport, selectedPackage)}
            />
        );

    return (
        <div style={{ display: "flex", flexDirection: "column", height: "100vh", width: "100vw" }}>
            <TitleBar
                setView={setView}
                isSidebarCollapsed={isSidebarCollapsed}
                onToggleSidebarCollapsed={toggleSidebarCollapsed}
                isBackgroundCheckRunning={background.isRunning}
                getSecondsUntilNextCheck={background.getSecondsUntilNextCheck}
                appUpdateVersion={
                    appUpdateInfo?.available && !isUpdateRunning ? appUpdateInfo.latestVersion : undefined
                }
                onShowAppUpdate={() => setShowUpdate(true)}
                hiddenOperations={[
                    ...(isUpdateRunning && updateOp.isHidden
                        ? [{ kind: "update" as const, onShow: () => updateOp.setIsHidden(false) }]
                        : []),
                    ...(isInstallRunning && installOp.isHidden
                        ? [{ kind: "install" as const, onShow: () => installOp.setIsHidden(false) }]
                        : []),
                    ...(isUninstallRunning && uninstallOp.isHidden
                        ? [{ kind: "uninstall" as const, onShow: () => uninstallOp.setIsHidden(false) }]
                        : []),
                ]}
            />
            <div
                className={`wailbrew-container${isMacInsetTitleBar ? " mac-inset-titlebar" : ""}`}
                style={{ flex: 1, height: "auto", minHeight: 0 }}
            >
                <Sidebar
                    view={view}
                    setView={setView}
                    packagesCount={packages.length}
                    casksCount={casks.length}
                    updatableCount={updatablePackages.length}
                    allCount={allPackagesLoaded ? allPackages.length : -1}
                    allCasksCount={allCasksLoaded ? allCasksAll.length : -1}
                    adoptableCount={adoptResult ? adoptResult.apps.length : -1}
                    leavesCount={leavesPackages.length}
                    repositoriesCount={repositories.length}
                    servicesCount={services.length}
                    securityCount={vulnerabilityReport ? vulnerabilityReport.findings.length : -1}
                    onClearSelection={clearSelection}
                    appVersion={appVersion}
                    onOpenAbout={() => setShowAbout(true)}
                    sidebarWidth={sidebarWidth}
                    sidebarRef={sidebarRef}
                    isCollapsed={isSidebarCollapsed}
                />
                {!isSidebarCollapsed && (
                    // biome-ignore lint/a11y/useSemanticElements: a focusable separator with aria-valuenow is the ARIA window-splitter pattern; <hr> cannot be focusable or adjustable
                    <div
                        className="sidebar-resize-handle"
                        onMouseDown={handleResizeStart}
                        onKeyDown={handleSidebarResizeKeyDown}
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={t("sidebar.resize")}
                        aria-valuenow={sidebarWidth}
                        aria-valuemin={sidebarMinWidth}
                        aria-valuemax={sidebarMaxWidth}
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
                    {brewNotInstalled && !brewLocationSuggestion && (
                        <section className="brew-location-banner" role="alert">
                            <div className="brew-location-banner-text">
                                <strong>{t("brewLocation.notInstalledTitle")}</strong>
                                <span>{t("brewLocation.notInstalledMessage")}</span>
                            </div>
                            <div className="brew-location-banner-actions">
                                <button
                                    type="button"
                                    className="brew-location-switch-btn"
                                    onClick={() => Browser.OpenURL("https://brew.sh")}
                                >
                                    {t("brewLocation.openBrewSh")}
                                </button>
                                <button
                                    type="button"
                                    className="brew-location-dismiss-btn"
                                    onClick={() => void handleRefreshPackages()}
                                >
                                    {t("brewLocation.retry")}
                                </button>
                            </div>
                        </section>
                    )}
                    {brewLocationSuggestion && (
                        <div className="brew-location-banner">
                            <div className="brew-location-banner-text">
                                <strong>{t("brewLocation.title")}</strong>
                                <span>
                                    {t("brewLocation.message", {
                                        current: brewLocationSuggestion.current,
                                        suggested: brewLocationSuggestion.suggested,
                                    })}
                                </span>
                            </div>
                            <div className="brew-location-banner-actions">
                                <button
                                    type="button"
                                    className="brew-location-switch-btn"
                                    onClick={handleSwitchBrewPath}
                                    disabled={switchingBrewPath}
                                >
                                    {switchingBrewPath ? t("brewLocation.switching") : t("brewLocation.switch")}
                                </button>
                                <button
                                    type="button"
                                    className="brew-location-dismiss-btn"
                                    onClick={dismissBrewLocationSuggestion}
                                    disabled={switchingBrewPath}
                                >
                                    {t("brewLocation.dismiss")}
                                </button>
                            </div>
                        </div>
                    )}
                    {view === "installed" && (
                        <PackageListLayout
                            title={t("headers.installedFormulas", { count: packages.length })}
                            actions={
                                <>
                                    <PackageViewToggle cards={cards} onChange={changePackageView} />
                                    <PackageToolbarGroup>
                                        <FavoritesFilterButton
                                            active={showFavoritesOnly}
                                            onToggle={() => setShowFavoritesOnly((prev) => !prev)}
                                        />
                                        <PinnedFilterButton
                                            active={showPinnedOnly}
                                            onToggle={() => setShowPinnedOnly((prev) => !prev)}
                                        />
                                    </PackageToolbarGroup>
                                    <RefreshButton onClick={handleRefreshPackages} disabled={loading} />
                                </>
                            }
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            toolbar={
                                <div className="installed-filter-pills-row">
                                    <button
                                        type="button"
                                        className={`installed-filter-pill ${installedFilter === "on_request" ? "active" : ""}`}
                                        onClick={() =>
                                            setInstalledFilter((prev) => (prev === "on_request" ? "all" : "on_request"))
                                        }
                                        title={t("filters.toggleOnRequest")}
                                        aria-pressed={installedFilter === "on_request"}
                                    >
                                        {t("filters.onRequest", { count: installedOnRequestCount })}
                                    </button>
                                    <button
                                        type="button"
                                        className={`installed-filter-pill ${installedFilter === "dependency" ? "active" : ""}`}
                                        onClick={() =>
                                            setInstalledFilter((prev) => (prev === "dependency" ? "all" : "dependency"))
                                        }
                                        title={t("filters.toggleAsDependency")}
                                        aria-pressed={installedFilter === "dependency"}
                                    >
                                        {t("filters.asDependency", { count: installedDependencyCount })}
                                    </button>
                                </div>
                            }
                            errors={[error]}
                            content={
                                <PackageTable
                                    ref={view === "installed" ? packageTableRef : null}
                                    cards={cards}
                                    packages={filteredPackages}
                                    onToggleFavorite={handleToggleFavorite}
                                    onTogglePin={handleTogglePin}
                                    sortFavoritesToTop={sortFavoritesToTop}
                                    selectedPackage={selectedPackage}
                                    loading={loading}
                                    onSelect={handleSelect}
                                    columns={columnsInstalled}
                                    onUninstall={handleUninstallPackage}
                                    onShowInfo={handleShowPackageInfo}
                                />
                            }
                            infoFooter={renderInfoFooter("footers.installedFormulas", cards)}
                        />
                    )}
                    {view === "casks" && (
                        <PackageListLayout
                            title={t("headers.installedCasks", { count: casks.length })}
                            actions={
                                <>
                                    <PackageViewToggle cards={cards} onChange={changePackageView} />
                                    <PackageToolbarGroup>
                                        <FavoritesFilterButton
                                            active={showFavoritesOnly}
                                            onToggle={() => setShowFavoritesOnly((prev) => !prev)}
                                        />
                                        <PinnedFilterButton
                                            active={showPinnedOnly}
                                            onToggle={() => setShowPinnedOnly((prev) => !prev)}
                                        />
                                    </PackageToolbarGroup>
                                    <RefreshButton onClick={handleRefreshPackages} disabled={loading} />
                                </>
                            }
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            errors={[error]}
                            content={
                                <PackageTable
                                    ref={view === "casks" ? packageTableRef : null}
                                    cards={cards}
                                    packages={filteredPackages}
                                    onToggleFavorite={handleToggleFavorite}
                                    onTogglePin={handleTogglePin}
                                    sortFavoritesToTop={sortFavoritesToTop}
                                    selectedPackage={selectedPackage}
                                    loading={loading}
                                    onSelect={handleSelect}
                                    columns={columnsInstalled}
                                    onUninstall={handleUninstallPackage}
                                    onShowInfo={handleShowPackageInfo}
                                />
                            }
                            infoFooter={renderInfoFooter("footers.installedCasks", cards)}
                        />
                    )}
                    {view === "updatable" && (
                        <PackageListLayout
                            title={t("headers.outdatedFormulas", { count: updatablePackages.length })}
                            actions={
                                <>
                                    <PackageToolbarGroup>
                                        <FavoritesFilterButton
                                            active={showFavoritesOnly}
                                            onToggle={() => setShowFavoritesOnly((prev) => !prev)}
                                        />
                                    </PackageToolbarGroup>
                                    <RefreshButton
                                        onClick={handleRefreshPackages}
                                        disabled={loading || switchingOutdatedMode}
                                    />
                                    {updatablePackages.length > 0 &&
                                        !switchingOutdatedMode &&
                                        (selectedTargets.length > 0 ? (
                                            <button
                                                type="button"
                                                className="update-selected-button"
                                                onClick={handleUpdateSelected}
                                                title={t("buttons.updateSelected", { count: selectedTargets.length })}
                                            >
                                                {t("buttons.updateSelected", { count: selectedTargets.length })}
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                className="update-all-button"
                                                onClick={handleUpdateAll}
                                                title={t("buttons.updateAll")}
                                            >
                                                {t("buttons.updateAll")}
                                            </button>
                                        ))}
                                </>
                            }
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            toolbar={
                                (showUpdateModeFilter || showPackageTypeFilter || pausedFormulae + pausedCasks > 0) && (
                                    <div className="update-filters-row">
                                        {showUpdateModeFilter && (
                                            <label className="update-filter-field">
                                                <span>{t("filters.updateMode")}</span>
                                                <select
                                                    value={outdatedMode}
                                                    disabled={switchingOutdatedMode || background.isRunning}
                                                    onChange={(event) =>
                                                        void switchOutdatedMode(
                                                            event.target.value as typeof outdatedMode,
                                                        )
                                                    }
                                                >
                                                    {(
                                                        [
                                                            ["none", "none"],
                                                            ["greedy", "greedy"],
                                                            ["greedy-auto-updates", "greedyAutoUpdates"],
                                                        ] as const
                                                    ).map(([mode, label]) => {
                                                        const count = outdatedCounts[mode];
                                                        return (
                                                            <option key={mode} value={mode}>
                                                                {t(`settings.outdatedFlag.options.${label}`)} (
                                                                {count === undefined || count < 0 ? "—" : count})
                                                            </option>
                                                        );
                                                    })}
                                                </select>
                                            </label>
                                        )}
                                        {showPackageTypeFilter && (
                                            <label className="update-filter-field">
                                                <span>{t("filters.packageType")}</span>
                                                <select
                                                    value={updatableTypeFilter}
                                                    onChange={(event) =>
                                                        setUpdatableTypeFilter(
                                                            event.target.value as typeof updatableTypeFilter,
                                                        )
                                                    }
                                                >
                                                    {(["all", "formulae", "casks"] as const).map((type) => {
                                                        const count =
                                                            type === "all"
                                                                ? updatablePackages.length
                                                                : updatablePackages.filter((pkg) =>
                                                                      type === "casks" ? pkg.isCask : !pkg.isCask,
                                                                  ).length;
                                                        return (
                                                            <option key={type} value={type}>
                                                                {t(`filters.${type}`)} ({count})
                                                            </option>
                                                        );
                                                    })}
                                                </select>
                                            </label>
                                        )}
                                        <PausedPackagesLinks
                                            formulae={pausedFormulae}
                                            casks={pausedCasks}
                                            onShow={showPausedPackages}
                                        />
                                    </div>
                                )
                            }
                            errors={[error, updatableError]}
                            notices={
                                <UpdateWarningBanner
                                    warning={updateWarning}
                                    repositories={repositories}
                                    onManage={() => setView("repositories")}
                                    onRetry={async () => {
                                        try {
                                            await RetryFailedRefresh();
                                            await handleRefreshPackages();
                                        } catch (err) {
                                            toast.error(String(err));
                                        }
                                    }}
                                    onUntap={(tap) => requestUntap({ name: tap, status: "Active" })}
                                />
                            }
                            content={
                                updatablePackages.length === 0 &&
                                !loading &&
                                !switchingOutdatedMode &&
                                !updatableError ? (
                                    <OutdatedEmptyState status={updateCheckStatus} />
                                ) : (
                                    <PackageTable
                                        ref={view === "updatable" ? packageTableRef : null}
                                        packageMetadata={installedCaskMetadata}
                                        packages={filteredPackages}
                                        onToggleFavorite={handleToggleFavorite}
                                        onTogglePin={handleTogglePin}
                                        sortFavoritesToTop={sortFavoritesToTop}
                                        selectedPackage={selectedPackage}
                                        loading={loading || switchingOutdatedMode}
                                        onSelect={handleSelect}
                                        columns={columnsUpdatable}
                                        onUninstall={handleUninstallPackage}
                                        onShowInfo={handleShowInfoLogs}
                                        onUpdate={handleUpdate}
                                        updateBusy={isUpdateRunning}
                                        queuedTargets={queuedTargets}
                                        runningUpdateTarget={runningUpdateTarget}
                                        multiSelectMode={true}
                                        selectedPackages={selectedPackages}
                                        onTogglePackageSelect={togglePackageSelection}
                                        onSelectAllPackages={selectAllPackages}
                                        onDeselectAllPackages={deselectAllPackages}
                                    />
                                )
                            }
                            infoFooter={
                                updatablePackages.length > 0 ? renderInfoFooter("footers.outdatedFormulas") : undefined
                            }
                        />
                    )}
                    {view === "all" && (
                        <PackageListLayout
                            title={t("headers.allFormulas", { count: allPackages.length })}
                            actions={
                                <>
                                    <PackageViewToggle cards={cards} onChange={changePackageView} />
                                    <PackageToolbarGroup>
                                        <FavoritesFilterButton
                                            active={showFavoritesOnly}
                                            onToggle={() => setShowFavoritesOnly((prev) => !prev)}
                                        />
                                    </PackageToolbarGroup>
                                    <RefreshButton
                                        onClick={loadAllPackages}
                                        disabled={loadingAllPackages}
                                        spinning={loadingAllPackages}
                                    />
                                </>
                            }
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            errors={[error]}
                            notices={<UntrustedTapsBanner taps={untrustedTaps} onTrust={handleTrustUntrustedTap} />}
                            content={
                                <PackageTable
                                    ref={view === "all" ? packageTableRef : null}
                                    cards={cards}
                                    packageMetadata={installedFormulaMetadata}
                                    packages={filteredPackages}
                                    onToggleFavorite={handleToggleFavorite}
                                    sortFavoritesToTop={sortFavoritesToTop}
                                    selectedPackage={selectedPackage}
                                    loading={loading || loadingAllPackages}
                                    onSelect={handleSelect}
                                    columns={columnsAll}
                                    onShowInfo={handleShowInfoLogs}
                                    onInstall={handleInstallPackage}
                                />
                            }
                            infoFooter={renderInfoFooter("footers.allFormulas", cards)}
                        />
                    )}
                    {view === "allCasks" && (
                        <PackageListLayout
                            title={t("headers.allCasks", { count: allCasksAll.length })}
                            actions={
                                <>
                                    <PackageViewToggle cards={cards} onChange={changePackageView} />
                                    <PackageToolbarGroup>
                                        <FavoritesFilterButton
                                            active={showFavoritesOnly}
                                            onToggle={() => setShowFavoritesOnly((prev) => !prev)}
                                        />
                                    </PackageToolbarGroup>
                                    <RefreshButton
                                        onClick={loadAllCasks}
                                        disabled={loadingAllCasks}
                                        spinning={loadingAllCasks}
                                    />
                                </>
                            }
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            errors={[error]}
                            notices={<UntrustedTapsBanner taps={untrustedTaps} onTrust={handleTrustUntrustedTap} />}
                            content={
                                <PackageTable
                                    ref={view === "allCasks" ? packageTableRef : null}
                                    cards={cards}
                                    packageMetadata={installedCaskMetadata}
                                    packages={filteredPackages}
                                    onToggleFavorite={handleToggleFavorite}
                                    sortFavoritesToTop={sortFavoritesToTop}
                                    selectedPackage={selectedPackage}
                                    loading={loading || loadingAllCasks}
                                    onSelect={handleSelect}
                                    columns={columnsAll}
                                    onShowInfo={handleShowInfoLogs}
                                    onInstall={handleInstallPackage}
                                />
                            }
                            infoFooter={renderInfoFooter("footers.allCasks", cards)}
                        />
                    )}
                    {view === "leaves" && (
                        <PackageListLayout
                            title={t("headers.leaves", { count: leavesPackages.length })}
                            actions={
                                <PackageToolbarGroup>
                                    <FavoritesFilterButton
                                        active={showFavoritesOnly}
                                        onToggle={() => setShowFavoritesOnly((prev) => !prev)}
                                    />
                                </PackageToolbarGroup>
                            }
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            errors={[error, leavesError]}
                            content={
                                <PackageTable
                                    ref={view === "leaves" ? packageTableRef : null}
                                    packages={filteredPackages}
                                    onToggleFavorite={handleToggleFavorite}
                                    sortFavoritesToTop={sortFavoritesToTop}
                                    selectedPackage={selectedPackage}
                                    loading={loading}
                                    onSelect={handleSelect}
                                    columns={columnsLeaves}
                                    onUninstall={handleUninstallPackage}
                                    onShowInfo={handleShowInfoLogs}
                                />
                            }
                            infoFooter={renderInfoFooter("footers.leaves")}
                        />
                    )}
                    {view === "repositories" && (
                        <PackageListLayout
                            title={t("headers.repositories", { count: repositories.length })}
                            actions={
                                <button type="button" className="doctor-button" onClick={openTapInput}>
                                    {t("buttons.tap")}
                                </button>
                            }
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            errors={[error]}
                            content={
                                <RepositoryTable
                                    repositories={filteredRepositories}
                                    selectedRepository={selectedRepository}
                                    loading={loading}
                                    onSelect={handleRepositorySelect}
                                    onUntap={requestUntap}
                                    onShowInfo={handleShowRepositoryInfo}
                                    pendingTrustTaps={pendingTrustTaps}
                                    onTrust={requestTrustForRepository}
                                    onUntrust={requestUntrustForRepository}
                                />
                            }
                            infoFooter={
                                <InfoFooter footer={t("footers.repositories")}>
                                    <RepositoryInfo repository={selectedRepository} />
                                </InfoFooter>
                            }
                        />
                    )}
                    {view === "services" && (
                        <PackageListLayout
                            title={t("headers.services", { count: services.length })}
                            actions={
                                <button type="button" className="doctor-button" onClick={refreshServices}>
                                    {t("buttons.refresh")}
                                </button>
                            }
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            errors={[error]}
                            content={
                                <ServicesTable
                                    services={filteredServices}
                                    selectedService={selectedService}
                                    loading={loadingServices}
                                    onSelect={handleServiceSelect}
                                    onStart={handleStartService}
                                    onStop={handleStopService}
                                    onRestart={handleRestartService}
                                    onRun={handleRunService}
                                    onShowInfo={handleShowServiceInfo}
                                />
                            }
                            infoFooter={
                                <InfoFooter footer={t("footers.services")}>
                                    <ServiceInfo service={selectedService} />
                                </InfoFooter>
                            }
                        />
                    )}
                    {view === "homebrew" && (
                        <HomebrewView
                            homebrewLog={homebrewLog}
                            homebrewVersion={homebrewVersion}
                            isUpdating={isUpdatingHomebrew}
                            isUpToDate={isUpToDate}
                            latestVersion={latestVersion}
                            onClearLog={clearHomebrewLog}
                            onUpdateHomebrew={updateHomebrew}
                        />
                    )}
                    {view === "adoptable" && (
                        <AdoptableAppsView
                            result={adoptResult}
                            error={adoptError}
                            scanning={scanningAdoptable}
                            adoptDisabled={isInstallRunning}
                            onScan={() => void scanAdoptableApps()}
                            onAdopt={handleAdoptApp}
                        />
                    )}
                    {view === "trending" && (
                        <TrendingView
                            installedFormulae={installedFormulaNames}
                            installedCasks={installedCaskNames}
                            installDisabled={isInstallRunning}
                            onInstall={handleInstallPackage}
                        />
                    )}
                    {view === "security" && (
                        <SecurityView
                            report={vulnerabilityReport}
                            error={vulnerabilityError}
                            scanning={scanningVulnerabilities}
                            onScan={scanVulnerabilities}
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
                            doctorLog={doctorLog}
                            deprecatedFormulae={deprecatedFormulae}
                            selectedDeprecatedPackage={selectedDeprecatedPackage}
                            loadingDetailsFor={loadingDetailsFor}
                            runningCommand={runningDoctorCommand}
                            onClearLog={clearDoctor}
                            onRunDoctor={runDoctor}
                            onRunCommand={runDoctorCommand}
                            onSelectDeprecated={handleSelectDeprecatedFormula}
                            onSelectDependency={handleSelectDependency}
                            onUninstallDeprecated={requestFormulaUninstall}
                        />
                    )}
                    {view === "cleanup" && (
                        <CleanupView
                            cleanupLog={cleanupLog}
                            cleanupEstimate={cleanupEstimate}
                            isRunning={isCleanupRunning}
                            status={cleanupStatus}
                            onCancel={cancelRunningOperations}
                            onClearLog={clearCleanupLog}
                            onRunDryRun={runDryRun}
                            onRunCleanup={runCleanup}
                            onRunAutoremoveDryRun={runAutoremoveDryRun}
                            onRunAutoremove={runAutoremove}
                            onCheckEstimate={checkEstimate}
                        />
                    )}
                    {view === "dashboard" && (
                        <Suspense fallback={null}>
                            <DashboardView
                                updateCheckStatus={updateCheckStatus}
                                formulae={packages}
                                casks={casks}
                                updatablePackages={updatablePackages}
                                securityCount={vulnerabilityReport ? vulnerabilityReport.findings.length : -1}
                                loading={loading}
                                loadError={error}
                                onNavigate={(nextView) => {
                                    setView(nextView);
                                    clearSelection();
                                }}
                            />
                        </Suspense>
                    )}
                    {view === "snapshots" && (
                        <SnapshotsView
                            snapshots={snapshots}
                            loading={loadingSnapshots}
                            creating={creatingSnapshot}
                            onNew={handleNewSnapshot}
                            onImport={handleStartBrewfileImport}
                            importing={isBrewfileImportRunning}
                            // While one is running, this brings back its log instead
                            onRestore={isBrewfileImportRunning ? handleStartBrewfileImport : handleRestoreSnapshot}
                            onDelete={handleDeleteSnapshot}
                            onReveal={handleRevealSnapshot}
                        />
                    )}
                    {view === "settings" && (
                        <SettingsView
                            onRefreshPackages={handleRefreshPackages}
                            onSortFavoritesToTopChange={setSortFavoritesToTop}
                            cards={cards}
                            onPackageViewChange={changePackageView}
                            onClose={closeSettings}
                            escapeDisabled={otherDialogOpen || showAnnouncement}
                        />
                    )}
                    <ConfirmDialog
                        open={showConfirm}
                        message={t(uninstallIsPinned ? "dialogs.confirmUninstallPinned" : "dialogs.confirmUninstall", {
                            name: selectedPackage?.name,
                        })}
                        onConfirm={confirmUninstall}
                        onCancel={cancelUninstall}
                        confirmLabel={t(uninstallIsPinned ? "buttons.yesUnpinUninstall" : "buttons.yesUninstall")}
                        destructive={true}
                        dependents={uninstallDependents}
                        checkboxLabel={uninstallIsCask ? t("dialogs.zapUninstall") : undefined}
                        checkboxHint={uninstallIsCask ? t("dialogs.zapUninstallHint") : undefined}
                        checkboxChecked={zapUninstall}
                        onCheckboxChange={uninstallIsCask ? handleToggleZapUninstall : undefined}
                        commandSpec={{
                            action: uninstallIsPinned ? "uninstall-pinned" : "uninstall",
                            targets: selectedPackage ? [packageTarget(selectedPackage)] : [],
                            isCask: uninstallIsCask,
                            zap: uninstallIsCask && zapUninstall,
                        }}
                    />
                    <ConfirmDialog
                        open={showInstallConfirm}
                        message={t("dialogs.confirmInstall", { name: selectedPackage?.name })}
                        onConfirm={() => handleInstallConfirmed()}
                        onCancel={hideInstallConfirm}
                        confirmLabel={t("buttons.yesInstall")}
                        commandSpec={{
                            action: "install",
                            targets: selectedPackage ? [selectedPackage.name] : [],
                            isCask: selectedPackage?.isCask ?? false,
                        }}
                    />
                    <ConfirmDialog
                        open={showUpdateConfirm}
                        message={t("dialogs.confirmUpdate", { name: selectedPackage?.name })}
                        onConfirm={handleUpdateConfirmed}
                        onCancel={hideUpdateConfirm}
                        confirmLabel={t("buttons.yesUpdate")}
                        commandSpec={{
                            action: "upgrade",
                            targets: selectedPackage ? [packageTarget(selectedPackage)] : [],
                            isCask: selectedPackage?.isCask ?? false,
                        }}
                    />
                    <ConfirmDialog
                        open={showUpdateAllConfirm}
                        message={t("dialogs.confirmUpdateAll")}
                        onConfirm={handleUpdateAllConfirmed}
                        onCancel={hideUpdateAllConfirm}
                        confirmLabel={t("buttons.yesUpdateAll")}
                        commandSpec={{ action: "upgrade-all", targets: [] }}
                    />
                    <ConfirmDialog
                        open={showUpdateSelectedConfirm}
                        message={t("dialogs.confirmUpdateSelected", { count: selectedTargets.length })}
                        onConfirm={handleUpdateSelectedConfirmed}
                        onCancel={hideUpdateSelectedConfirm}
                        confirmLabel={t("buttons.yesUpdateSelected", { count: selectedTargets.length })}
                        commandSpec={{
                            action: "upgrade-selected",
                            targets: selectedFormulaTargets,
                            caskTargets: selectedCaskTargets,
                        }}
                    />
                    <ConfirmDialog
                        open={showUntapConfirm}
                        message={t("dialogs.confirmUntap", { name: selectedRepository?.name })}
                        onConfirm={handleUntapConfirmed}
                        onCancel={cancelUntap}
                        confirmLabel={t("buttons.yesUntap")}
                        destructive={true}
                        commandSpec={{
                            action: "untap",
                            targets: selectedRepository ? [selectedRepository.name] : [],
                        }}
                    />
                    <ConfirmDialog
                        open={trustPrompt !== null}
                        message={t("dialogs.confirmTrustTap", { name: trustPrompt?.tap })}
                        onConfirm={handleTrustConfirmed}
                        onCancel={() => setTrustPrompt(null)}
                        confirmLabel={t("buttons.yesTrust")}
                        commandSpec={{
                            action: "trust",
                            targets: trustPrompt ? [trustPrompt.tap] : [],
                        }}
                    />
                    <ConfirmDialog
                        open={untrustPrompt !== null}
                        message={t("dialogs.confirmUntrustTap", { name: untrustPrompt })}
                        onConfirm={handleUntrustConfirmed}
                        onCancel={() => setUntrustPrompt(null)}
                        confirmLabel={t("buttons.yesRevokeTrust")}
                        commandSpec={{
                            action: "untrust",
                            targets: untrustPrompt ? [untrustPrompt] : [],
                        }}
                    />
                    <PermissionDialog
                        open={appManagementBlockedApp !== null}
                        kind="adopt"
                        app={appManagementBlockedApp ?? undefined}
                        onConfirm={() => {
                            dismissAppManagementBlocked();
                            void OpenAppManagementSettings().catch((err) => toast.error(String(err)));
                        }}
                        onCancel={dismissAppManagementBlocked}
                    />
                    <PermissionDialog
                        open={uninstallBlockedApp !== null || fullDiskAccessRequired}
                        kind={fullDiskAccessRequired ? "disk" : "uninstall"}
                        app={uninstallBlockedApp ?? undefined}
                        paths={diskAccessPaths}
                        onConfirm={() => {
                            dismissUninstallBlocked();
                            dismissFullDiskAccess();
                            void (
                                fullDiskAccessRequired ? OpenFullDiskAccessSettings() : OpenAppManagementSettings()
                            ).catch((err) => toast.error(String(err)));
                        }}
                        onCancel={() => {
                            dismissUninstallBlocked();
                            dismissFullDiskAccess();
                        }}
                    />
                    <ConfirmDialog
                        open={adoptPrompt !== null}
                        message={adoptPromptMessage()}
                        onConfirm={() => void handleAdoptConfirmed()}
                        onCancel={dismissAdoptPrompt}
                        confirmLabel={adoptPrompt?.replace ? t("buttons.yesReplace") : t("buttons.yesAdopt")}
                        destructive={adoptPrompt?.replace}
                        commandSpec={{
                            action: adoptPrompt?.replace ? "adopt-replace" : "adopt",
                            targets: adoptPrompt ? [adoptPrompt.candidate.token] : [],
                            isCask: true,
                        }}
                    />
                    <BrewfileImportDialog
                        preview={brewfilePreview}
                        cleanup={brewfileCleanup}
                        onCleanupChange={setBrewfileCleanup}
                        onConfirm={handleConfirmBrewfileImport}
                        onCancel={cancelBrewfilePreview}
                    />
                    <LogDialog
                        open={brewfileLogs !== null && brewfileLogOpen}
                        title={brewfileLogTitle}
                        log={brewfileLogs}
                        isRunning={isBrewfileImportRunning}
                        status={brewfileStatus}
                        onCancel={cancelRunningOperations}
                        canHideWhileRunning
                        onClose={handleCloseBrewfileLog}
                    />
                    <SnapshotNameDialog
                        open={showSnapshotNameDialog}
                        onConfirm={handleConfirmNewSnapshot}
                        onCancel={cancelNewSnapshot}
                    />
                    <ConfirmDialog
                        open={snapshotToRestore !== null}
                        message={t("dialogs.confirmRestoreSnapshot", {
                            name: snapshotToRestore?.label || snapshotToRestore?.fileName,
                        })}
                        onConfirm={handleConfirmRestoreSnapshot}
                        onCancel={cancelRestoreSnapshot}
                        confirmLabel={t("snapshots.buttons.restoreConfirm")}
                        checkboxLabel={t("snapshots.removeExtra")}
                        checkboxHint={t("snapshots.removeExtraHint")}
                        checkboxChecked={restoreCleanup}
                        onCheckboxChange={setRestoreCleanup}
                    />
                    <ConfirmDialog
                        open={snapshotToDelete !== null}
                        message={t("dialogs.confirmDeleteSnapshot", {
                            name: snapshotToDelete?.label || snapshotToDelete?.fileName,
                        })}
                        onConfirm={handleConfirmDeleteSnapshot}
                        onCancel={cancelDeleteSnapshot}
                        confirmLabel={t("snapshots.buttons.deleteConfirm")}
                        destructive={true}
                    />
                    <LogDialog
                        open={updateLogs !== null && !updateOp.isHidden}
                        title={getUpdateLogTitle()}
                        log={updateLogs}
                        isRunning={isUpdateRunning}
                        status={updateStatus}
                        onCancel={() => {
                            // Cancelling stops the whole batch, not just the running package.
                            clearUpgradeQueue();
                            return cancelRunningOperations();
                        }}
                        canHideWhileRunning
                        onClose={closeUpdateLogs}
                    >
                        <UpgradeQueueList
                            queue={upgradeQueue}
                            onRemove={removeFromUpgradeQueue}
                            onClear={clearUpgradeQueue}
                        />
                    </LogDialog>
                    <LogDialog
                        open={installLogs !== null && !installOp.isHidden}
                        title={installLogTitle ?? t("dialogs.installLogs")}
                        log={installLogs}
                        isRunning={isInstallRunning}
                        status={installStatus}
                        onCancel={cancelRunningOperations}
                        canHideWhileRunning
                        onClose={closeInstallLogs}
                    />
                    <LogDialog
                        open={
                            uninstallLogs !== null &&
                            !uninstallOp.isHidden &&
                            !uninstallBlockedApp &&
                            !fullDiskAccessRequired
                        }
                        title={uninstallLogTitle ?? t("dialogs.uninstallLogs")}
                        log={uninstallLogs}
                        isRunning={isUninstallRunning}
                        status={uninstallStatus}
                        onCancel={cancelRunningOperations}
                        canHideWhileRunning
                        onClose={closeUninstallLogs}
                    >
                        {!isUninstallRunning && uninstallStatus === "failed" && (
                            <>
                                {blockingPackages.length > 0 && (
                                    <div className="confirm-dependents-warning">
                                        <span className="confirm-dependents-title">
                                            {t("packageInfo.installedDependentsTitle")}
                                        </span>
                                        <div className="confirm-dependents-chips">
                                            {blockingPackages.map((name) => (
                                                <button
                                                    type="button"
                                                    className="confirm-dependent-chip"
                                                    key={name}
                                                    onClick={() => {
                                                        closeUninstallLogs();
                                                        void handleSelectDependency(name);
                                                    }}
                                                >
                                                    {name}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                <button type="button" className="log-dialog-btn" onClick={retryUninstall}>
                                    {t("brewLocation.retry")}
                                </button>
                            </>
                        )}
                    </LogDialog>
                    <LogDialog
                        open={untapLogs !== null}
                        title={
                            selectedRepository
                                ? t("dialogs.untapLogs", { name: selectedRepository.name })
                                : t("dialogs.untapLogs")
                        }
                        log={untapLogs}
                        isRunning={untapStatus === undefined}
                        status={untapStatus}
                        clickablePackages={untapLogPackages}
                        onPackageClick={handleUntapPackageClick}
                        onClose={closeUntapLogs}
                        destructiveAction={
                            untapStatus === "failed" && untapLogPackages.length > 0
                                ? { label: t("buttons.forceUntap"), onClick: handleForceUntap }
                                : undefined
                        }
                    >
                        {untapStatus === "failed" && untapLogPackages.length > 0 && (
                            <p className="log-dialog-hint">{t("dialogs.untapBlockedHint")}</p>
                        )}
                    </LogDialog>
                    <LogDialog
                        open={tapLogs !== null}
                        title={
                            tappingRepository ? t("dialogs.tapLogs", { name: tappingRepository }) : t("dialogs.tapLogs")
                        }
                        log={tapLogs}
                        isRunning={tapStatus === undefined}
                        status={tapStatus}
                        onClose={closeTapLogs}
                    />
                    <TapInputDialog open={showTapInput} onConfirm={handleTapConfirmed} onCancel={closeTapInput} />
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
                            handleSelectDependency(dependencyName);
                        }}
                        onClose={closePackageInfo}
                    />
                    <LogDialog
                        open={infoRepository !== null}
                        title={t("dialogs.repositoryInfo", { name: infoRepository?.name || "" })}
                        log={repositoryInfoLogs}
                        status={null}
                        onClose={closeRepositoryInfo}
                        isRunning={isRepositoryInfoRunning}
                    />
                    <LogDialog
                        open={serviceActionLogs !== null}
                        title={
                            selectedService
                                ? t("dialogs.serviceActionLogs", { name: selectedService.name })
                                : t("dialogs.serviceActionLogs")
                        }
                        log={serviceActionLogs}
                        isRunning={isServiceActionRunning}
                        status={serviceActionStatus}
                        onClose={closeServiceActionLogs}
                    />
                    <LogDialog
                        open={showServiceInfo}
                        title={t("dialogs.serviceInfo", { name: selectedService?.name || "" })}
                        log={serviceInfoLogs}
                        status={null}
                        onClose={closeServiceInfo}
                        isRunning={false}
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
                        isOpen={sponsorPrompt.isPending && !showAnnouncement && !otherDialogOpen && updateLogs === null}
                        updatedCount={sponsorPrompt.updatedCount}
                        onClose={sponsorPrompt.dismiss}
                    />
                    <ShortcutsDialog open={showShortcuts} onClose={closeShortcuts} />
                    <Toaster
                        position="bottom-center"
                        reverseOrder={false}
                        gutter={8}
                        containerStyle={{
                            bottom: 16,
                            left: 16,
                            right: 16,
                        }}
                        toastOptions={{
                            duration: 4000,
                            style: {
                                background: "var(--toast-bg)",
                                color: "var(--toast-text)",
                                border: "1px solid var(--glass-border-strong)",
                                borderRadius: "12px",
                                backdropFilter: "blur(12px)",
                                WebkitBackdropFilter: "blur(12px)",
                                boxShadow: "var(--glass-shadow-strong)",
                            },
                            success: {
                                iconTheme: {
                                    primary: "var(--success)",
                                    secondary: "var(--toast-bg)",
                                },
                            },
                            error: {
                                duration: 6000,
                                iconTheme: {
                                    primary: "var(--error-color)",
                                    secondary: "var(--toast-bg)",
                                },
                            },
                        }}
                    />
                </main>
            </div>
        </div>
    );
};

export default WailBrewApp;
