import { System, Window } from "@wailsio/runtime";
import {
    AlertTriangle,
    CheckSquare,
    CircleArrowUp,
    PartyPopper,
    Pin,
    RefreshCw,
    Sparkles,
    Star,
    X,
} from "lucide-react";
import type React from "react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import toast, { Toaster } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import {
    AdoptBrewCask,
    CanModifyApp,
    CheckBrewLocation,
    CheckForUpdates,
    CheckHomebrewUpdate,
    ClearBrewCache,
    CreateSnapshot,
    DeleteSnapshot,
    ExecuteBrewDoctorCommand,
    GetAdoptableApps,
    GetAllBrewCasks,
    GetAllBrewPackages,
    GetAppVersion,
    GetAutoCleanupAfterUpgrade,
    GetBrewCaskSizes,
    GetBrewCasks,
    GetBrewCleanupDryRun,
    GetBrewLeaves,
    GetBrewPackageInfo,
    GetBrewPackageInfoAsJson,
    GetBrewPackageSizes,
    GetBrewPackages,
    GetBrewServiceInfo,
    GetBrewServicePid,
    GetBrewServices,
    GetBrewTapInfo,
    GetBrewUpdatablePackages,
    GetBrewUpdatablePackagesWithUpdate,
    GetBrewVulnerabilities,
    GetDeprecatedFormulae,
    GetFavorites,
    GetHomebrewVersion,
    GetInstalledDependents,
    GetInstalledStateFingerprint,
    GetLandingTab,
    GetOutdatedCounts,
    GetOutdatedFlag,
    GetSessionLogEntries,
    GetSortFavoritesToTop,
    GetStartupDataWithUpdate,
    GetUninstallCaskWithZap,
    ImportBrewfile,
    InstallBrewPackage,
    ListSnapshots,
    OpenAppManagementSettings,
    PinBrewPackage,
    PreviewBrewfile,
    RemoveBrewPackage,
    RestartBrewService,
    RestoreSnapshot,
    RevealSnapshot,
    RunBrewAutoremove,
    RunBrewAutoremoveDryRun,
    RunBrewCleanup,
    RunBrewCleanupDryRun,
    RunBrewDoctor,
    RunBrewService,
    SaveWindowGeometry,
    SelectBrewfile,
    SetBrewPath,
    SetDockBadgeCount,
    SetDockBadgeCountSync,
    SetLanguage,
    SetOutdatedFlag,
    SetUninstallCaskWithZap,
    StartBrewService,
    StopBrewService,
    TakePendingDeepLink,
    TapBrewRepository,
    ToggleFavorite,
    TrustBrewTap,
    UnpinBrewPackage,
    UntapBrewRepository,
    UpdateAllBrewPackages,
    UpdateBrewPackage,
    UpdateHomebrew,
    UpdateSelectedBrewPackages,
} from "../bindings/WailBrew/app";
import type * as main from "../bindings/WailBrew/models";
import { useDebouncedValue } from "./hooks/useDebouncedValue";
import { useHideableOperation } from "./hooks/useHideableOperation";
import { useSponsorPrompt } from "./hooks/useSponsorPrompt";
import { useXcodeLicenseError } from "./hooks/useXcodeLicenseError";
import { onEvent } from "./utils/events";
import {
    carryOverSizes,
    installedCaskEntries,
    installedFormulaEntries,
    markInstalled,
    packageDetails,
    packageTarget,
    updatablePackageEntries,
} from "./utils/packages";
import { annotatePackage, openVulnerabilities } from "./utils/vulnerabilities";
import "./App.css";
import "./style.css";

import AboutDialog from "./components/AboutDialog";
import AdoptableAppsView from "./components/AdoptableAppsView";
import BrewfileImportDialog from "./components/BrewfileImportDialog";
import CleanupView from "./components/CleanupView";
import ConfirmDialog from "./components/ConfirmDialog";
import DoctorView from "./components/DoctorView";
import HeaderRow from "./components/HeaderRow";
import HomebrewView from "./components/HomebrewView";
import { LoadingTimer } from "./components/LoadingTimer";
import LogDialog from "./components/LogDialog";
import PackageInfo from "./components/PackageInfo";
import PackageInfoDialog from "./components/PackageInfoDialog";
import PackageTable from "./components/PackageTable";
import RepositoryInfo from "./components/RepositoryInfo";
import RepositoryTable from "./components/RepositoryTable";
import RestartDialog from "./components/RestartDialog";
import SecurityView from "./components/SecurityView";
import ServiceInfo from "./components/ServiceInfo";
import ServicesTable, { type ServiceEntry } from "./components/ServicesTable";
import SettingsView from "./components/SettingsView";
import ShortcutsDialog from "./components/ShortcutsDialog";
import Sidebar from "./components/Sidebar";
import SnapshotNameDialog from "./components/SnapshotNameDialog";
import SnapshotsView from "./components/SnapshotsView";
import SponsorDialog from "./components/SponsorDialog";
import TapInputDialog from "./components/TapInputDialog";
import TitleBar from "./components/TitleBar";
import TrendingView from "./components/TrendingView";
import UpdateDialog from "./components/UpdateDialog";
import XcodeLicenseBanner from "./components/XcodeLicenseBanner";
import { mapToSupportedLanguage } from "./i18n/languageUtils";
import type {
    AdoptableApp,
    AdoptCandidate,
    AdoptScanResult,
    PackageDetails,
    PackageEntry,
    RepositoryEntry,
    SnapshotEntry,
    View,
    VulnerabilityReport,
} from "./types";
import { displayCaskVersion } from "./utils/adopt";
import { type BrewfilePreview, brewfileName } from "./utils/brewfile";
import { type DeepLink, resolveDeepLinkPackage } from "./utils/deepLink";
import { installedNameSet } from "./utils/trending";
import { isXcodeLicenseError } from "./utils/xcodeLicense";

// recharts is large and only the dashboard needs it, so it loads on demand.
const DashboardView = lazy(() => import("./components/DashboardView"));

const WailBrewApp = () => {
    const { t, i18n } = useTranslation();
    const [packages, setPackages] = useState<PackageEntry[]>([]);
    const [casks, setCasks] = useState<PackageEntry[]>([]);
    const [updatablePackages, setUpdatablePackages] = useState<PackageEntry[]>([]);
    const [outdatedMode, setOutdatedMode] = useState<"none" | "greedy" | "greedy-auto-updates">("greedy-auto-updates");
    const [outdatedCounts, setOutdatedCounts] = useState<Record<string, number | undefined>>({});
    const [switchingOutdatedMode, setSwitchingOutdatedMode] = useState(false);
    const [allPackages, setAllPackages] = useState<PackageEntry[]>([]);
    const [allPackagesLoaded, setAllPackagesLoaded] = useState<boolean>(false);
    const [loadingAllPackages, setLoadingAllPackages] = useState<boolean>(false);
    const [allCasksAll, setAllCasksAll] = useState<PackageEntry[]>([]);
    const [allCasksLoaded, setAllCasksLoaded] = useState<boolean>(false);
    const [loadingAllCasks, setLoadingAllCasks] = useState<boolean>(false);
    const [leavesPackages, setLeavesPackages] = useState<PackageEntry[]>([]);
    const [repositories, setRepositories] = useState<RepositoryEntry[]>([]);
    const [services, setServices] = useState<ServiceEntry[]>([]);
    const [servicesLoaded, setServicesLoaded] = useState<boolean>(false);
    const [loadingServices, setLoadingServices] = useState<boolean>(false);
    const [selectedService, setSelectedService] = useState<ServiceEntry | null>(null);
    const [serviceActionLogs, setServiceActionLogs] = useState<string | null>(null);
    const [isServiceActionRunning, setIsServiceActionRunning] = useState<boolean>(false);
    const [serviceInfoLogs, setServiceInfoLogs] = useState<string | null>(null);
    const [showServiceInfo, setShowServiceInfo] = useState<boolean>(false);
    const [snapshots, setSnapshots] = useState<SnapshotEntry[]>([]);
    const [snapshotsLoaded, setSnapshotsLoaded] = useState<boolean>(false);
    const [loadingSnapshots, setLoadingSnapshots] = useState<boolean>(false);
    const [creatingSnapshot, setCreatingSnapshot] = useState<boolean>(false);
    const [showSnapshotNameDialog, setShowSnapshotNameDialog] = useState<boolean>(false);
    const [snapshotToRestore, setSnapshotToRestore] = useState<SnapshotEntry | null>(null);
    const [snapshotToDelete, setSnapshotToDelete] = useState<SnapshotEntry | null>(null);
    const [restoreCleanup, setRestoreCleanup] = useState<boolean>(false);
    // Brewfile import: preview dialog, then live log (Snapshots view and Tools menu).
    const [brewfilePreview, setBrewfilePreview] = useState<BrewfilePreview | null>(null);
    const [brewfileCleanup, setBrewfileCleanup] = useState<boolean>(false);
    const [brewfileLogs, setBrewfileLogs] = useState<string | null>(null);
    const [brewfileLogTitle, setBrewfileLogTitle] = useState<string>("");
    const [brewfileLogOpen, setBrewfileLogOpen] = useState<boolean>(false);
    const [isBrewfileImportRunning, setIsBrewfileImportRunning] = useState<boolean>(false);
    const brewfileLogOpenRef = useRef(false);
    brewfileLogOpenRef.current = brewfileLogOpen;
    const [loading, setLoading] = useState<boolean>(true);
    const [pendingDeepLink, setPendingDeepLink] = useState<DeepLink | null>(null);
    const [error, setError] = useState<string>("");
    const { hasXcodeLicenseError, clearXcodeLicenseError } = useXcodeLicenseError();
    const [brewLocationSuggestion, setBrewLocationSuggestion] = useState<{ current: string; suggested: string } | null>(
        null,
    );
    const [switchingBrewPath, setSwitchingBrewPath] = useState<boolean>(false);
    const [view, setView] = useState<View>("installed");
    const [selectedPackage, setSelectedPackage] = useState<PackageEntry | null>(null);
    const [selectedRepository, setSelectedRepository] = useState<RepositoryEntry | null>(null);
    const [loadingDetailsFor, setLoadingDetailsFor] = useState<string | null>(null);
    const [packageCache, setPackageCache] = useState<Map<string, PackageDetails>>(new Map());
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [showConfirm, setShowConfirm] = useState<boolean>(false);
    const [uninstallDependents, setUninstallDependents] = useState<string[]>([]);
    const [uninstallIsCask, setUninstallIsCask] = useState<boolean>(false);
    const [zapUninstall, setZapUninstall] = useState<boolean>(false);
    const [showInstallConfirm, setShowInstallConfirm] = useState<boolean>(false);
    const [showUpdateConfirm, setShowUpdateConfirm] = useState<boolean>(false);
    const [showUpdateAllConfirm, setShowUpdateAllConfirm] = useState<boolean>(false);
    const [showUntapConfirm, setShowUntapConfirm] = useState<boolean>(false);
    const [showTapInput, setShowTapInput] = useState<boolean>(false);
    const [untapLogPackages, setUntapLogPackages] = useState<string[]>([]);
    const [updateLogs, setUpdateLogs] = useState<string | null>(null);
    const [isUpdateAllOperation, setIsUpdateAllOperation] = useState<boolean>(false);
    const [currentlyUpdatingPackage, setCurrentlyUpdatingPackage] = useState<string | null>(null);
    const [installLogs, setInstallLogs] = useState<string | null>(null);
    const [uninstallLogs, setUninstallLogs] = useState<string | null>(null);
    const [untapLogs, setUntapLogs] = useState<string | null>(null);
    const [tapLogs, setTapLogs] = useState<string | null>(null);
    const [tappingRepository, setTappingRepository] = useState<string | null>(null);
    // Homebrew 6 tap trust: when a tap/install is blocked because the tap is not
    // trusted, we prompt the user to trust it and then retry the original action.
    const [trustPrompt, setTrustPrompt] = useState<{ tap: string; retry: () => void | Promise<void> } | null>(null);
    const [infoLogs, setInfoLogs] = useState<string | null>(null);
    const [isInfoRunning, setIsInfoRunning] = useState<boolean>(false);
    const [repositoryInfoLogs, setRepositoryInfoLogs] = useState<string | null>(null);
    const [infoRepository, setInfoRepository] = useState<RepositoryEntry | null>(null);
    const [isRepositoryInfoRunning, setIsRepositoryInfoRunning] = useState<boolean>(false);
    const [showShortcuts, setShowShortcuts] = useState<boolean>(false);
    const [selectedPackages, setSelectedPackages] = useState<Set<string>>(new Set());
    const [showUpdateSelectedConfirm, setShowUpdateSelectedConfirm] = useState<boolean>(false);
    const [infoPackage, setInfoPackage] = useState<PackageEntry | null>(null);
    const [doctorLog, setDoctorLog] = useState<string>("");
    const [vulnerabilityReport, setVulnerabilityReport] = useState<VulnerabilityReport | null>(null);
    const [vulnerabilityError, setVulnerabilityError] = useState<string | null>(null);
    const [scanningVulnerabilities, setScanningVulnerabilities] = useState(false);
    const [adoptResult, setAdoptResult] = useState<AdoptScanResult | null>(null);
    const [adoptError, setAdoptError] = useState<string | null>(null);
    const [scanningAdoptable, setScanningAdoptable] = useState(false);
    const [adoptPrompt, setAdoptPrompt] = useState<{
        app: AdoptableApp;
        candidate: AdoptCandidate;
        replace: boolean;
    } | null>(null);
    const adoptScanRequestedRef = useRef(false);
    // Name of the app macOS' App Management protection blocked, if any.
    const [appManagementBlockedApp, setAppManagementBlockedApp] = useState<string | null>(null);
    const [runningDoctorCommand, setRunningDoctorCommand] = useState<string | null>(null);
    const [deprecatedFormulae, setDeprecatedFormulae] = useState<string[]>([]);
    const [selectedDeprecatedPackage, setSelectedDeprecatedPackage] = useState<PackageEntry | null>(null);
    const [updatableError, setUpdatableError] = useState<string>("");
    const [leavesError, setLeavesError] = useState<string>("");
    const [installedFilter, setInstalledFilter] = useState<"all" | "on_request" | "dependency">("all");
    const [updatableTypeFilter, setUpdatableTypeFilter] = useState<"all" | "formulae" | "casks">("all");
    const [favorites, setFavorites] = useState<Set<string>>(new Set());
    const [sortFavoritesToTop, setSortFavoritesToTop] = useState<boolean>(false);
    const [showFavoritesOnly, setShowFavoritesOnly] = useState<boolean>(false);
    const [showPinnedOnly, setShowPinnedOnly] = useState<boolean>(false);
    const [homebrewLog, setHomebrewLog] = useState<string>("");
    const [homebrewVersion, setHomebrewVersion] = useState<string>("");
    const [homebrewUpdateStatus, setHomebrewUpdateStatus] = useState<{
        isUpToDate: boolean | null;
        latestVersion: string | null;
    }>({ isUpToDate: null, latestVersion: null });
    const [isUpdateRunning, setIsUpdateRunning] = useState<boolean>(false);
    const [isInstallRunning, setIsInstallRunning] = useState<boolean>(false);
    const [isUninstallRunning, setIsUninstallRunning] = useState<boolean>(false);
    // Log dialog titles are fixed when an operation starts, so selecting another
    // package while it runs doesn't relabel the dialog.
    const [updateLogTitle, setUpdateLogTitle] = useState<string | null>(null);
    const [installLogTitle, setInstallLogTitle] = useState<string | null>(null);
    const [uninstallLogTitle, setUninstallLogTitle] = useState<string | null>(null);
    // Closing an operation's log dialog while it runs only hides it: the operation
    // keeps its listeners, logs and running state until brew is done, and the
    // title bar offers a way back to it (#542).
    const updateOp = useHideableOperation(isUpdateRunning, () => {
        setUpdateLogs(null);
        setUpdateLogTitle(null);
        setCurrentlyUpdatingPackage(null);
        setIsUpdateAllOperation(false);
    });
    const sponsorPrompt = useSponsorPrompt();
    const recordIfSucceeded = (finalMessage: string, count: number) => {
        if (finalMessage.startsWith("✅")) sponsorPrompt.recordUpdates(count);
    };
    const installOp = useHideableOperation(isInstallRunning, () => {
        setInstallLogs(null);
        setInstallLogTitle(null);
    });
    const uninstallOp = useHideableOperation(isUninstallRunning, () => {
        setUninstallLogs(null);
        setUninstallLogTitle(null);
    });
    // Identifies the current install so a superseded one (e.g. replaced by the
    // retry after trusting a tap) can't mark the new one as finished.
    const installRunIdRef = useRef<number>(0);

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
    const [cleanupLog, setCleanupLog] = useState<string>("");
    const [cleanupEstimate, setCleanupEstimate] = useState<string>("");
    const [showAbout, setShowAbout] = useState<boolean>(false);
    const [showUpdate, setShowUpdate] = useState<boolean>(false);
    const [showRestart, setShowRestart] = useState<boolean>(false);
    const [showSessionLogs, setShowSessionLogs] = useState<boolean>(false);
    const [sessionLogs, setSessionLogs] = useState<string[]>([]);
    const [appVersion, setAppVersion] = useState<string>("0.5.0");
    const updateCheckDone = useRef<boolean>(false);
    const lastSyncedLanguage = useRef<string>("en");
    const isInitialLoad = useRef<boolean>(true);
    const startupDataPromise = useRef<ReturnType<typeof GetStartupDataWithUpdate> | null>(null);

    // Fingerprint of the installed Homebrew state that the lists on screen
    // reflect. When the window regains focus and the fingerprint differs,
    // something changed outside WailBrew (e.g. brew in a terminal) and the
    // installed lists are reloaded quietly.
    const installedFingerprint = useRef<string | null>(null);
    const installedSyncRunning = useRef<boolean>(false);

    // Loading timer for development (DEV only — isolated to LoadingTimer component)
    const [loadingStartTime, setLoadingStartTime] = useState<number | null>(null);

    // Background update checking state
    const [isBackgroundCheckRunning, setIsBackgroundCheckRunning] = useState<boolean>(false);
    const backgroundCheckRunning = useRef<boolean>(false);
    const lastKnownOutdatedCount = useRef<number>(0);
    const backgroundCheckInterval = useRef<ReturnType<typeof setInterval> | null>(null);
    const nextCheckTime = useRef<number>(Date.now() + 15 * 60 * 1000); // 15 minutes from now

    // Track update event listeners for cleanup (prevents duplicate listeners bug)
    const updateListenersRef = useRef<{ progress: (() => void) | null; complete: (() => void) | null }>({
        progress: null,
        complete: null,
    });

    // Track info request to prevent reopening dialog after close
    const infoRequestIdRef = useRef<number>(0);
    const repositoryInfoRequestIdRef = useRef<number>(0);

    // Sidebar resize state
    const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
        const saved = localStorage.getItem("sidebarWidth");
        return saved ? parseInt(saved, 10) : 220;
    });
    const [isResizing, setIsResizing] = useState<boolean>(false);
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
        return localStorage.getItem("sidebarCollapsed") === "true";
    });

    const toggleSidebarCollapsed = () => {
        setIsSidebarCollapsed((prev) => {
            const next = !prev;
            localStorage.setItem("sidebarCollapsed", next.toString());
            return next;
        });
    };

    // macOS uses an inset, transparent title bar so the sidebar's collapse
    // toggle can sit next to the traffic lights; other platforms keep their
    // normal title bar and don't need the extra top clearance.
    const [isMacInsetTitleBar, setIsMacInsetTitleBar] = useState(false);
    useEffect(() => {
        System.Environment()
            .then((env) => {
                if (env.OS === "darwin") setIsMacInsetTitleBar(true);
            })
            .catch(() => {});
    }, []);
    const sidebarRef = useRef<HTMLElement>(null);

    const openSessionLogs = async () => {
        try {
            const logs = await GetSessionLogEntries();
            setSessionLogs(logs || []);
            setShowSessionLogs(true);
        } catch (error) {
            console.error("Failed to get session logs:", error);
            setSessionLogs(["Failed to load session logs."]);
            setShowSessionLogs(true);
        }
    };

    const customToastStyle = {
        background: "transparent",
        border: "none",
        boxShadow: "none",
        padding: 0,
    } as const;

    useEffect(() => {
        GetLandingTab()
            .then((tab) => {
                if (tab) setView(tab as typeof view);
            })
            .catch(() => {});
    }, []);

    useEffect(() => {
        GetFavorites()
            .then((names) => setFavorites(new Set(names)))
            .catch(() => {});
        GetSortFavoritesToTop()
            .then(setSortFavoritesToTop)
            .catch(() => {});
    }, []);

    const handleToggleFavorite = async (pkg: PackageEntry) => {
        try {
            await ToggleFavorite(pkg.name);
            setFavorites((prev) => {
                const next = new Set(prev);
                if (next.has(pkg.name)) {
                    next.delete(pkg.name);
                } else {
                    next.add(pkg.name);
                }
                return next;
            });
        } catch (error) {
            console.error("Failed to toggle favorite:", error);
            toast.error(String(error));
        }
    };

    const handleTogglePin = async (pkg: PackageEntry) => {
        const nextPinned = !pkg.isPinned;
        try {
            // Pin/Unpin return a result message rather than throwing, matching the
            // other brew-action bindings (Install/Update/Remove), so failures must
            // be detected from the message text instead of a rejected promise.
            const message = nextPinned
                ? await PinBrewPackage(packageTarget(pkg))
                : await UnpinBrewPackage(packageTarget(pkg));
            if (message.includes("❌")) {
                toast.error(message);
                return;
            }
            const applyPinned = (list: PackageEntry[]) =>
                list.map((p) => (p.name === pkg.name ? { ...p, isPinned: nextPinned } : p));
            setPackages(applyPinned);
            setCasks(applyPinned);
            // Pinning is the mechanism that hides a package from the Updatable view
            // (mirrors brew itself), so drop it immediately for responsive feedback.
            if (nextPinned) {
                setUpdatablePackages((prev) => prev.filter((p) => p.name !== pkg.name));
            }
        } catch (error) {
            console.error("Failed to toggle pin:", error);
            toast.error(String(error));
        }
    };

    // Persist window geometry on resize/move so it survives force-quits and
    // crashes (where the Go shutdown hook may not run). Debounced to avoid
    // flooding the config writer during a drag.
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const persist = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(async () => {
                try {
                    const [size, pos, maximised] = await Promise.all([
                        Window.Size(),
                        Window.Position(),
                        Window.IsMaximised(),
                    ]);
                    await SaveWindowGeometry(size.width, size.height, pos.x, pos.y, maximised);
                } catch (err) {
                    console.error("Failed to persist window geometry:", err);
                }
            }, 500);
        };
        window.addEventListener("resize", persist);
        return () => {
            window.removeEventListener("resize", persist);
            if (timer) clearTimeout(timer);
        };
    }, []);

    useEffect(() => {
        // Get app version from backend
        GetAppVersion()
            .then((version) => {
                setAppVersion(version);
            })
            .catch((err) => {
                console.error("Failed to get app version:", err);
            });

        setLoading(true);
        // Start loading timer (DEV only)
        setLoadingStartTime(Date.now());

        // Use single optimized startup call with database update for fresh outdated packages
        // Database update runs in parallel with other fetches to minimize startup time
        // React Strict Mode re-runs effects in development. Reuse the same
        // request so the second setup subscribes to the existing startup work
        // instead of launching another complete set of Homebrew commands.
        startupDataPromise.current ??= GetStartupDataWithUpdate();
        rememberInstalledState();
        let cancelled = false;

        startupDataPromise.current
            .then((startupData) => {
                if (cancelled) return;
                // Check after startup's Homebrew database refresh. Checking on
                // mount can read the previous cask metadata and miss a newly
                // available WailBrew update until the next app launch.
                void refreshAppUpdateInfo();
                // Ensure all responses are arrays, default to empty arrays if null/undefined
                const safeInstalled = startupData?.packages || [];
                const safeInstalledCasks = startupData?.casks || [];
                const safeUpdatable = startupData?.updatable || [];
                const safeLeaves = startupData?.leaves || [];
                const safeRepos = startupData?.taps || [];

                // Check for errors in the responses
                if (safeInstalled.length === 1 && safeInstalled[0][0] === "Error") {
                    throw new Error(`${t("errors.failedInstalledPackages")}: ${safeInstalled[0][1]}`);
                }
                if (safeInstalledCasks.length === 1 && safeInstalledCasks[0][0] === "Error") {
                    throw new Error(`${t("errors.failedInstalledCasks")}: ${safeInstalledCasks[0][1]}`);
                }
                const updatableErrorMessage =
                    safeUpdatable.length === 1 && safeUpdatable[0][0] === "Error"
                        ? `${t("errors.failedUpdatablePackages")}: ${safeUpdatable[0][1]}`
                        : "";
                const leavesErrorMessage =
                    safeLeaves.length === 1 && safeLeaves[0]?.startsWith("Error: ")
                        ? `${t("errors.failedLeaves")}: ${safeLeaves[0]}`
                        : "";
                if (safeRepos.length === 1 && safeRepos[0][0] === "Error") {
                    throw new Error(`${t("errors.failedRepositories")}: ${safeRepos[0][1]}`);
                }

                const installedFormatted = installedFormulaEntries(safeInstalled);
                const casksFormatted = installedCaskEntries(safeInstalledCasks);
                const updatableFormatted = updatableErrorMessage ? [] : updatablePackageEntries(safeUpdatable);
                // Format leaves packages with their versions and sizes from installed packages
                const installedMap = new Map(
                    installedFormatted.map((pkg) => [
                        pkg.name,
                        { installedVersion: pkg.installedVersion, size: pkg.size },
                    ]),
                );
                const leavesFormatted = leavesErrorMessage
                    ? []
                    : safeLeaves.map((name) => {
                          const data = installedMap.get(name);
                          return {
                              name,
                              installedVersion: data?.installedVersion || t("common.notAvailable"),
                              size: data?.size,
                              isInstalled: true,
                          };
                      });

                // Format repositories
                const reposFormatted = safeRepos.map(([name, status, trusted]) => ({
                    name,
                    status,
                    desc: t("common.notAvailable"),
                    trusted: trusted === "true" ? true : trusted === "false" ? false : undefined,
                }));

                setPackages(installedFormatted);
                setCasks(casksFormatted);
                setUpdatablePackages(updatableFormatted);
                setUpdatableError(updatableErrorMessage);
                setLeavesError(leavesErrorMessage);
                setLeavesPackages(leavesFormatted);
                setRepositories(reposFormatted);
                // Note: allPackages are loaded lazily when user switches to "all" view

                // If nothing is installed, verify brew isn't actually somewhere else
                if (installedFormatted.length === 0 && casksFormatted.length === 0) {
                    checkBrewLocation();
                } else {
                    setBrewLocationSuggestion(null);
                }

                setLoading(false);

                // Keep timer visible for 5 seconds after loading completes
                setTimeout(() => {
                    setLoadingStartTime(null);
                }, 5000);

                // Initialize last known outdated count
                lastKnownOutdatedCount.current = updatableFormatted.length;

                // Mark initial load as complete after a short delay to allow backend events to fire
                setTimeout(() => {
                    isInitialLoad.current = false;
                }, 3000);

                // Lazy load sizes in the background
                if (installedFormatted.length > 0) {
                    const packageNames = installedFormatted.map((pkg) => pkg.name);
                    GetBrewPackageSizes(packageNames)
                        .then((sizes: Record<string, string | undefined>) => {
                            setPackages((prevPackages) =>
                                prevPackages.map((pkg) => ({
                                    ...pkg,
                                    size: sizes[pkg.name] || pkg.size || "",
                                })),
                            );
                            // Update leaves packages if they include this package
                            setLeavesPackages((prevLeaves) =>
                                prevLeaves.map((pkg) => {
                                    if (sizes[pkg.name]) {
                                        return { ...pkg, size: sizes[pkg.name] };
                                    }
                                    return pkg;
                                }),
                            );
                        })
                        .catch((err: unknown) => {
                            console.error("Error loading package sizes:", err);
                        });
                }

                if (casksFormatted.length > 0) {
                    const caskNames = casksFormatted.map((cask) => cask.name);
                    GetBrewCaskSizes(caskNames)
                        .then((sizes: Record<string, string | undefined>) => {
                            setCasks((prevCasks) =>
                                prevCasks.map((cask) => ({
                                    ...cask,
                                    size: sizes[cask.name] || cask.size || "",
                                })),
                            );
                        })
                        .catch((err: unknown) => {
                            console.error("Error loading cask sizes:", err);
                        });
                }
            })
            .catch((err) => {
                if (cancelled) return;
                console.error("Error loading packages:", err);
                // Set empty arrays for all package types to show empty tables instead of crashing
                setPackages([]);
                setUpdatablePackages([]);
                setAllPackages([]);
                setLeavesPackages([]);
                setRepositories([]);

                let errorMessage = `${t("errors.loadingFormulas")}: ${err.message || err}`;

                // Provide helpful error message for common issues on fresh installations
                if (errorMessage.includes("validation failed") || errorMessage.includes("not found")) {
                    errorMessage +=
                        "\n\n💡 This commonly happens on fresh Homebrew installations. Please:\n" +
                        "• Make sure Homebrew is properly installed\n" +
                        "• Try running 'brew doctor' in Terminal to check for issues\n" +
                        "• Wait a few minutes for Homebrew to finish setting up, then refresh\n" +
                        "• On first use, Homebrew may need to download formula data which can take time";
                }

                setError(errorMessage);

                // Brew validation failed — check whether it lives elsewhere
                checkBrewLocation();

                setLoading(false);

                // Keep timer visible for 5 seconds after error
                setTimeout(() => {
                    setLoadingStartTime(null);
                }, 5000);
            })
            .finally(() => {
                if (!cancelled && backgroundCheckInterval.current === null) {
                    startBackgroundUpdateCheck();
                }
            });

        // Cleanup on unmount
        return () => {
            cancelled = true;
            if (backgroundCheckInterval.current) {
                clearInterval(backgroundCheckInterval.current);
                backgroundCheckInterval.current = null;
            }
        };
    }, []);

    useEffect(() => {
        const normalizedLanguage = mapToSupportedLanguage(i18n.resolvedLanguage ?? i18n.language);
        if (lastSyncedLanguage.current === normalizedLanguage) {
            return;
        }

        let cancelled = false;
        const syncLanguage = async () => {
            try {
                await SetLanguage(normalizedLanguage);
                if (!cancelled) {
                    lastSyncedLanguage.current = normalizedLanguage;
                }
            } catch (err) {
                console.error("Failed to sync backend language:", err);
            }
        };

        void syncLanguage();
        return () => {
            cancelled = true;
        };
    }, [i18n.language, i18n.resolvedLanguage]);

    // Load all packages when user switches to "all" view.
    // Wait for the initial startup (which runs brew update) to complete before
    // calling brew formulae - otherwise the API cache may not be populated yet
    // on a fresh Homebrew installation, resulting in an empty package list.
    useEffect(() => {
        if (view === "all" && !loading && !allPackagesLoaded && !loadingAllPackages) {
            loadAllPackages();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view, loading, allPackagesLoaded, loadingAllPackages]);

    // Load services when user switches to "services" view.
    useEffect(() => {
        if (view === "services" && !loading && !servicesLoaded && !loadingServices) {
            loadServices();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view, loading, servicesLoaded, loadingServices]);

    // Load Brewfile snapshots when user switches to "snapshots" view.
    useEffect(() => {
        if (view === "snapshots" && !loading && !snapshotsLoaded && !loadingSnapshots) {
            loadSnapshots();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view, loading, snapshotsLoaded, loadingSnapshots]);

    // Apply pending dependency selection once allPackages has finished loading
    useEffect(() => {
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
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allPackagesLoaded, allPackages]);

    // Load all casks when user switches to "allCasks" view.
    // Same guard as above: wait for initial startup to finish first.
    useEffect(() => {
        if (view === "allCasks" && !loading && !allCasksLoaded && !loadingAllCasks) {
            loadAllCasks();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view, loading, allCasksLoaded, loadingAllCasks]);

    // Update Dock badge when updatable packages count changes
    useEffect(() => {
        const updateBadge = async () => {
            const count = updatablePackages.length;
            console.log(`[WailBrew] Updating dock badge to: ${count}`);

            try {
                // Try async version first
                await SetDockBadgeCount(count);
                console.log(`[WailBrew] Dock badge set successfully (async)`);
            } catch (err) {
                console.error("[WailBrew] Failed to update dock badge (async):", err);

                // Try sync version as fallback
                try {
                    await SetDockBadgeCountSync(count);
                    console.log(`[WailBrew] Dock badge set successfully (sync fallback)`);
                } catch (error_) {
                    console.error("[WailBrew] Failed to update dock badge (sync):", error_);
                }
            }
        };

        updateBadge();
    }, [updatablePackages.length]);

    // Background update checking function
    const performBackgroundUpdateCheck = async () => {
        if (backgroundCheckRunning.current) return;

        backgroundCheckRunning.current = true;
        setIsBackgroundCheckRunning(true);
        try {
            // Use the "with update" version to ensure fresh data for background checks
            const updatable = await GetBrewUpdatablePackagesWithUpdate();

            // Check for errors
            if (updatable.length === 1 && updatable[0][0] === "Error") {
                console.error("Background check failed:", updatable[0][1]);
                setUpdatableError(`${t("errors.failedUpdatablePackages")}: ${updatable[0][1]}`);
                return;
            }

            const currentCount = updatable.length;
            const previousCount = lastKnownOutdatedCount.current;
            const countChanged = currentCount !== previousCount;

            if (countChanged) {
                const formatted = updatablePackageEntries(updatable);
                setUpdatablePackages(formatted);
                setUpdatableError("");
            }

            // Show toast only when new outdated packages are discovered
            if (currentCount > previousCount) {
                const newPackagesCount = currentCount - previousCount;

                // Show toast notification
                toast(
                    (t_obj) => (
                        <div className="toast-notification">
                            <div className="toast-leading-icon">
                                <RefreshCw size={20} color="var(--accent)" />
                            </div>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontWeight: 600, marginBottom: "0.5rem" }}>
                                    {newPackagesCount === 1
                                        ? t("toast.newOutdatedPackages_one", { count: newPackagesCount })
                                        : t("toast.newOutdatedPackages_other", { count: newPackagesCount })}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setView("updatable");
                                        toast.dismiss(t_obj.id);
                                    }}
                                    className="toast-action-btn"
                                >
                                    {t("toast.viewOutdated")}
                                </button>
                            </div>
                            <button
                                type="button"
                                onClick={() => toast.dismiss(t_obj.id)}
                                className="toast-dismiss-btn"
                                title={t("common.dismiss")}
                                aria-label={t("common.dismiss")}
                            >
                                <X size={18} />
                            </button>
                        </div>
                    ),
                    {
                        id: "startup-outdated-discovered",
                        duration: 8000,
                        position: "bottom-center",
                        style: customToastStyle,
                    },
                );
            }

            // Update last known count
            lastKnownOutdatedCount.current = currentCount;
        } catch (error) {
            console.error("Background update check error:", error);
        } finally {
            backgroundCheckRunning.current = false;
            setIsBackgroundCheckRunning(false);
            // The check ran `brew update`, so the wailbrew cask version is fresh too
            refreshAppUpdateInfo();
            // Update next check time
            nextCheckTime.current = Date.now() + 15 * 60 * 1000;
        }
    };

    // Start background update checking
    const startBackgroundUpdateCheck = () => {
        // Startup already refreshes the database and outdated list. The first
        // background refresh is therefore due after the normal 15-minute interval.
        backgroundCheckInterval.current = setInterval(
            () => {
                performBackgroundUpdateCheck();
            },
            15 * 60 * 1000,
        ); // 15 minutes
    };

    // Get seconds until next background check (computed on demand, no re-renders)
    const getSecondsUntilNextCheck = (): number => {
        const timeRemaining = Math.max(0, nextCheckTime.current - Date.now());
        return Math.floor(timeRemaining / 1000);
    };

    // Check if WailBrew itself is outdated by looking at the updatable packages list.
    // This runs reactively once updatablePackages are loaded, avoiding a separate backend call.
    useEffect(() => {
        if (updateCheckDone.current || (updatablePackages.length === 0 && loading)) return;
        updateCheckDone.current = true;

        const wailbrewPackage = updatablePackages.find((pkg) => pkg.name.toLowerCase() === "wailbrew");

        if (wailbrewPackage) {
            toast.dismiss("startup-up-to-date");
            toast(
                (t_obj) => {
                    const handleOpenUpdateDialog = () => {
                        setShowUpdate(true);
                        toast.dismiss(t_obj.id);
                    };

                    return (
                        <div className="toast-notification">
                            <div className="toast-leading-icon">
                                <Sparkles size={20} color="#FFD700" />
                            </div>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontWeight: 600 }}>{t("toast.updateAvailable")}</div>
                                <div style={{ fontSize: "0.85rem", opacity: 0.8, marginBottom: "0.5rem" }}>
                                    {t("toast.versionReady", { version: wailbrewPackage.latestVersion })}
                                </div>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenUpdateDialog();
                                    }}
                                    style={{
                                        marginTop: "0.75rem",
                                        padding: "0.5rem 1rem",
                                        background: "rgba(80, 180, 255, 0.2)",
                                        border: "1px solid rgba(80, 180, 255, 0.4)",
                                        borderRadius: "6px",
                                        color: "var(--accent)",
                                        cursor: "pointer",
                                        fontSize: "0.85rem",
                                        fontWeight: 500,
                                        transition: "all 0.2s",
                                        width: "100%",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: "0.5rem",
                                    }}
                                    onMouseEnter={(e) => {
                                        e.currentTarget.style.background = "rgba(80, 180, 255, 0.3)";
                                        e.currentTarget.style.borderColor = "rgba(80, 180, 255, 0.6)";
                                    }}
                                    onMouseLeave={(e) => {
                                        e.currentTarget.style.background = "rgba(80, 180, 255, 0.2)";
                                        e.currentTarget.style.borderColor = "rgba(80, 180, 255, 0.4)";
                                    }}
                                >
                                    <CircleArrowUp size={16} />
                                    {t("updateDialog.updateNow")}
                                </button>
                            </div>
                            <button
                                type="button"
                                onClick={() => toast.dismiss(t_obj.id)}
                                style={{
                                    background: "transparent",
                                    border: "none",
                                    color: "rgba(255, 255, 255, 0.6)",
                                    cursor: "pointer",
                                    padding: "0.25rem",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    transition: "color 0.2s",
                                    flexShrink: 0,
                                }}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.color = "rgba(255, 255, 255, 1)";
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.color = "rgba(255, 255, 255, 0.6)";
                                }}
                                title={t("common.dismiss")}
                                aria-label={t("common.dismiss")}
                            >
                                <X size={18} />
                            </button>
                        </div>
                    );
                },
                {
                    id: "startup-wailbrew-update",
                    duration: 6000,
                    position: "bottom-center",
                    style: customToastStyle,
                },
            );
        } else {
            toast.dismiss("startup-wailbrew-update");
            toast(
                (t_obj) => (
                    <div className="toast-notification">
                        <div className="toast-leading-icon">
                            <CheckSquare size={20} color="#4CAF50" />
                        </div>
                        <span style={{ flex: 1 }}>{t("toast.upToDate")}</span>
                        <button
                            type="button"
                            onClick={() => toast.dismiss(t_obj.id)}
                            style={{
                                background: "transparent",
                                border: "none",
                                color: "rgba(255, 255, 255, 0.6)",
                                cursor: "pointer",
                                padding: "0.25rem",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                transition: "color 0.2s",
                                flexShrink: 0,
                                marginLeft: "auto",
                            }}
                            onMouseEnter={(e) => {
                                e.currentTarget.style.color = "rgba(255, 255, 255, 1)";
                            }}
                            onMouseLeave={(e) => {
                                e.currentTarget.style.color = "rgba(255, 255, 255, 0.6)";
                            }}
                            title={t("common.dismiss")}
                            aria-label={t("common.dismiss")}
                        >
                            <X size={18} />
                        </button>
                    </div>
                ),
                {
                    id: "startup-up-to-date",
                    duration: 4000,
                    position: "bottom-center",
                    style: customToastStyle,
                },
            );
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [updatablePackages, loading]);

    // Refs for PackageTable components to focus on Cmd+T
    const packageTableRef = useRef<import("./components/PackageTable").PackageTableRef | null>(null);

    // Pending dependency selection: set when allPackages isn't loaded yet
    const pendingDependencyRef = useRef<string | null>(null);

    // Global keyboard shortcuts
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            // Check for Cmd+Shift+S (Mac) or Ctrl+Shift+S (Windows/Linux) - Shortcuts
            if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key === "S") {
                event.preventDefault();
                setShowShortcuts((prev) => !prev);
            }
            // Check for Cmd+T (Mac) or Ctrl+T (Windows/Linux) - Focus table
            if ((event.metaKey || event.ctrlKey) && event.key === "t") {
                // Don't trigger if user is typing in an input field
                const target = event.target as HTMLElement;
                if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
                    return;
                }
                event.preventDefault();
                if (packageTableRef.current) {
                    packageTableRef.current.focus();
                }
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, []);

    useEffect(() => {
        const unlisten = onEvent("setView", (data: string) => {
            setView(data as View);
            clearSelection();
        });
        const unlistenRefresh = onEvent("refreshPackages", () => {
            window.location.reload();
        });
        const unlistenRefreshPackages = onEvent("refreshPackagesData", () => {
            handleRefreshPackages();
        });
        // Homebrew 5.1.15+: a list failed because a tap is not trusted. The
        // backend only emits this when `brew trust` actually exists, so the
        // prompt is never offered where it could not be carried out.
        const unlistenListTrust = onEvent("packageListTrustRequired", (payload: string) => {
            let tap = "";
            try {
                tap = (JSON.parse(payload) as { tap?: string }).tap || "";
            } catch {
                tap = "";
            }
            if (tap) {
                setTrustPrompt({
                    tap,
                    retry: () => handleRefreshPackages(),
                });
            }
        });
        const unlistenAbout = onEvent("showAbout", () => {
            setShowAbout(true);
        });
        const unlistenUpdate = onEvent("checkForUpdates", () => {
            setShowUpdate(true);
        });
        const unlistenWailbrewUpdated = onEvent("wailbrewUpdated", () => {
            setShowRestart(true);
        });
        const unlistenShortcuts = onEvent("showShortcuts", () => {
            setShowShortcuts((prev) => !prev);
        });
        const unlistenSessionLogs = onEvent("showSessionLogs", openSessionLogs);
        const unlistenSessionLogError = onEvent("sessionLogError", (entry: string) => {
            if (isXcodeLicenseError(entry)) return;
            toast(
                (t_obj) => (
                    <div className="toast-notification">
                        <div className="toast-leading-icon">
                            <AlertTriangle size={20} color="#ef5350" />
                        </div>
                        <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 600, marginBottom: "0.5rem" }}>{t("toast.sessionLogError")}</div>
                            <button
                                type="button"
                                onClick={() => {
                                    toast.dismiss(t_obj.id);
                                    openSessionLogs();
                                }}
                                className="toast-action-btn"
                            >
                                {t("toast.viewSessionLogs")}
                            </button>
                        </div>
                        <button
                            type="button"
                            onClick={() => toast.dismiss(t_obj.id)}
                            className="toast-dismiss-btn"
                            title={t("common.dismiss")}
                            aria-label={t("common.dismiss")}
                        >
                            <X size={18} />
                        </button>
                    </div>
                ),
                {
                    id: "session-log-error",
                    duration: 8000,
                    position: "bottom-center",
                    style: customToastStyle,
                },
            );
        });
        const unlistenNewPackages = onEvent("newPackagesDiscovered", (data: string) => {
            try {
                const packageInfo = JSON.parse(data);
                const { newFormulae = [], newCasks = [] } = packageInfo;
                const totalNew = newFormulae.length + newCasks.length;

                // Only show toast on initial app load, not on manual refresh
                if (totalNew > 0 && isInitialLoad.current) {
                    // Dismiss any existing new packages toast to prevent duplicates
                    toast.dismiss("newPackagesDiscovered");

                    const formulaeText =
                        newFormulae.length > 0
                            ? `${newFormulae.length} ${t("toast.newFormula", { count: newFormulae.length })}`
                            : "";
                    const casksText =
                        newCasks.length > 0
                            ? `${newCasks.length} ${t("toast.newCask", { count: newCasks.length })}`
                            : "";
                    const message = [formulaeText, casksText].filter(Boolean).join(t("toast.and"));

                    toast(
                        (t_obj) => (
                            <div className="toast-notification">
                                <div className="toast-leading-icon">
                                    <Sparkles size={20} color="#22C55E" />
                                </div>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 600, marginBottom: "0.5rem" }}>
                                        {t("toast.newPackagesDiscovered", { count: totalNew, message })}
                                    </div>
                                    {(newFormulae.length > 0 || newCasks.length > 0) && (
                                        <div
                                            style={{
                                                fontSize: "0.8rem",
                                                opacity: 0.9,
                                                marginBottom: "0.5rem",
                                                maxHeight: "100px",
                                                overflowY: "auto",
                                            }}
                                        >
                                            {newFormulae.length > 0 && (
                                                <div style={{ marginBottom: "0.25rem" }}>
                                                    <strong>{t("toast.newFormulaeLabel")}</strong>{" "}
                                                    {newFormulae.slice(0, 5).join(", ")}
                                                    {newFormulae.length > 5 &&
                                                        ` ${t("toast.andMore", { count: newFormulae.length - 5 })}`}
                                                </div>
                                            )}
                                            {newCasks.length > 0 && (
                                                <div>
                                                    <strong>{t("toast.newCasksLabel")}</strong>{" "}
                                                    {newCasks.slice(0, 5).join(", ")}
                                                    {newCasks.length > 5 &&
                                                        ` ${t("toast.andMore", { count: newCasks.length - 5 })}`}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setView("all");
                                            toast.dismiss(t_obj.id);
                                        }}
                                        style={{
                                            padding: "0.5rem 1rem",
                                            background: "rgba(34, 197, 94, 0.8)",
                                            border: "none",
                                            borderRadius: "6px",
                                            color: "#fff",
                                            cursor: "pointer",
                                            fontSize: "0.875rem",
                                            fontWeight: 500,
                                            transition: "background 0.2s",
                                        }}
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.background = "rgba(34, 197, 94, 1)";
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.background = "rgba(34, 197, 94, 0.8)";
                                        }}
                                    >
                                        {t("toast.viewAllPackages")}
                                    </button>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => toast.dismiss(t_obj.id)}
                                    style={{
                                        background: "transparent",
                                        border: "none",
                                        color: "rgba(255, 255, 255, 0.6)",
                                        cursor: "pointer",
                                        padding: "0.25rem",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        transition: "color 0.2s",
                                        flexShrink: 0,
                                    }}
                                    onMouseEnter={(e) => {
                                        e.currentTarget.style.color = "rgba(255, 255, 255, 1)";
                                    }}
                                    onMouseLeave={(e) => {
                                        e.currentTarget.style.color = "rgba(255, 255, 255, 0.6)";
                                    }}
                                    title={t("common.dismiss")}
                                    aria-label={t("common.dismiss")}
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        ),
                        {
                            id: "newPackagesDiscovered",
                            duration: 10000,
                            position: "bottom-center",
                            style: customToastStyle,
                        },
                    );
                }
            } catch (error) {
                console.error("Failed to parse new packages data:", error);
            }
        });
        return () => {
            unlisten();
            unlistenRefresh();
            unlistenRefreshPackages();
            unlistenListTrust();
            unlistenAbout();
            unlistenUpdate();
            unlistenWailbrewUpdated();
            unlistenShortcuts();
            unlistenSessionLogs();
            unlistenSessionLogError();
            unlistenNewPackages();
        };
    }, []);

    // Clear search query when view changes
    useEffect(() => {
        setSearchQuery("");
    }, [view]);

    useEffect(() => {
        if (view !== "updatable") return;
        GetOutdatedFlag()
            .then((mode) => {
                if (mode === "none" || mode === "greedy" || mode === "greedy-auto-updates") {
                    setOutdatedMode(mode);
                }
            })
            .catch((error) => console.error("Failed to load outdated mode:", error));
    }, [view]);

    useEffect(() => {
        if (view !== "updatable" || loading) return;
        let cancelled = false;
        GetOutdatedCounts()
            .then((counts) => {
                if (!cancelled) setOutdatedCounts(counts);
            })
            .catch((error) => console.error("Failed to load outdated counts:", error));
        return () => {
            cancelled = true;
        };
    }, [view, loading, updatablePackages]);

    const switchOutdatedMode = async (mode: "none" | "greedy" | "greedy-auto-updates") => {
        if (mode === outdatedMode || switchingOutdatedMode) return;
        setSwitchingOutdatedMode(true);
        setUpdatableError("");
        try {
            await SetOutdatedFlag(mode);
            setOutdatedMode(mode);
            setSelectedPackages(new Set());
            setSelectedPackage(null);
            const rows = await GetBrewUpdatablePackages();
            if (rows.length === 1 && rows[0][0] === "Error") {
                setUpdatablePackages([]);
                setUpdatableError(`${t("errors.failedUpdatablePackages")}: ${rows[0][1]}`);
                return;
            }
            setUpdatablePackages(updatablePackageEntries(rows));
        } catch (error) {
            setUpdatableError(`${t("errors.failedUpdatablePackages")}: ${String(error)}`);
        } finally {
            setSwitchingOutdatedMode(false);
        }
    };

    // Check Homebrew version when homebrew view is opened
    useEffect(() => {
        if (view === "homebrew") {
            const checkVersion = async () => {
                try {
                    const version = await GetHomebrewVersion();
                    setHomebrewVersion(version);

                    // Check if update is available
                    const updateInfo = await CheckHomebrewUpdate();
                    if (updateInfo) {
                        setHomebrewUpdateStatus({
                            isUpToDate: updateInfo.isUpToDate as boolean,
                            latestVersion: updateInfo.latestVersion as string,
                        });
                        // Refresh version if it was updated
                        if (!updateInfo.isUpToDate) {
                            const newVersion = await GetHomebrewVersion();
                            setHomebrewVersion(newVersion);
                        }
                    }
                } catch (error) {
                    console.error("Failed to check Homebrew version:", error);
                    setHomebrewVersion("N/A");
                }
            };
            checkVersion();
        }
    }, [view, t]);

    // Sidebar resize handlers
    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (!isResizing) return;

            const newWidth = e.clientX;
            if (newWidth >= 180 && newWidth <= 400) {
                setSidebarWidth(newWidth);
            }
        };

        const handleMouseUp = () => {
            if (isResizing) {
                setIsResizing(false);
                localStorage.setItem("sidebarWidth", sidebarWidth.toString());
            }
        };

        if (isResizing) {
            document.addEventListener("mousemove", handleMouseMove);
            document.addEventListener("mouseup", handleMouseUp);
            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";
        }

        return () => {
            document.removeEventListener("mousemove", handleMouseMove);
            document.removeEventListener("mouseup", handleMouseUp);
            document.body.style.cursor = "";
            document.body.style.userSelect = "";
        };
    }, [isResizing, sidebarWidth]);

    const handleResizeStart = () => {
        setIsResizing(true);
    };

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
            .filter((pkg) => !showPinnedOnly || pkg.isPinned);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        installedFilteredPackages,
        updatableTypePackages,
        view,
        debouncedSearchQuery,
        favorites,
        showFavoritesOnly,
        showPinnedOnly,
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

    const filteredRepositories = activeRepositories.filter((repo) =>
        repo.name.toLowerCase().includes(searchQuery.toLowerCase()),
    );
    const filteredServices = services.filter((service) =>
        service.name.toLowerCase().includes(searchQuery.toLowerCase()),
    );
    const installedOnRequestCount = packages.filter((pkg) => pkg.installReason === "on_request").length;
    const installedDependencyCount = packages.filter((pkg) => pkg.installReason === "dependency").length;

    const handleSelect = async (pkg: PackageEntry) => {
        setSelectedPackage(pkg);
        setSelectedRepository(null);

        const target = packageTarget(pkg);
        const cached = packageCache.get(target);
        if (cached) {
            setSelectedPackage({ ...pkg, ...cached });
            return;
        }

        setLoadingDetailsFor(target);
        const info = await GetBrewPackageInfoAsJson(target);

        const details = packageDetails(info, t("common.notAvailable"));
        setPackageCache((prev) => new Map(prev).set(target, details));
        setSelectedPackage({ ...pkg, ...details });
        setLoadingDetailsFor(null);
    };

    const handleRepositorySelect = (repo: RepositoryEntry) => {
        setSelectedRepository(repo);
        setSelectedPackage(null);
    };

    const handleSelectDeprecatedFormula = async (formula: string) => {
        if (selectedDeprecatedPackage?.name === formula) {
            setSelectedDeprecatedPackage(null);
            return;
        }

        const knownPackage =
            packages.find((p) => p.name === formula) ||
            updatablePackages.find((p) => p.name === formula) ||
            leavesPackages.find((p) => p.name === formula) ||
            allPackages.find((p) => p.name === formula);

        const basePackage: PackageEntry = knownPackage || {
            name: formula,
            installedVersion: "",
            isInstalled: true,
            isCask: false,
        };

        const cached = packageCache.get(formula);
        if (cached) {
            setSelectedDeprecatedPackage({ ...basePackage, ...cached, isCask: false });
            return;
        }

        setSelectedDeprecatedPackage(basePackage);
        setLoadingDetailsFor(formula);

        try {
            const info = await GetBrewPackageInfoAsJson(formula);
            const details = packageDetails(info, t("common.notAvailable"));
            setPackageCache((prev) => new Map(prev).set(formula, details));
            setSelectedDeprecatedPackage({ ...basePackage, ...details, isCask: false });
        } finally {
            setLoadingDetailsFor(null);
        }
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

    const handleRemoveConfirmed = async () => {
        if (!selectedPackage) return;
        setShowConfirm(false);
        if (revealRunningUninstall()) return;
        const packageName = packageTarget(selectedPackage);
        const zap = uninstallIsCask && zapUninstall;
        setUninstallLogTitle(t("dialogs.uninstallLogs", { name: selectedPackage.name }));
        uninstallOp.setIsHidden(false);
        uninstallOp.resultRef.current = null;
        setUninstallLogs(t("dialogs.uninstalling", { name: packageName }));
        setIsUninstallRunning(true);

        // Set up event listeners for live progress
        const progressListener = onEvent("packageUninstallProgress", (progress: string) => {
            setUninstallLogs((prevLogs) => {
                if (!prevLogs) {
                    return `${t("dialogs.uninstallLogs", { name: packageName })}\n${progress}`;
                }
                return `${prevLogs}\n${progress}`;
            });
        });

        const completeListener = onEvent("packageUninstallComplete", async (finalMessage: string) => {
            uninstallOp.resultRef.current = finalMessage;
            // Unsubscribe first so nothing emitted during the refresh below lands here
            progressListener();
            completeListener();

            // Update the package list after successful uninstall
            await handleRefreshPackages();

            // Clear stale selection and cached details for the removed package
            setSelectedPackage((prev) => (prev && packageTarget(prev) === packageName ? null : prev));
            setSelectedDeprecatedPackage((prev) => (prev && packageTarget(prev) === packageName ? null : prev));
            setPackageCache((prev) => {
                if (!prev.has(packageName)) return prev;
                const next = new Map(prev);
                next.delete(packageName);
                return next;
            });
            setLoadingDetailsFor((prev) => (prev === packageName ? null : prev));

            // If we're on the doctor view, refresh deprecated formulae
            if (view === "doctor" && doctorLog) {
                const deprecated = await GetDeprecatedFormulae(doctorLog);
                setDeprecatedFormulae(deprecated || []);
            }

            setIsUninstallRunning(false);
        });

        // Start the uninstall process
        try {
            await RemoveBrewPackage(packageName, zap, uninstallIsCask);
        } catch (error) {
            const errorMsg = `❌ Operation failed: ${String(error)}`;
            uninstallOp.resultRef.current = errorMsg;
            setUninstallLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsUninstallRunning(false);
            progressListener();
            completeListener();
        }
    };

    const handleUntapPackageClick = async (packageName: string) => {
        // Close the log dialog
        setUntapLogs(null);
        setUntapLogPackages([]);

        // Navigate to the package in "installed" view
        setSearchQuery("");

        // Try to find the package in installed packages first
        let pkg = packages.find((p) => p.name === packageName);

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

        // Switch to "installed" view to show installed packages
        setView("installed");

        // Use setTimeout to ensure view renders and then select & scroll to package
        const target = pkg;
        setTimeout(async () => {
            await handleSelect(target);
        }, 200);
    };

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
    const revealRunningUpdate = () => revealIfRunning(isUpdateRunning, updateOp, "dialogs.updateAlreadyRunning");
    const revealRunningInstall = () => revealIfRunning(isInstallRunning, installOp, "dialogs.installAlreadyRunning");
    const revealRunningUninstall = () =>
        revealIfRunning(isUninstallRunning, uninstallOp, "dialogs.uninstallAlreadyRunning");

    const handleUpdate = (pkg: PackageEntry) => {
        if (revealRunningUpdate()) return;
        setSelectedPackage(pkg);
        setShowUpdateConfirm(true);
    };

    // Runs `brew cleanup` after an upgrade if the user enabled the setting,
    // appending its output to the current update log dialog.
    const runAutoCleanupIfEnabled = async () => {
        try {
            const enabled = await GetAutoCleanupAfterUpgrade();
            if (!enabled) return;

            setUpdateLogs((prev) => {
                const line = t("dialogs.autoCleanupRunning");
                return prev ? `${prev}\n\n${line}` : line;
            });

            const output = await RunBrewCleanup();
            setUpdateLogs((prev) => (prev ? `${prev}\n${output}` : output));
        } catch (error) {
            const errorMsg = `❌ ${t("dialogs.autoCleanupFailed")}: ${String(error)}`;
            setUpdateLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
        }
    };

    const handleUpdateConfirmed = async () => {
        if (!selectedPackage) return;
        setShowUpdateConfirm(false);
        await startPackageUpdate(selectedPackage);
    };

    // WailBrew's own entry in the outdated list, if any (carries the cask's full name)
    const wailbrewUpdate = updatablePackages.find((pkg) => pkg.name.toLowerCase() === "wailbrew");

    // "Update now" in the Update dialog: upgrade WailBrew through the regular
    // update flow; the backend then emits wailbrewUpdated, which offers a restart.
    const handleUpdateWailbrewNow = () => {
        setShowUpdate(false);
        startPackageUpdate(wailbrewUpdate ?? { name: "wailbrew", installedVersion: "", isCask: true });
    };

    const startPackageUpdate = async (pkg: PackageEntry) => {
        if (revealRunningUpdate()) return;
        const packageName = packageTarget(pkg);

        // Clean up any existing listeners first (prevents duplicate listeners bug)
        if (updateListenersRef.current.progress) updateListenersRef.current.progress();
        if (updateListenersRef.current.complete) updateListenersRef.current.complete();

        setIsUpdateAllOperation(false);
        setCurrentlyUpdatingPackage(null);
        setUpdateLogTitle(t("dialogs.updateLogs", { name: pkg.name }));
        updateOp.setIsHidden(false);
        updateOp.resultRef.current = null;
        setUpdateLogs(t("dialogs.updating", { name: packageName }));
        setIsUpdateRunning(true);

        // Set up event listeners for live progress
        const progressListener = onEvent("packageUpdateProgress", (progress: string) => {
            setUpdateLogs((prevLogs) => {
                if (!prevLogs) {
                    return `${t("dialogs.updateLogs", { name: packageName })}\n${progress}`;
                }
                return `${prevLogs}\n${progress}`;
            });
        });

        const completeListener = onEvent("packageUpdateComplete", async (finalMessage: string) => {
            updateOp.resultRef.current = finalMessage;
            recordIfSucceeded(finalMessage, 1);
            // Clear cache and update the package lists after successful update
            await ClearBrewCache();
            const [updated, installedCasks] = await Promise.all([GetBrewUpdatablePackages(), GetBrewCasks()]);
            const formatted = updatablePackageEntries(updated);
            setUpdatablePackages(formatted);

            if (!(installedCasks.length === 1 && installedCasks[0][0] === "Error")) {
                setCasks(installedCaskEntries(installedCasks));
            }

            await runAutoCleanupIfEnabled();

            setIsUpdateRunning(false);

            // Clean up event listeners
            updateListenersRef.current.progress?.();
            updateListenersRef.current.complete?.();
            updateListenersRef.current = { progress: null, complete: null };
        });

        // Store cleanup functions in ref for cleanup on dialog close
        updateListenersRef.current = { progress: progressListener, complete: completeListener };

        // Start the update process
        try {
            await UpdateBrewPackage(packageName, pkg.isCask ?? false);
        } catch (error) {
            const errorMsg = `❌ Operation failed: ${String(error)}`;
            updateOp.resultRef.current = errorMsg;
            setUpdateLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsUpdateRunning(false);
            updateListenersRef.current.progress?.();
            updateListenersRef.current.complete?.();
            updateListenersRef.current = { progress: null, complete: null };
        }
    };

    const handleUpdateAll = () => {
        if (revealRunningUpdate()) return;
        setShowUpdateAllConfirm(true);
    };

    const handleUpdateAllConfirmed = async () => {
        setShowUpdateAllConfirm(false);
        if (revealRunningUpdate()) return;
        const typeFilter = view === "updatable" ? updatableTypeFilter : "all";
        const outdatedCount = updatablePackages.filter(
            (pkg) => typeFilter === "all" || (typeFilter === "casks") === !!pkg.isCask,
        ).length;

        // Clean up any existing listeners first (prevents duplicate listeners bug)
        if (updateListenersRef.current.progress) updateListenersRef.current.progress();
        if (updateListenersRef.current.complete) updateListenersRef.current.complete();

        setIsUpdateAllOperation(true);
        setCurrentlyUpdatingPackage(null);
        setUpdateLogTitle(t("dialogs.updateAllLogs"));
        updateOp.setIsHidden(false);
        updateOp.resultRef.current = null;
        setUpdateLogs(t("dialogs.updatingAll"));
        setIsUpdateRunning(true);

        // Set up event listeners for live progress
        const progressListener = onEvent("packageUpdateProgress", (progress: string) => {
            // Parse the progress message to detect which package is being updated
            // Brew typically outputs lines like "==> Upgrading <package>" or "==> Downloading <package>"
            const upgradingRegex = /==> (?:Upgrading|Pouring|Installing|Downloading) ([^\s]+)/;
            const upgradingMatch = upgradingRegex.exec(progress);
            const packageNameWithVersion = upgradingMatch?.[1];
            if (packageNameWithVersion) {
                const packageName = packageNameWithVersion.split(/[@\s]/)[0]; // Remove version info if present
                setCurrentlyUpdatingPackage(packageName);
            }

            setUpdateLogs((prevLogs) => {
                if (!prevLogs) {
                    return `${t("dialogs.updateAllLogs")}\n${progress}`;
                }
                return `${prevLogs}\n${progress}`;
            });
        });

        const completeListener = onEvent("packageUpdateComplete", async (finalMessage: string) => {
            updateOp.resultRef.current = finalMessage;
            recordIfSucceeded(finalMessage, outdatedCount);
            // Update all package lists after successful update
            await handleRefreshPackages();
            await runAutoCleanupIfEnabled();
            setIsUpdateRunning(false);
            setCurrentlyUpdatingPackage(null);

            // Clean up event listeners
            updateListenersRef.current.progress?.();
            updateListenersRef.current.complete?.();
            updateListenersRef.current = { progress: null, complete: null };
        });

        // Store cleanup functions in ref for cleanup on dialog close
        updateListenersRef.current = { progress: progressListener, complete: completeListener };

        // Start the update all process
        try {
            await UpdateAllBrewPackages(
                view === "updatable" && updatableTypeFilter !== "all"
                    ? updatableTypeFilter === "casks"
                        ? "cask"
                        : "formula"
                    : "",
            );
        } catch (error) {
            const errorMsg = `❌ Operation failed: ${String(error)}`;
            updateOp.resultRef.current = errorMsg;
            setUpdateLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsUpdateRunning(false);
            setCurrentlyUpdatingPackage(null);
            updateListenersRef.current.progress?.();
            updateListenersRef.current.complete?.();
            updateListenersRef.current = { progress: null, complete: null };
        }
    };

    const handleShowInfoLogs = async (pkg: PackageEntry) => {
        if (!pkg) return;

        // Increment request ID to track this specific request
        const currentRequestId = ++infoRequestIdRef.current;

        setInfoPackage(pkg);
        setIsInfoRunning(true);
        setInfoLogs(t("dialogs.gettingInfo", { name: pkg.name }));

        try {
            const info = await GetBrewPackageInfo(packageTarget(pkg));
            // Only update if this request is still the current one (dialog wasn't closed)
            if (currentRequestId === infoRequestIdRef.current) {
                setInfoLogs(info);
                setIsInfoRunning(false);
            }
        } catch (error) {
            if (currentRequestId === infoRequestIdRef.current) {
                setInfoLogs(`❌ Failed to load package info: ${String(error)}`);
                setIsInfoRunning(false);
            }
        }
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

    const handleUpdateSelected = () => {
        if (selectedPackages.size === 0) return;
        if (revealRunningUpdate()) return;
        setShowUpdateSelectedConfirm(true);
    };

    const handleUpdateSelectedConfirmed = async () => {
        setShowUpdateSelectedConfirm(false);
        if (revealRunningUpdate()) return;

        // Clean up any existing listeners first (prevents duplicate listeners bug)
        if (updateListenersRef.current.progress) updateListenersRef.current.progress();
        if (updateListenersRef.current.complete) updateListenersRef.current.complete();

        setIsUpdateAllOperation(true);
        setCurrentlyUpdatingPackage(null);

        const packageNames = selectedTargets;
        setUpdateLogTitle(t("dialogs.updateSelectedLogs", { count: packageNames.length }));
        updateOp.setIsHidden(false);
        updateOp.resultRef.current = null;
        setUpdateLogs(t("dialogs.updatingSelected", { count: packageNames.length }));
        setIsUpdateRunning(true);

        // Set up event listeners for live progress
        const progressListener = onEvent("packageUpdateProgress", (progress: string) => {
            setUpdateLogs((prevLogs) => {
                if (!prevLogs) {
                    return progress;
                }
                return `${prevLogs}\n${progress}`;
            });
        });

        const completeListener = onEvent("packageUpdateComplete", async (finalMessage: string) => {
            updateOp.resultRef.current = finalMessage;
            recordIfSucceeded(finalMessage, packageNames.length);
            // Update the package list after successful update
            await handleRefreshPackages();

            await runAutoCleanupIfEnabled();

            setIsUpdateRunning(false);

            // Clear selections after successful update
            setSelectedPackages(new Set());

            // Clean up event listeners
            updateListenersRef.current.progress?.();
            updateListenersRef.current.complete?.();
            updateListenersRef.current = { progress: null, complete: null };
        });

        // Store cleanup functions in ref for cleanup on dialog close
        updateListenersRef.current = { progress: progressListener, complete: completeListener };

        // Start the update process for selected packages
        try {
            await UpdateSelectedBrewPackages(selectedFormulaTargets, selectedCaskTargets);
        } catch (error) {
            const errorMsg = `❌ Operation failed: ${String(error)}`;
            updateOp.resultRef.current = errorMsg;
            setUpdateLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsUpdateRunning(false);
            updateListenersRef.current.progress?.();
            updateListenersRef.current.complete?.();
            updateListenersRef.current = { progress: null, complete: null };
        }
    };

    // Helper for clearing selection and closing contextual dialogs
    const clearSelection = () => {
        setSelectedPackage(null);
        setSelectedRepository(null);
        setSelectedService(null);

        // Close contextual dialogs when navigating to a different view
        // Info logs are specific to a package in a view, so close them
        setInfoLogs(null);
        setInfoPackage(null);

        // Close confirmation dialogs as they're contextual to the current view
        setShowConfirm(false);
        setShowInstallConfirm(false);
        setShowUpdateConfirm(false);

        // Clear selected package set when changing views
        setSelectedPackages(new Set());
        setShowUpdateAllConfirm(false);

        // Note: We keep update/install/uninstall logs open if operations are running
        // as these are long-running operations that users may want to monitor
    };

    // Helper to determine the update log dialog title
    const getUpdateLogTitle = () => {
        if (isUpdateAllOperation && currentlyUpdatingPackage) {
            return t("dialogs.updateLogs", { name: currentlyUpdatingPackage });
        }
        return updateLogTitle ?? t("dialogs.updateAllLogs");
    };

    const handleUninstallPackage = async (pkg: PackageEntry) => {
        if (revealRunningUninstall()) return;
        setSelectedPackage(pkg);
        try {
            const dependents = await GetInstalledDependents(packageTarget(pkg));
            setUninstallDependents(dependents ?? []);
        } catch {
            setUninstallDependents([]);
        }

        // Installed casks carry no isCask flag, so fall back to the cask views
        const isCask = pkg.isCask ?? (view === "casks" || view === "allCasks");
        setUninstallIsCask(isCask);
        if (isCask) {
            try {
                setZapUninstall(await GetUninstallCaskWithZap());
            } catch {
                setZapUninstall(false);
            }
        }

        setShowConfirm(true);
    };

    const handleToggleZapUninstall = (checked: boolean) => {
        setZapUninstall(checked);
        SetUninstallCaskWithZap(checked).catch((err) => {
            console.error("Failed to persist zap uninstall setting:", err);
        });
    };

    const handleUntapRepository = (repo: RepositoryEntry) => {
        setSelectedRepository(repo);
        setShowUntapConfirm(true);
    };

    const handleTrustRepository = (repo: RepositoryEntry) => {
        setSelectedRepository(repo);
        setTrustPrompt({
            tap: repo.name,
            retry: () => handleRefreshPackages(),
        });
    };

    const handleUntapConfirmed = async () => {
        if (!selectedRepository) return;
        setShowUntapConfirm(false);
        setUntapLogs(t("dialogs.untapping", { name: selectedRepository.name }));

        // Use a ref to accumulate logs for error checking
        const logsRef = { current: t("dialogs.untapping", { name: selectedRepository.name }) };

        // Set up event listeners for live progress
        const progressListener = onEvent("repositoryUntapProgress", (progress: string) => {
            setUntapLogs((prevLogs) => {
                const newLogs = prevLogs
                    ? `${prevLogs}\n${progress}`
                    : `${t("dialogs.untapLogs", { name: selectedRepository.name })}\n${progress}`;
                logsRef.current = newLogs;
                return newLogs;
            });
        });

        const completeListener = onEvent("repositoryUntapComplete", async (finalMessage: string) => {
            // Get the final accumulated logs including the final message
            const allLogs = `${logsRef.current}\n${finalMessage}`;

            // Check if untap failed due to installed packages
            const isError = allLogs.includes("❌") || allLogs.includes("failed") || allLogs.includes("Error:");
            const hasInstalledPackages =
                allLogs.includes("contains the following installed") || allLogs.includes("installed formulae or casks");

            if (isError && hasInstalledPackages) {
                // Parse the error message to extract package names
                const packages: string[] = [];
                const lines = allLogs.split("\n");
                let inPackageList = false;

                for (const line of lines) {
                    const trimmed = line.trim();
                    // Look for the error message that indicates installed packages
                    if (trimmed.includes("contains the following installed")) {
                        inPackageList = true;
                        continue;
                    }
                    // Extract package names (they appear after the error message, usually indented or with warning icons)
                    if (inPackageList && trimmed.length > 0) {
                        // Remove emoji/icon prefixes and extract package name
                        const cleanName = trimmed
                            .replace(/^⚠️\s*/, "")
                            .replace(/^▲\s*/, "")
                            .replace(/^🗑️\s*/, "")
                            .replace(/^❌\s*/, "")
                            .trim();
                        // Skip if it's still an error message line
                        if (
                            !cleanName.includes("Error:") &&
                            !cleanName.includes("failed") &&
                            cleanName.length > 0 &&
                            !cleanName.includes("exit status") &&
                            !cleanName.includes("Refusing to untap") &&
                            !cleanName.includes("because it contains")
                        ) {
                            packages.push(cleanName);
                        }
                    }
                    // Stop if we hit the final error message
                    if (trimmed.includes("failed:") || trimmed.includes("exit status")) {
                        break;
                    }
                }

                if (packages.length > 0) {
                    // Make packages clickable in the log dialog
                    setUntapLogPackages(packages);
                    // Keep the log dialog open so user can click on package links

                    // Clean up event listeners
                    progressListener();
                    completeListener();
                    return;
                }
            }

            // Update the repository list after successful untap
            await handleRefreshPackages();
            setUntapLogs(null);
            setUntapLogPackages([]);

            // Clean up event listeners
            progressListener();
            completeListener();
        });

        // Start the untap process
        await UntapBrewRepository(selectedRepository.name);
    };

    const handleTapRepository = () => {
        setShowTapInput(true);
    };

    const handleShowRepositoryInfo = async (repo: RepositoryEntry) => {
        const currentRequestId = ++repositoryInfoRequestIdRef.current;
        setInfoRepository(repo);
        setIsRepositoryInfoRunning(true);
        setRepositoryInfoLogs(t("dialogs.gettingInfo", { name: repo.name }));

        try {
            const info = await GetBrewTapInfo(repo.name);
            if (currentRequestId === repositoryInfoRequestIdRef.current) {
                setRepositoryInfoLogs(info);
            }
        } catch (error) {
            if (currentRequestId === repositoryInfoRequestIdRef.current) {
                setRepositoryInfoLogs(`${t("dialogs.packageInfo")}\nError: ${error}`);
            }
        } finally {
            if (currentRequestId === repositoryInfoRequestIdRef.current) {
                setIsRepositoryInfoRunning(false);
            }
        }
    };

    const handleTapConfirmed = async (tapName: string, tapURL: string) => {
        setShowTapInput(false);
        setTappingRepository(tapName);
        setTapLogs(t("dialogs.tapping", { name: tapName }));

        // Store current package lists before tapping
        const [oldAllPackages, oldCasks] = await Promise.all([GetAllBrewPackages(), GetBrewCasks()]);

        const oldAllPackagesSet = new Set(oldAllPackages.map(([name]: string[]) => name));
        const oldCasksSet = new Set(oldCasks.map(([name]: string[]) => name));

        // Set up event listeners for live progress
        const progressListener = onEvent("repositoryTapProgress", (progress: string) => {
            setTapLogs((prevLogs) => {
                if (!prevLogs) {
                    return `${t("dialogs.tapLogs", { name: tapName })}\n${progress}`;
                }
                return `${prevLogs}\n${progress}`;
            });
        });

        // Homebrew 6: tap blocked because it is not trusted -> offer to trust and retry
        const trustListener = onEvent("repositoryTapTrustRequired", (tap: string) => {
            setTrustPrompt({
                tap: tap || tapName,
                retry: () => handleTapConfirmed(tapName, tapURL),
            });
        });

        const completeListener = onEvent("repositoryTapComplete", async (finalMessage: string) => {
            // Check if tap was successful (not an error message)
            const isSuccess = !finalMessage.includes("❌") && !finalMessage.includes("failed");

            if (isSuccess) {
                // Get new package lists after tapping
                const [newAllPackages, newCasks] = await Promise.all([GetAllBrewPackages(), GetBrewCasks()]);

                // Find new packages
                const newFormulae: string[] = [];
                const newCasksList: string[] = [];

                newAllPackages.forEach(([name]: string[]) => {
                    if (!oldAllPackagesSet.has(name)) {
                        newFormulae.push(name);
                    }
                });

                newCasks.forEach(([name]: string[]) => {
                    if (!oldCasksSet.has(name)) {
                        newCasksList.push(name);
                    }
                });

                const totalNew = newFormulae.length + newCasksList.length;

                // Show toast notification if new packages were discovered
                if (totalNew > 0) {
                    toast.dismiss("newPackagesDiscovered");

                    const formulaeText =
                        newFormulae.length > 0
                            ? `${newFormulae.length} ${t("toast.newFormula", { count: newFormulae.length })}`
                            : "";
                    const casksText =
                        newCasksList.length > 0
                            ? `${newCasksList.length} ${t("toast.newCask", { count: newCasksList.length })}`
                            : "";
                    const message = [formulaeText, casksText].filter(Boolean).join(t("toast.and"));

                    toast(
                        (t_obj) => (
                            <div className="toast-notification">
                                <div className="toast-leading-icon">
                                    <Sparkles size={20} color="#22C55E" />
                                </div>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 600, marginBottom: "0.5rem" }}>
                                        {t("toast.newPackagesDiscovered", { count: totalNew, message })}
                                    </div>
                                    {(newFormulae.length > 0 || newCasksList.length > 0) && (
                                        <div
                                            style={{
                                                fontSize: "0.8rem",
                                                opacity: 0.9,
                                                marginBottom: "0.5rem",
                                                maxHeight: "100px",
                                                overflowY: "auto",
                                            }}
                                        >
                                            {newFormulae.length > 0 && (
                                                <div style={{ marginBottom: "0.25rem" }}>
                                                    <strong>{t("toast.newFormulaeLabel")}</strong>{" "}
                                                    {newFormulae.slice(0, 5).join(", ")}
                                                    {newFormulae.length > 5 &&
                                                        ` ${t("toast.andMore", { count: newFormulae.length - 5 })}`}
                                                </div>
                                            )}
                                            {newCasksList.length > 0 && (
                                                <div>
                                                    <strong>{t("toast.newCasksLabel")}</strong>{" "}
                                                    {newCasksList.slice(0, 5).join(", ")}
                                                    {newCasksList.length > 5 &&
                                                        ` ${t("toast.andMore", { count: newCasksList.length - 5 })}`}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setView("all");
                                            toast.dismiss(t_obj.id);
                                        }}
                                        style={{
                                            padding: "0.5rem 1rem",
                                            background: "rgba(34, 197, 94, 0.8)",
                                            border: "none",
                                            borderRadius: "6px",
                                            color: "#fff",
                                            cursor: "pointer",
                                            fontSize: "0.875rem",
                                            fontWeight: 500,
                                            transition: "background 0.2s",
                                        }}
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.background = "rgba(34, 197, 94, 1)";
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.background = "rgba(34, 197, 94, 0.8)";
                                        }}
                                    >
                                        {t("toast.viewAllPackages")}
                                    </button>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => toast.dismiss(t_obj.id)}
                                    style={{
                                        background: "transparent",
                                        border: "none",
                                        color: "rgba(255, 255, 255, 0.6)",
                                        cursor: "pointer",
                                        padding: "0.25rem",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        transition: "color 0.2s",
                                        flexShrink: 0,
                                    }}
                                    onMouseEnter={(e) => {
                                        e.currentTarget.style.color = "rgba(255, 255, 255, 1)";
                                    }}
                                    onMouseLeave={(e) => {
                                        e.currentTarget.style.color = "rgba(255, 255, 255, 0.6)";
                                    }}
                                    title={t("common.dismiss")}
                                    aria-label={t("common.dismiss")}
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        ),
                        {
                            id: "newPackagesDiscovered",
                            duration: 10000,
                            position: "bottom-center",
                            style: customToastStyle,
                        },
                    );
                }
            }

            // Update the repository list after tap completion
            await handleRefreshPackages();
            setTapLogs(null);
            setTappingRepository(null);

            // Clean up event listeners
            progressListener();
            completeListener();
            trustListener();
        });

        // Start the tap process
        await TapBrewRepository(tapName, tapURL);
    };

    // Scan for adoptable apps the first time the view is opened; later scans
    // are triggered by the rescan button or after an adoption.
    // biome-ignore lint/correctness/useExhaustiveDependencies: run only when the view changes
    useEffect(() => {
        if (view === "adoptable" && !adoptScanRequestedRef.current) {
            void scanAdoptableApps();
        }
    }, [view]);

    const installedFormulaNames = useMemo(() => installedNameSet(packages), [packages]);
    const installedCaskNames = useMemo(() => installedNameSet(casks), [casks]);

    const handleInstallPackage = (pkg: PackageEntry) => {
        if (revealRunningInstall()) return;
        setSelectedPackage(pkg);
        setShowInstallConfirm(true);
    };

    // isTrustRetry: re-run after trusting a tap. The blocked install may still be
    // finishing up (refreshing lists), so it doesn't count as a running install.
    const handleInstallConfirmed = async (isTrustRetry = false) => {
        if (!selectedPackage) return;
        setShowInstallConfirm(false);
        if (!isTrustRetry && revealRunningInstall()) return;
        const packageName = selectedPackage.name;
        const runId = ++installRunIdRef.current;
        setInstallLogTitle(t("dialogs.installLogs", { name: packageName }));
        installOp.setIsHidden(false);
        installOp.resultRef.current = null;
        setInstallLogs(t("dialogs.installing", { name: packageName }));
        setIsInstallRunning(true);

        // Set up event listeners for live progress
        const progressListener = onEvent("packageInstallProgress", (progress: string) => {
            setInstallLogs((prevLogs) => {
                if (!prevLogs) {
                    return `${t("dialogs.installLogs", { name: packageName })}\n${progress}`;
                }
                return `${prevLogs}\n${progress}`;
            });
        });

        // Homebrew 6: install blocked because the package's tap is not trusted
        const trustListener = onEvent("packageInstallTrustRequired", (payload: string) => {
            let tap = "";
            try {
                tap = (JSON.parse(payload) as { tap?: string }).tap || "";
            } catch {
                tap = "";
            }
            if (tap) {
                setTrustPrompt({
                    tap,
                    retry: () => handleInstallConfirmed(true),
                });
            }
        });

        const completeListener = onEvent("packageInstallComplete", async (finalMessage: string) => {
            // Unsubscribe first so a trust retry started during the refresh below
            // doesn't feed its events into this install
            progressListener();
            completeListener();
            trustListener();
            if (runId !== installRunIdRef.current) return;
            installOp.resultRef.current = finalMessage;

            // Update the package list after successful install
            await handleRefreshPackages();

            if (runId === installRunIdRef.current) {
                setIsInstallRunning(false);
            }
        });

        // Start the install process
        try {
            await InstallBrewPackage(packageName, selectedPackage.isCask ?? false);
        } catch (error) {
            progressListener();
            completeListener();
            trustListener();
            if (runId !== installRunIdRef.current) return;
            const errorMsg = `❌ Operation failed: ${String(error)}`;
            installOp.resultRef.current = errorMsg;
            setInstallLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsInstallRunning(false);
        }
    };

    const scanAdoptableApps = async () => {
        adoptScanRequestedRef.current = true;
        setScanningAdoptable(true);
        setAdoptError(null);
        try {
            // The generated binding types the status fields as plain strings.
            setAdoptResult((await GetAdoptableApps()) as AdoptScanResult);
        } catch (err) {
            setAdoptError(String(err));
        } finally {
            setScanningAdoptable(false);
        }
    };

    const handleAdoptApp = async (app: AdoptableApp, candidate: AdoptCandidate) => {
        if (revealRunningInstall()) return;
        // Homebrew changes the app's permissions after adopting it. Without the
        // App Management permission macOS blocks that and brew rolls back, so
        // check up front instead of letting the user wait for the download.
        if (!(await CanModifyApp(app.path))) {
            setAppManagementBlockedApp(app.appName);
            return;
        }
        setAdoptPrompt({ app, candidate, replace: false });
    };

    // Runs `brew install --cask --adopt` (or --force when replace is set) through
    // the install log dialog. If Homebrew refuses to adopt because the existing
    // app differs from the cask, the replace confirmation is offered afterwards.
    const handleAdoptConfirmed = async () => {
        if (!adoptPrompt) return;
        const { app, candidate, replace } = adoptPrompt;
        setAdoptPrompt(null);
        if (revealRunningInstall()) return;
        const token = candidate.token;
        const runId = ++installRunIdRef.current;
        let mismatch = false;
        let appManagementBlocked = false;
        setInstallLogTitle(t("dialogs.adoptLogs", { name: app.appName }));
        installOp.setIsHidden(false);
        installOp.resultRef.current = null;
        setInstallLogs(t("dialogs.adopting", { app: app.appName, name: token }));
        setIsInstallRunning(true);

        const progressListener = onEvent("packageInstallProgress", (progress: string) => {
            setInstallLogs((prevLogs) => (prevLogs ? `${prevLogs}\n${progress}` : progress));
        });
        const mismatchListener = onEvent("packageAdoptMismatch", () => {
            mismatch = true;
        });
        const appManagementListener = onEvent("packageAppManagementRequired", () => {
            appManagementBlocked = true;
        });
        const completeListener = onEvent("packageInstallComplete", async (finalMessage: string) => {
            progressListener();
            completeListener();
            mismatchListener();
            appManagementListener();
            if (runId !== installRunIdRef.current) return;
            installOp.resultRef.current = finalMessage;

            await handleRefreshPackages();
            void scanAdoptableApps();

            if (runId === installRunIdRef.current) {
                setIsInstallRunning(false);
            }
            if (appManagementBlocked) {
                setAppManagementBlockedApp(app.appName);
            } else if (mismatch) {
                setAdoptPrompt({ app, candidate, replace: true });
            }
        });

        try {
            await AdoptBrewCask(token, replace);
        } catch (error) {
            progressListener();
            completeListener();
            mismatchListener();
            appManagementListener();
            if (runId !== installRunIdRef.current) return;
            const errorMsg = `❌ Operation failed: ${String(error)}`;
            installOp.resultRef.current = errorMsg;
            setInstallLogs((prev) => (prev ? `${prev}\n${errorMsg}` : errorMsg));
            setIsInstallRunning(false);
        }
    };

    const adoptPromptMessage = (): string => {
        if (!adoptPrompt) return "";
        const { app, candidate, replace } = adoptPrompt;
        const params = {
            app: app.appName,
            name: candidate.token,
            installed: app.version || "?",
            version: displayCaskVersion(candidate.version),
        };
        if (replace) return t("dialogs.confirmAdoptReplace", params);
        if (candidate.matchKind === "name") return t("dialogs.confirmAdoptUncertain", params);
        if (!candidate.autoUpdates && candidate.versionStatus !== "same")
            return t("dialogs.confirmAdoptMismatch", params);
        return t("dialogs.confirmAdopt", params);
    };

    const handleTrustConfirmed = async () => {
        if (!trustPrompt) return;
        const { tap, retry } = trustPrompt;
        setTrustPrompt(null);
        try {
            if (tap) {
                await TrustBrewTap(tap);
            }
            await retry();
        } catch (error) {
            toast.error(t("dialogs.trustFailed", { name: tap, error: String(error) }));
        }
    };

    const handleShowPackageInfo = (pkg: PackageEntry) => {
        handleShowInfoLogs(pkg);
    };

    // wailbrew:// links (deeplink.go). The backend keeps the latest link until
    // it is taken: on start for a link that launched the app, and on
    // "deepLinkPending" for links sent while it runs.
    useEffect(() => {
        const takeLink = async () => {
            try {
                const link = await TakePendingDeepLink();
                if (link) setPendingDeepLink(link);
            } catch (err) {
                console.error("Failed to read deep link:", err);
            }
        };
        void takeLink();
        return onEvent("deepLinkPending", () => {
            void takeLink();
        });
    }, []);

    // Run the link once the installed lists are loaded, so it sees the real
    // installed state. Install and update only open their confirmation dialogs.
    // biome-ignore lint/correctness/useExhaustiveDependencies: run once per link, after loading
    useEffect(() => {
        if (!pendingDeepLink || loading) return;
        const link = pendingDeepLink;
        setPendingDeepLink(null);

        if (link.action === "update") {
            setView("updatable");
            clearSelection();
            if (updatablePackages.length > 0) {
                handleUpdateAll();
            } else {
                toast.success(t("table.allUpToDate"));
            }
            return;
        }

        const pkg = resolveDeepLinkPackage(link, packages, casks);
        if (!pkg) return;
        if (link.action === "install" && !pkg.isInstalled) {
            handleInstallPackage(pkg);
            return;
        }
        if (link.action === "install") {
            toast(t("deepLink.alreadyInstalled", { name: pkg.name }));
        }
        handleShowInfoLogs(pkg);
    }, [pendingDeepLink, loading]);

    // Load Homebrew-managed services (lazy loaded when the view opens).
    const loadServices = async () => {
        if (loadingServices) return;
        setLoadingServices(true);
        try {
            const rows = await GetBrewServices();
            const safeRows = (rows || []) as string[][];
            if (safeRows.length === 1 && safeRows[0][0] === "Error") {
                setError(safeRows[0][1]);
                setServices([]);
            } else {
                const formatted: ServiceEntry[] = safeRows.map(([name, status, user]) => ({
                    name,
                    status,
                    user,
                }));
                setServices(formatted);
            }
            setServicesLoaded(true);
        } catch (err) {
            console.error("Error loading services:", err);
            setServices([]);
        } finally {
            setLoadingServices(false);
        }
    };

    // Load saved Brewfile snapshots (lazy loaded when the view opens).
    const loadSnapshots = async () => {
        if (loadingSnapshots) return;
        setLoadingSnapshots(true);
        try {
            const rows = await ListSnapshots();
            setSnapshots((rows || []) as SnapshotEntry[]);
            setSnapshotsLoaded(true);
        } catch (err) {
            console.error("Error loading snapshots:", err);
            toast.error(t("snapshots.loadFailed", { error: String(err) }));
        } finally {
            setLoadingSnapshots(false);
        }
    };

    const handleNewSnapshot = () => setShowSnapshotNameDialog(true);

    const handleConfirmNewSnapshot = async (label: string) => {
        if (creatingSnapshot) return;
        setShowSnapshotNameDialog(false);
        setCreatingSnapshot(true);
        try {
            await CreateSnapshot(label);
            toast.success(t("snapshots.createSuccess"));
            setSnapshotsLoaded(false);
            await loadSnapshots();
        } catch (err) {
            toast.error(t("snapshots.createFailed", { error: String(err) }));
        } finally {
            setCreatingSnapshot(false);
        }
    };

    const handleRestoreSnapshot = (snapshot: SnapshotEntry) => {
        setRestoreCleanup(false);
        setSnapshotToRestore(snapshot);
    };

    const handleConfirmRestoreSnapshot = async () => {
        if (!snapshotToRestore) return;
        const snapshot = snapshotToRestore;
        setSnapshotToRestore(null);
        try {
            await RestoreSnapshot(snapshot.fileName, restoreCleanup);
            toast.success(t("snapshots.restoreSuccess", { name: snapshot.label || snapshot.fileName }));
            await handleRefreshPackages();
        } catch (err) {
            toast.error(t("snapshots.restoreFailed", { error: String(err) }));
        }
    };

    const handleDeleteSnapshot = (snapshot: SnapshotEntry) => setSnapshotToDelete(snapshot);

    const handleStartBrewfileImport = async () => {
        if (isBrewfileImportRunning) {
            setBrewfileLogOpen(true);
            return;
        }
        try {
            const path = await SelectBrewfile();
            if (!path) return;
            const preview = (await PreviewBrewfile(path)) as BrewfilePreview | null;
            if (!preview) return;
            setBrewfileCleanup(false);
            setBrewfilePreview(preview);
        } catch (err) {
            toast.error(t("brewfileImport.previewFailed", { error: String(err) }));
        }
    };

    // The Tools menu item only sends an event; the ref keeps the listener on
    // the current handler without re-subscribing every render.
    const startBrewfileImportRef = useRef(handleStartBrewfileImport);
    startBrewfileImportRef.current = handleStartBrewfileImport;
    useEffect(
        () =>
            onEvent("importBrewfile", () => {
                void startBrewfileImportRef.current();
            }),
        [],
    );

    const handleConfirmBrewfileImport = async () => {
        if (!brewfilePreview) return;
        const { path } = brewfilePreview;
        const cleanup = brewfileCleanup;
        setBrewfilePreview(null);
        setBrewfileLogTitle(t("brewfileImport.logTitle", { name: brewfileName(path) }));
        setBrewfileLogs("");
        setBrewfileLogOpen(true);
        setIsBrewfileImportRunning(true);

        const unlistenProgress = onEvent("brewfileImportProgress", (line: string) => {
            setBrewfileLogs((prev) => (prev ? `${prev}\n${line}` : line));
        });
        let result = "";
        try {
            // Resolves once brew bundle has finished; output arrives as events meanwhile.
            result = await ImportBrewfile(path, cleanup);
        } catch (err) {
            result = `❌ ${String(err)}`;
            setBrewfileLogs((prev) => (prev ? `${prev}\n${result}` : result));
        } finally {
            unlistenProgress();
            setIsBrewfileImportRunning(false);
        }
        // The log was closed while it ran: report the outcome instead.
        if (!brewfileLogOpenRef.current && result) {
            if (result.startsWith("❌")) toast.error(result);
            else toast.success(result);
        }
        await handleRefreshPackages();
    };

    const handleCloseBrewfileLog = () => {
        setBrewfileLogOpen(false);
        if (!isBrewfileImportRunning) setBrewfileLogs(null);
    };

    const handleConfirmDeleteSnapshot = async () => {
        if (!snapshotToDelete) return;
        const snapshot = snapshotToDelete;
        setSnapshotToDelete(null);
        try {
            await DeleteSnapshot(snapshot.fileName);
            toast.success(t("snapshots.deleteSuccess", { name: snapshot.label || snapshot.fileName }));
            setSnapshotsLoaded(false);
            await loadSnapshots();
        } catch (err) {
            toast.error(t("snapshots.deleteFailed", { error: String(err) }));
        }
    };

    const handleRevealSnapshot = async (snapshot: SnapshotEntry) => {
        try {
            await RevealSnapshot(snapshot.fileName);
        } catch (err) {
            toast.error(t("snapshots.revealFailed", { error: String(err) }));
        }
    };

    const handleServiceSelect = async (service: ServiceEntry) => {
        setSelectedService(service);
        // Fetch the PID for running services (the list JSON doesn't include it).
        if (service.status === "started") {
            try {
                const pid = await GetBrewServicePid(service.name);
                setSelectedService((prev) =>
                    prev && prev.name === service.name ? { ...prev, pid: pid > 0 ? pid : undefined } : prev,
                );
            } catch (err) {
                console.error("Failed to load service PID:", err);
            }
        }
    };

    const handleShowServiceInfo = async (service: ServiceEntry) => {
        setSelectedService(service);
        setShowServiceInfo(true);
        setServiceInfoLogs(t("dialogs.gettingInfo", { name: service.name }));
        try {
            const info = await GetBrewServiceInfo(service.name);
            setServiceInfoLogs(info);
        } catch (error) {
            setServiceInfoLogs(`${t("dialogs.packageInfo")}\nError: ${error}`);
        }
    };

    // Run a service action (start/stop/restart/run) while streaming live output.
    const runServiceAction = async (service: ServiceEntry, action: (name: string) => Promise<string>) => {
        setSelectedService(service);
        setIsServiceActionRunning(true);
        const initialLog = t("dialogs.serviceActionLogs", { name: service.name });
        setServiceActionLogs(initialLog);

        // Accumulate logs in a ref so we can inspect them for known failure
        // patterns once the action completes (state updates are async).
        const logsRef = { current: initialLog };

        const progressListener = onEvent("serviceActionProgress", (progress: string) => {
            setServiceActionLogs((prevLogs) => {
                const next = prevLogs ? `${prevLogs}\n${progress}` : progress;
                logsRef.current = next;
                return next;
            });
        });

        const completeListener = onEvent("serviceActionComplete", async () => {
            // Surface a friendly hint when launchd refuses to bootstrap the
            // service (already loaded, or needs root for privileged ports).
            const bootstrapFailure =
                /bootstrap failed: 5|input\/output error|exited with 5|as root for richer|re-running the command as root/i;
            if (bootstrapFailure.test(logsRef.current)) {
                setServiceActionLogs(
                    (prevLogs) => `${prevLogs ?? ""}\n\n${t("services.hints.bootstrapFailed", { name: service.name })}`,
                );
            }

            setIsServiceActionRunning(false);
            progressListener();
            completeListener();
            // Refresh the services list to reflect the new status
            setServicesLoaded(false);
            await loadServices();
        });

        await action(service.name);
    };

    // Starting a service that is in an "error" state (or otherwise still
    // registered with launchd) fails with "Bootstrap failed: 5". Route those
    // through restart (stop + start) so the action self-heals.
    const handleStartService = (service: ServiceEntry) =>
        service.status === "error"
            ? runServiceAction(service, RestartBrewService)
            : runServiceAction(service, StartBrewService);
    const handleStopService = (service: ServiceEntry) => runServiceAction(service, StopBrewService);
    const handleRestartService = (service: ServiceEntry) => runServiceAction(service, RestartBrewService);
    const handleRunService = (service: ServiceEntry) => runServiceAction(service, RunBrewService);

    // Function to load all packages (lazy loaded)
    const loadAllPackages = async () => {
        if (loadingAllPackages) return; // Prevent duplicate loads

        setLoadingAllPackages(true);
        try {
            // Fetch both all available and currently installed packages from backend
            const [all, installed] = await Promise.all([GetAllBrewPackages(), GetBrewPackages()]);
            const safeAll = all || [];

            if (safeAll.length === 1 && safeAll[0][0] === "Error") {
                setError(`${t("errors.failedAllPackages")}: ${safeAll[0][1]}`);
                setAllPackages([]);
                setAllPackagesLoaded(false);
            } else if (safeAll.length === 0) {
                setError(t("errors.failedAllPackages"));
                setAllPackages([]);
                setAllPackagesLoaded(false);
            } else {
                const installedNames = new Set(
                    (installed || []).filter((pkg) => pkg.length > 0 && pkg[0] !== "Error").map((pkg) => pkg[0]),
                );
                const formatted = safeAll.map(([name, desc, size]) => ({
                    name,
                    installedVersion: "",
                    desc,
                    size,
                    isInstalled: installedNames.has(name),
                }));
                setAllPackages(formatted);
                setAllPackagesLoaded(true);
            }
        } catch (err) {
            console.error("Error loading all packages:", err);
            setAllPackages([]);
            setAllPackagesLoaded(false);
        } finally {
            setLoadingAllPackages(false);
        }
    };

    // Function to load all casks (lazy loaded)
    const loadAllCasks = async () => {
        if (loadingAllCasks) return; // Prevent duplicate loads

        setLoadingAllCasks(true);
        try {
            // Fetch both all available and currently installed casks from backend
            const [all, installed] = await Promise.all([GetAllBrewCasks(), GetBrewCasks()]);
            const safeAll = all || [];

            if (safeAll.length === 1 && safeAll[0][0] === "Error") {
                setError(`${t("errors.failedAllCasks")}: ${safeAll[0][1]}`);
                setAllCasksAll([]);
                setAllCasksLoaded(false);
            } else if (safeAll.length === 0) {
                setError(t("errors.failedAllCasks"));
                setAllCasksAll([]);
                setAllCasksLoaded(false);
            } else {
                const installedNames = new Set(
                    (installed || []).filter((pkg) => pkg.length > 0 && pkg[0] !== "Error").map((pkg) => pkg[4]),
                );
                const formatted = safeAll.map(([name, desc, size]) => ({
                    name,
                    installedVersion: "",
                    desc,
                    size,
                    isInstalled: installedNames.has(name),
                    isCask: true,
                }));
                setAllCasksAll(formatted);
                setAllCasksLoaded(true);
            }
        } catch (err) {
            console.error("Error loading all casks:", err);
            setAllCasksAll([]);
            setAllCasksLoaded(false);
        } finally {
            setLoadingAllCasks(false);
        }
    };

    // Detect whether a working Homebrew exists at a different location than the
    // one WailBrew is using (a common cause of "no packages shown"), and surface
    // a suggestion banner. Only shows when a different, working path is found.
    const checkBrewLocation = async () => {
        try {
            const suggestion = await CheckBrewLocation();
            if (suggestion?.hasSuggestion && suggestion.suggestedPath) {
                setBrewLocationSuggestion({
                    current: suggestion.currentPath,
                    suggested: suggestion.suggestedPath,
                });
            } else {
                setBrewLocationSuggestion(null);
            }
        } catch (err) {
            console.error("Error checking brew location:", err);
        }
    };

    const handleSwitchBrewPath = async () => {
        if (!brewLocationSuggestion) return;
        try {
            setSwitchingBrewPath(true);
            await SetBrewPath(brewLocationSuggestion.suggested);
            setBrewLocationSuggestion(null);
            setError("");
            await handleRefreshPackages();
        } catch (err) {
            console.error("Error switching brew path:", err);
            toast.error(t("brewLocation.switchFailed"));
        } finally {
            setSwitchingBrewPath(false);
        }
    };

    const handleRefreshPackages = async () => {
        clearXcodeLicenseError();
        setLoading(true);
        setError("");
        setUpdatableError("");
        setLeavesError("");
        setBrewLocationSuggestion(null);

        // Clear existing data to show clean loading state
        setPackages([]);
        setCasks([]);
        setUpdatablePackages([]);
        setAllPackages([]);
        setAllPackagesLoaded(false);
        setAllCasksAll([]);
        setAllCasksLoaded(false);
        setLeavesPackages([]);
        setRepositories([]);
        setServices([]);
        setServicesLoaded(false);

        try {
            // Clear cache to ensure fresh data on manual refresh
            await ClearBrewCache();
            rememberInstalledState();

            // Use single optimized startup call with database update for fresh data
            const startupData = await GetStartupDataWithUpdate();

            // Process the data same as in useEffect
            const safeInstalled = startupData?.packages || [];
            const safeInstalledCasks = startupData?.casks || [];
            const safeUpdatable = startupData?.updatable || [];
            const safeLeaves = startupData?.leaves || [];
            const safeRepos = startupData?.taps || [];

            if (safeInstalled.length === 1 && safeInstalled[0][0] === "Error") {
                setError(safeInstalled[0][1]);
                setPackages([]);
                checkBrewLocation();
            } else {
                const formatted = installedFormulaEntries(safeInstalled);
                setPackages(formatted);

                // Lazy load package sizes in the background
                if (formatted.length > 0) {
                    const packageNames = formatted.map((pkg) => pkg.name);
                    GetBrewPackageSizes(packageNames)
                        .then((sizes: Record<string, string | undefined>) => {
                            setPackages((prevPackages) =>
                                prevPackages.map((pkg) => ({
                                    ...pkg,
                                    size: sizes[pkg.name] || pkg.size || "",
                                })),
                            );
                            // Update leaves packages if they include this package
                            setLeavesPackages((prevLeaves) =>
                                prevLeaves.map((pkg) => {
                                    if (sizes[pkg.name]) {
                                        return { ...pkg, size: sizes[pkg.name] };
                                    }
                                    return pkg;
                                }),
                            );
                        })
                        .catch((err: unknown) => {
                            console.error("Error loading package sizes:", err);
                        });
                }
            }

            let casksFormatted: PackageEntry[] = [];
            if (safeInstalledCasks.length === 1 && safeInstalledCasks[0][0] === "Error") {
                setCasks([]);
            } else {
                casksFormatted = installedCaskEntries(safeInstalledCasks);
                setCasks(casksFormatted);

                // Lazy load cask sizes in the background
                if (casksFormatted.length > 0) {
                    const caskNames = casksFormatted.map((cask) => cask.name);
                    GetBrewCaskSizes(caskNames)
                        .then((sizes: Record<string, string | undefined>) => {
                            setCasks((prevCasks) =>
                                prevCasks.map((cask) => ({
                                    ...cask,
                                    size: sizes[cask.name] || cask.size || "",
                                })),
                            );
                        })
                        .catch((err: unknown) => {
                            console.error("Error loading cask sizes:", err);
                        });
                }
            }

            if (safeUpdatable.length === 1 && safeUpdatable[0][0] === "Error") {
                setUpdatablePackages([]);
                setUpdatableError(`${t("errors.failedUpdatablePackages")}: ${safeUpdatable[0][1]}`);
            } else {
                const formatted = updatablePackageEntries(safeUpdatable);
                setUpdatablePackages(formatted);
                setUpdatableError("");
            }

            // Note: allPackages are loaded lazily when user switches to "all" view

            if (safeLeaves.length === 1 && safeLeaves[0]?.startsWith("Error: ")) {
                setLeavesPackages([]);
                setLeavesError(`${t("errors.failedLeaves")}: ${safeLeaves[0]}`);
            } else {
                const installedMap = new Map(
                    safeInstalled.map(([name, installedVersion, size]) => [name, { installedVersion, size }]),
                );
                const formatted = safeLeaves.map((name) => {
                    const data = installedMap.get(name);
                    return {
                        name,
                        installedVersion: data?.installedVersion || t("common.notAvailable"),
                        size: data?.size,
                        isInstalled: true,
                    };
                });
                setLeavesPackages(formatted);
                setLeavesError("");
            }

            if (safeRepos.length === 1 && safeRepos[0][0] === "Error") {
                setRepositories([]);
            } else {
                const formatted = safeRepos.map(([name, status, trusted]) => ({
                    name,
                    status,
                    trusted: trusted === "true" ? true : trusted === "false" ? false : undefined,
                }));
                setRepositories(formatted);
            }

            // If nothing installed showed up, brew may be pointed at the wrong path
            if (safeInstalled.length === 0 && safeInstalledCasks.length === 0) {
                checkBrewLocation();
            }
        } catch (error) {
            console.error("Error refreshing packages:", error);
            setError("Failed to refresh packages");
            checkBrewLocation();
        } finally {
            setLoading(false);
        }
    };

    // Record the installed-state fingerprint that a full load is about to
    // reflect. It is taken before the lists are fetched, so a change racing the
    // load at worst causes one extra quiet sync, never a missed one.
    const rememberInstalledState = () => {
        GetInstalledStateFingerprint()
            .then((fingerprint) => {
                installedFingerprint.current = fingerprint || null;
            })
            .catch((err: unknown) => {
                console.error("Failed to read installed state:", err);
            });
    };

    // Quietly reload the installed lists when Homebrew's installed state changed
    // outside WailBrew, e.g. `brew install --cask` in a terminal (#538). Runs when
    // the window regains focus. Cheap when nothing changed: the fingerprint is
    // read from the filesystem without spawning brew.
    const syncInstalledState = async () => {
        if (installedSyncRunning.current) return;
        // Full loads and running operations refresh the lists themselves.
        if (loading || isUpdateRunning || isInstallRunning || isUninstallRunning) return;

        installedSyncRunning.current = true;
        try {
            const fingerprint = await GetInstalledStateFingerprint();
            if (!fingerprint) return;
            if (installedFingerprint.current === null) {
                installedFingerprint.current = fingerprint;
                return;
            }
            if (fingerprint === installedFingerprint.current) return;

            await ClearBrewCache();
            const [installedRows, caskRows, updatableRows, leaves] = await Promise.all([
                GetBrewPackages(),
                GetBrewCasks(),
                GetBrewUpdatablePackages(),
                GetBrewLeaves(),
            ]);
            installedFingerprint.current = fingerprint;

            const isError = (rows: string[][]) => rows.length === 1 && rows[0][0] === "Error";
            const safeInstalled = installedRows || [];
            const safeCasks = caskRows || [];
            const safeUpdatable = updatableRows || [];
            const safeLeaves = leaves || [];

            let currentPackages = packages;
            if (!isError(safeInstalled)) {
                const { entries, needsSize } = carryOverSizes(packages, installedFormulaEntries(safeInstalled));
                currentPackages = entries;
                setPackages(entries);
                if (allPackagesLoaded) {
                    setAllPackages((prev) => markInstalled(prev, new Set(entries.map((pkg) => pkg.name))));
                }
                if (needsSize.length > 0) {
                    GetBrewPackageSizes(needsSize)
                        .then((sizes: Record<string, string | undefined>) => {
                            const withSize = (pkg: PackageEntry) =>
                                sizes[pkg.name] ? { ...pkg, size: sizes[pkg.name] } : pkg;
                            setPackages((prev) => prev.map(withSize));
                            setLeavesPackages((prev) => prev.map(withSize));
                        })
                        .catch((err: unknown) => {
                            console.error("Error loading package sizes:", err);
                        });
                }
            }

            if (!isError(safeCasks)) {
                const { entries, needsSize } = carryOverSizes(casks, installedCaskEntries(safeCasks));
                setCasks(entries);
                if (allCasksLoaded) {
                    // The catalog lists casks by full name (see loadAllCasks).
                    setAllCasksAll((prev) => markInstalled(prev, new Set(safeCasks.map((row) => row[4]))));
                }
                if (needsSize.length > 0) {
                    GetBrewCaskSizes(needsSize)
                        .then((sizes: Record<string, string | undefined>) => {
                            setCasks((prev) =>
                                prev.map((cask) => (sizes[cask.name] ? { ...cask, size: sizes[cask.name] } : cask)),
                            );
                        })
                        .catch((err: unknown) => {
                            console.error("Error loading cask sizes:", err);
                        });
                }
            }

            if (!isError(safeUpdatable)) {
                const formatted = updatablePackageEntries(safeUpdatable);
                setUpdatablePackages(formatted);
                setUpdatableError("");
                // Not "new outdated packages" for the background check's toast.
                lastKnownOutdatedCount.current = formatted.length;
            }

            if (!(safeLeaves.length === 1 && safeLeaves[0]?.startsWith("Error: "))) {
                const installedMap = new Map(currentPackages.map((pkg) => [pkg.name, pkg]));
                setLeavesPackages(
                    safeLeaves.map((name) => {
                        const data = installedMap.get(name);
                        return {
                            name,
                            installedVersion: data?.installedVersion || t("common.notAvailable"),
                            size: data?.size,
                            isInstalled: true,
                        };
                    }),
                );
                setLeavesError("");
            }
        } catch (err) {
            console.error("Error syncing installed packages:", err);
        } finally {
            installedSyncRunning.current = false;
        }
    };

    // The focus listener is registered once, so it calls through a ref to see
    // the current render's state.
    const syncInstalledStateRef = useRef(syncInstalledState);
    syncInstalledStateRef.current = syncInstalledState;
    useEffect(() => {
        const onActivate = () => {
            if (document.visibilityState === "visible") {
                void syncInstalledStateRef.current();
            }
        };
        window.addEventListener("focus", onActivate);
        document.addEventListener("visibilitychange", onActivate);
        return () => {
            window.removeEventListener("focus", onActivate);
            document.removeEventListener("visibilitychange", onActivate);
        };
    }, []);

    // Table columns config
    const columnsInstalled = [
        { key: "favorite", label: "", sortable: false },
        { key: "name", label: t("tableColumns.name"), sortable: true },
        { key: "installedVersion", label: t("tableColumns.version"), sortable: false },
        { key: "size", label: t("tableColumns.size"), sortable: true },
        { key: "actions", label: t("tableColumns.actions"), sortable: false },
    ];
    const columnsUpdatable = [
        { key: "favorite", label: "", sortable: false },
        { key: "name", label: t("tableColumns.name"), sortable: true },
        { key: "installedVersion", label: t("tableColumns.version"), sortable: false },
        { key: "latestVersion", label: t("tableColumns.latestVersion"), sortable: false },
        { key: "size", label: t("tableColumns.size"), sortable: true },
        { key: "actions", label: t("tableColumns.actions"), sortable: false },
    ];
    const columnsAll = [
        { key: "favorite", label: "", sortable: false },
        { key: "name", label: t("tableColumns.name"), sortable: true },
        { key: "isInstalled", label: t("tableColumns.status"), sortable: true },
        { key: "actions", label: t("tableColumns.actions"), sortable: false },
    ];
    const columnsLeaves = columnsInstalled;

    // Hide the outdated filters when there is nothing to filter. Keep the mode
    // picker while another mode (e.g. greedy) still reports outdated packages,
    // otherwise there would be no way to switch to it.
    const nothingOutdated = updatablePackages.length === 0 && !loading && !switchingOutdatedMode && !updatableError;
    const showUpdateModeFilter = !nothingOutdated || Object.values(outdatedCounts).some((count) => (count ?? 0) > 0);
    const showPackageTypeFilter = !nothingOutdated;

    return (
        <div style={{ display: "flex", flexDirection: "column", height: "100vh", width: "100vw" }}>
            <TitleBar
                setView={setView}
                isSidebarCollapsed={isSidebarCollapsed}
                onToggleSidebarCollapsed={toggleSidebarCollapsed}
                isBackgroundCheckRunning={isBackgroundCheckRunning}
                getSecondsUntilNextCheck={getSecondsUntilNextCheck}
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
                {!isSidebarCollapsed && <div className="sidebar-resize-handle" onMouseDown={handleResizeStart} />}
                <main className="content">
                    {hasXcodeLicenseError && <XcodeLicenseBanner onRetry={handleRefreshPackages} loading={loading} />}
                    <div
                        className="content-drag-region"
                        style={{ "--wails-draggable": "drag" } as React.CSSProperties}
                    />
                    {/* Loading timer for development only */}
                    {import.meta.env.DEV && loadingStartTime !== null && <LoadingTimer startTime={loadingStartTime} />}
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
                                    onClick={() => setBrewLocationSuggestion(null)}
                                    disabled={switchingBrewPath}
                                >
                                    {t("brewLocation.dismiss")}
                                </button>
                            </div>
                        </div>
                    )}
                    {view === "installed" && (
                        <>
                            <HeaderRow
                                title={t("headers.installedFormulas", { count: packages.length })}
                                actions={
                                    <>
                                        <button
                                            type="button"
                                            className={`refresh-button ${showFavoritesOnly ? "active" : ""}`}
                                            onClick={() => setShowFavoritesOnly((prev) => !prev)}
                                            title={t("buttons.toggleFavoritesOnly")}
                                            aria-label={t("buttons.toggleFavoritesOnly")}
                                            aria-pressed={showFavoritesOnly}
                                        >
                                            <Star size={18} fill={showFavoritesOnly ? "currentColor" : "none"} />
                                        </button>
                                        <button
                                            type="button"
                                            className={`refresh-button ${showPinnedOnly ? "active" : ""}`}
                                            onClick={() => setShowPinnedOnly((prev) => !prev)}
                                            title={t("buttons.togglePinnedOnly")}
                                            aria-label={t("buttons.togglePinnedOnly")}
                                            aria-pressed={showPinnedOnly}
                                        >
                                            <Pin size={18} fill={showPinnedOnly ? "currentColor" : "none"} />
                                        </button>
                                        <button
                                            type="button"
                                            className="refresh-button"
                                            onClick={handleRefreshPackages}
                                            disabled={loading}
                                            title={t("buttons.refresh")}
                                            aria-label={t("buttons.refresh")}
                                        >
                                            <RefreshCw size={18} />
                                        </button>
                                    </>
                                }
                                searchQuery={searchQuery}
                                onSearchChange={setSearchQuery}
                                onClearSearch={() => setSearchQuery("")}
                            />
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
                            {error && <div className="result error">{error}</div>}
                            <PackageTable
                                ref={view === "installed" ? packageTableRef : null}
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
                            <div className="info-footer-container">
                                <div className="package-info">
                                    <PackageInfo
                                        packageEntry={selectedPackage}
                                        loadingDetailsFor={loadingDetailsFor}
                                        view={view}
                                        onSelectDependency={handleSelectDependency}
                                        vulnerabilities={openVulnerabilities(vulnerabilityReport, selectedPackage)}
                                    />
                                </div>
                                <div className="package-footer">{t("footers.installedFormulas")}</div>
                            </div>
                        </>
                    )}
                    {view === "casks" && (
                        <>
                            <HeaderRow
                                title={t("headers.installedCasks", { count: casks.length })}
                                actions={
                                    <>
                                        <button
                                            type="button"
                                            className={`refresh-button ${showFavoritesOnly ? "active" : ""}`}
                                            onClick={() => setShowFavoritesOnly((prev) => !prev)}
                                            title={t("buttons.toggleFavoritesOnly")}
                                            aria-label={t("buttons.toggleFavoritesOnly")}
                                            aria-pressed={showFavoritesOnly}
                                        >
                                            <Star size={18} fill={showFavoritesOnly ? "currentColor" : "none"} />
                                        </button>
                                        <button
                                            type="button"
                                            className={`refresh-button ${showPinnedOnly ? "active" : ""}`}
                                            onClick={() => setShowPinnedOnly((prev) => !prev)}
                                            title={t("buttons.togglePinnedOnly")}
                                            aria-label={t("buttons.togglePinnedOnly")}
                                            aria-pressed={showPinnedOnly}
                                        >
                                            <Pin size={18} fill={showPinnedOnly ? "currentColor" : "none"} />
                                        </button>
                                        <button
                                            type="button"
                                            className="refresh-button"
                                            onClick={handleRefreshPackages}
                                            disabled={loading}
                                            title={t("buttons.refresh")}
                                            aria-label={t("buttons.refresh")}
                                        >
                                            <RefreshCw size={18} />
                                        </button>
                                    </>
                                }
                                searchQuery={searchQuery}
                                onSearchChange={setSearchQuery}
                                onClearSearch={() => setSearchQuery("")}
                            />
                            {error && <div className="result error">{error}</div>}
                            <PackageTable
                                ref={view === "casks" ? packageTableRef : null}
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
                            <div className="info-footer-container">
                                <div className="package-info">
                                    <PackageInfo
                                        packageEntry={selectedPackage}
                                        loadingDetailsFor={loadingDetailsFor}
                                        view={view}
                                        onSelectDependency={handleSelectDependency}
                                        vulnerabilities={openVulnerabilities(vulnerabilityReport, selectedPackage)}
                                    />
                                </div>
                                <div className="package-footer">{t("footers.installedCasks")}</div>
                            </div>
                        </>
                    )}
                    {view === "updatable" && (
                        <>
                            <HeaderRow
                                title={t("headers.outdatedFormulas", { count: updatablePackages.length })}
                                actions={
                                    <>
                                        <button
                                            type="button"
                                            className={`refresh-button ${showFavoritesOnly ? "active" : ""}`}
                                            onClick={() => setShowFavoritesOnly((prev) => !prev)}
                                            title={t("buttons.toggleFavoritesOnly")}
                                            aria-label={t("buttons.toggleFavoritesOnly")}
                                            aria-pressed={showFavoritesOnly}
                                        >
                                            <Star size={18} fill={showFavoritesOnly ? "currentColor" : "none"} />
                                        </button>
                                        <button
                                            type="button"
                                            className="refresh-button"
                                            onClick={handleRefreshPackages}
                                            disabled={loading || switchingOutdatedMode}
                                            title={t("buttons.refresh")}
                                            aria-label={t("buttons.refresh")}
                                        >
                                            <RefreshCw size={18} />
                                        </button>
                                        {updatablePackages.length > 0 &&
                                            !switchingOutdatedMode &&
                                            (selectedTargets.length > 0 ? (
                                                <button
                                                    type="button"
                                                    className="update-selected-button"
                                                    onClick={handleUpdateSelected}
                                                    title={t("buttons.updateSelected", {
                                                        count: selectedTargets.length,
                                                    })}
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
                                onClearSearch={() => setSearchQuery("")}
                            />
                            {(showUpdateModeFilter || showPackageTypeFilter) && (
                                <div className="update-filters-row">
                                    {showUpdateModeFilter && (
                                        <label className="update-filter-field">
                                            <span>{t("filters.updateMode")}</span>
                                            <select
                                                value={outdatedMode}
                                                disabled={switchingOutdatedMode}
                                                onChange={(event) =>
                                                    void switchOutdatedMode(event.target.value as typeof outdatedMode)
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
                                </div>
                            )}
                            {error && <div className="result error">{error}</div>}
                            {updatableError && <div className="result error">{updatableError}</div>}
                            {updatablePackages.length === 0 && !loading && !switchingOutdatedMode && !updatableError ? (
                                <div className="all-up-to-date">
                                    <PartyPopper size={48} strokeWidth={1.5} />
                                    <p>{t("table.allUpToDate")}</p>
                                </div>
                            ) : (
                                <PackageTable
                                    ref={view === "updatable" ? packageTableRef : null}
                                    packages={filteredPackages}
                                    onToggleFavorite={handleToggleFavorite}
                                    sortFavoritesToTop={sortFavoritesToTop}
                                    selectedPackage={selectedPackage}
                                    loading={loading || switchingOutdatedMode}
                                    onSelect={handleSelect}
                                    columns={columnsUpdatable}
                                    onUninstall={handleUninstallPackage}
                                    onShowInfo={handleShowInfoLogs}
                                    onUpdate={handleUpdate}
                                    multiSelectMode={true}
                                    selectedPackages={selectedPackages}
                                    onTogglePackageSelect={togglePackageSelection}
                                    onSelectAllPackages={selectAllPackages}
                                    onDeselectAllPackages={deselectAllPackages}
                                />
                            )}
                            {updatablePackages.length > 0 && (
                                <div className="info-footer-container">
                                    <div className="package-info">
                                        <PackageInfo
                                            packageEntry={selectedPackage}
                                            loadingDetailsFor={loadingDetailsFor}
                                            view={view}
                                            onSelectDependency={handleSelectDependency}
                                            vulnerabilities={openVulnerabilities(vulnerabilityReport, selectedPackage)}
                                        />
                                    </div>
                                    <div className="package-footer">{t("footers.outdatedFormulas")}</div>
                                </div>
                            )}
                        </>
                    )}
                    {view === "all" && (
                        <>
                            <HeaderRow
                                title={t("headers.allFormulas", { count: allPackages.length })}
                                actions={
                                    <>
                                        <button
                                            type="button"
                                            className={`refresh-button ${showFavoritesOnly ? "active" : ""}`}
                                            onClick={() => setShowFavoritesOnly((prev) => !prev)}
                                            title={t("buttons.toggleFavoritesOnly")}
                                            aria-label={t("buttons.toggleFavoritesOnly")}
                                            aria-pressed={showFavoritesOnly}
                                        >
                                            <Star size={18} fill={showFavoritesOnly ? "currentColor" : "none"} />
                                        </button>
                                        <button
                                            type="button"
                                            className="refresh-button"
                                            onClick={loadAllPackages}
                                            disabled={loadingAllPackages}
                                            title={t("buttons.refresh")}
                                            aria-label={t("buttons.refresh")}
                                        >
                                            <RefreshCw size={18} className={loadingAllPackages ? "spinning" : ""} />
                                        </button>
                                    </>
                                }
                                searchQuery={searchQuery}
                                onSearchChange={setSearchQuery}
                                onClearSearch={() => setSearchQuery("")}
                            />
                            {error && <div className="result error">{error}</div>}
                            <PackageTable
                                ref={view === "all" ? packageTableRef : null}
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
                            <div className="info-footer-container">
                                <div className="package-info">
                                    <PackageInfo
                                        packageEntry={selectedPackage}
                                        loadingDetailsFor={loadingDetailsFor}
                                        view={view}
                                        onSelectDependency={handleSelectDependency}
                                        vulnerabilities={openVulnerabilities(vulnerabilityReport, selectedPackage)}
                                    />
                                </div>
                                <div className="package-footer">{t("footers.allFormulas")}</div>
                            </div>
                        </>
                    )}
                    {view === "allCasks" && (
                        <>
                            <HeaderRow
                                title={t("headers.allCasks", { count: allCasksAll.length })}
                                actions={
                                    <>
                                        <button
                                            type="button"
                                            className={`refresh-button ${showFavoritesOnly ? "active" : ""}`}
                                            onClick={() => setShowFavoritesOnly((prev) => !prev)}
                                            title={t("buttons.toggleFavoritesOnly")}
                                            aria-label={t("buttons.toggleFavoritesOnly")}
                                            aria-pressed={showFavoritesOnly}
                                        >
                                            <Star size={18} fill={showFavoritesOnly ? "currentColor" : "none"} />
                                        </button>
                                        <button
                                            type="button"
                                            className="refresh-button"
                                            onClick={loadAllCasks}
                                            disabled={loadingAllCasks}
                                            title={t("buttons.refresh")}
                                            aria-label={t("buttons.refresh")}
                                        >
                                            <RefreshCw size={18} className={loadingAllCasks ? "spinning" : ""} />
                                        </button>
                                    </>
                                }
                                searchQuery={searchQuery}
                                onSearchChange={setSearchQuery}
                                onClearSearch={() => setSearchQuery("")}
                            />
                            {error && <div className="result error">{error}</div>}
                            <PackageTable
                                ref={view === "allCasks" ? packageTableRef : null}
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
                            <div className="info-footer-container">
                                <div className="package-info">
                                    <PackageInfo
                                        packageEntry={selectedPackage}
                                        loadingDetailsFor={loadingDetailsFor}
                                        view={view}
                                        onSelectDependency={handleSelectDependency}
                                        vulnerabilities={openVulnerabilities(vulnerabilityReport, selectedPackage)}
                                    />
                                </div>
                                <div className="package-footer">{t("footers.allCasks")}</div>
                            </div>
                        </>
                    )}
                    {view === "leaves" && (
                        <>
                            <HeaderRow
                                title={t("headers.leaves", { count: leavesPackages.length })}
                                actions={
                                    <button
                                        type="button"
                                        className={`refresh-button ${showFavoritesOnly ? "active" : ""}`}
                                        onClick={() => setShowFavoritesOnly((prev) => !prev)}
                                        title={t("buttons.toggleFavoritesOnly")}
                                        aria-label={t("buttons.toggleFavoritesOnly")}
                                        aria-pressed={showFavoritesOnly}
                                    >
                                        <Star size={18} fill={showFavoritesOnly ? "currentColor" : "none"} />
                                    </button>
                                }
                                searchQuery={searchQuery}
                                onSearchChange={setSearchQuery}
                                onClearSearch={() => setSearchQuery("")}
                            />
                            {error && <div className="result error">{error}</div>}
                            {leavesError && <div className="result error">{leavesError}</div>}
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
                            <div className="info-footer-container">
                                <div className="package-info">
                                    <PackageInfo
                                        packageEntry={selectedPackage}
                                        loadingDetailsFor={loadingDetailsFor}
                                        view={view}
                                        onSelectDependency={handleSelectDependency}
                                        vulnerabilities={openVulnerabilities(vulnerabilityReport, selectedPackage)}
                                    />
                                </div>
                                <div className="package-footer">{t("footers.leaves")}</div>
                            </div>
                        </>
                    )}
                    {view === "repositories" && (
                        <>
                            <HeaderRow
                                title={t("headers.repositories", { count: repositories.length })}
                                searchQuery={searchQuery}
                                onSearchChange={setSearchQuery}
                                onClearSearch={() => setSearchQuery("")}
                                actions={
                                    <button type="button" className="doctor-button" onClick={handleTapRepository}>
                                        {t("buttons.tap")}
                                    </button>
                                }
                            />
                            {error && <div className="result error">{error}</div>}
                            <RepositoryTable
                                repositories={filteredRepositories}
                                selectedRepository={selectedRepository}
                                loading={loading}
                                onSelect={handleRepositorySelect}
                                onUntap={handleUntapRepository}
                                onShowInfo={handleShowRepositoryInfo}
                                onTrust={handleTrustRepository}
                            />
                            <div className="info-footer-container">
                                <div className="package-info">
                                    <RepositoryInfo repository={selectedRepository} />
                                </div>
                                <div className="package-footer">{t("footers.repositories")}</div>
                            </div>
                        </>
                    )}
                    {view === "services" && (
                        <>
                            <HeaderRow
                                title={t("headers.services", { count: services.length })}
                                searchQuery={searchQuery}
                                onSearchChange={setSearchQuery}
                                onClearSearch={() => setSearchQuery("")}
                                actions={
                                    <button
                                        type="button"
                                        className="doctor-button"
                                        onClick={async () => {
                                            setServicesLoaded(false);
                                            await loadServices();
                                        }}
                                    >
                                        {t("buttons.refresh")}
                                    </button>
                                }
                            />
                            {error && <div className="result error">{error}</div>}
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
                            <div className="info-footer-container">
                                <div className="package-info">
                                    <ServiceInfo service={selectedService} />
                                </div>
                                <div className="package-footer">{t("footers.services")}</div>
                            </div>
                        </>
                    )}
                    {view === "homebrew" && (
                        <HomebrewView
                            homebrewLog={homebrewLog}
                            homebrewVersion={homebrewVersion}
                            isUpToDate={homebrewUpdateStatus.isUpToDate}
                            latestVersion={homebrewUpdateStatus.latestVersion}
                            onClearLog={() => setHomebrewLog("")}
                            onUpdateHomebrew={async () => {
                                setHomebrewLog(t("dialogs.runningHomebrewUpdate"));

                                // Set up event listeners for live progress
                                const progressListener = onEvent("homebrewUpdateProgress", (progress: string) => {
                                    setHomebrewLog((prevLogs) => {
                                        if (!prevLogs) {
                                            return `${t("dialogs.homebrewUpdateLogs")}\n${progress}`;
                                        }
                                        return `${prevLogs}\n${progress}`;
                                    });
                                });

                                const completeListener = onEvent(
                                    "homebrewUpdateComplete",
                                    async (finalMessage: string) => {
                                        setHomebrewLog((prevLogs) => `${prevLogs}\n${finalMessage}`);

                                        // Refresh version after update
                                        try {
                                            const newVersion = await GetHomebrewVersion();
                                            setHomebrewVersion(newVersion);
                                            const updateInfo = await CheckHomebrewUpdate();
                                            if (updateInfo) {
                                                setHomebrewUpdateStatus({
                                                    isUpToDate: updateInfo.isUpToDate as boolean,
                                                    latestVersion: updateInfo.latestVersion as string,
                                                });
                                            }
                                        } catch (error) {
                                            console.error("Failed to refresh Homebrew version:", error);
                                        }

                                        // Clean up event listeners
                                        progressListener();
                                        completeListener();
                                    },
                                );

                                // Start the update process
                                await UpdateHomebrew();
                            }}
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
                            onScan={async () => {
                                setScanningVulnerabilities(true);
                                setVulnerabilityError(null);
                                try {
                                    const report = await GetBrewVulnerabilities();
                                    setVulnerabilityReport(report);
                                } catch (err) {
                                    setVulnerabilityError(String(err));
                                } finally {
                                    setScanningVulnerabilities(false);
                                }
                            }}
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
                            onClearLog={() => {
                                setDoctorLog("");
                                setDeprecatedFormulae([]);
                                setSelectedDeprecatedPackage(null);
                            }}
                            onRunDoctor={async () => {
                                setDoctorLog(t("dialogs.runningDoctor"));
                                setDeprecatedFormulae([]);
                                setSelectedDeprecatedPackage(null);
                                const result = await RunBrewDoctor();
                                setDoctorLog(result);
                                // Parse deprecated formulae from the output
                                const deprecated = await GetDeprecatedFormulae(result);
                                setDeprecatedFormulae(deprecated || []);
                            }}
                            onRunCommand={async (command: string) => {
                                setRunningDoctorCommand(command);
                                try {
                                    const commandResult = await ExecuteBrewDoctorCommand(command);
                                    const doctorResult = await RunBrewDoctor();
                                    setDoctorLog(
                                        `$ ${command}\n${commandResult}\n\n${t("dialogs.doctorAfterCommand")}\n${doctorResult}`,
                                    );
                                    const deprecated = await GetDeprecatedFormulae(doctorResult);
                                    setDeprecatedFormulae(deprecated || []);
                                    await handleRefreshPackages();
                                } catch (error) {
                                    toast.error(t("dialogs.doctorCommandFailed", { error: String(error) }));
                                } finally {
                                    setRunningDoctorCommand(null);
                                }
                            }}
                            onSelectDeprecated={handleSelectDeprecatedFormula}
                            onSelectDependency={handleSelectDependency}
                            onUninstallDeprecated={async (formula: string) => {
                                if (revealRunningUninstall()) return;
                                setSelectedPackage({ name: formula, installedVersion: "", isInstalled: true });
                                setUninstallIsCask(false);
                                setShowConfirm(true);
                            }}
                        />
                    )}
                    {view === "cleanup" && (
                        <CleanupView
                            cleanupLog={cleanupLog}
                            cleanupEstimate={cleanupEstimate}
                            onClearLog={() => setCleanupLog("")}
                            onRunDryRun={async () => {
                                setCleanupLog(t("dialogs.runningDryRun"));
                                const result = await RunBrewCleanupDryRun();
                                setCleanupLog(result);
                                // Refresh estimate after dry run
                                try {
                                    const estimate = await GetBrewCleanupDryRun();
                                    setCleanupEstimate(estimate);
                                } catch (error) {
                                    console.error("Failed to get cleanup estimate:", error);
                                }
                            }}
                            onRunCleanup={async () => {
                                setCleanupLog(t("dialogs.runningCleanup"));
                                const result = await RunBrewCleanup();
                                setCleanupLog(result);
                                // Clear estimate while recalculating
                                setCleanupEstimate("");
                                try {
                                    const estimate = await GetBrewCleanupDryRun();
                                    setCleanupEstimate(estimate);
                                } catch (error) {
                                    console.error("Failed to get cleanup estimate:", error);
                                }
                            }}
                            onRunAutoremoveDryRun={async () => {
                                setCleanupLog(t("dialogs.runningAutoremoveDryRun"));
                                setCleanupLog(await RunBrewAutoremoveDryRun());
                            }}
                            onRunAutoremove={async () => {
                                setCleanupLog(t("dialogs.runningAutoremove"));
                                setCleanupLog(await RunBrewAutoremove());
                                // Autoremove uninstalls formulae, so the installed list is stale now
                                await handleRefreshPackages();
                            }}
                            onCheckEstimate={async () => {
                                try {
                                    const estimate = await GetBrewCleanupDryRun();
                                    setCleanupEstimate(estimate);
                                } catch (error) {
                                    console.error("Failed to get cleanup estimate:", error);
                                    setCleanupEstimate("");
                                }
                            }}
                        />
                    )}
                    {view === "dashboard" && (
                        <Suspense fallback={null}>
                            <DashboardView
                                formulae={packages}
                                casks={casks}
                                updatablePackages={updatablePackages}
                                securityCount={vulnerabilityReport ? vulnerabilityReport.findings.length : -1}
                                loading={loading}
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
                            onRestore={handleRestoreSnapshot}
                            onDelete={handleDeleteSnapshot}
                            onReveal={handleRevealSnapshot}
                        />
                    )}
                    {view === "settings" && (
                        <SettingsView
                            onRefreshPackages={handleRefreshPackages}
                            onSortFavoritesToTopChange={setSortFavoritesToTop}
                        />
                    )}
                    <ConfirmDialog
                        open={showConfirm}
                        message={t("dialogs.confirmUninstall", { name: selectedPackage?.name })}
                        onConfirm={() => {
                            setUninstallDependents([]);
                            handleRemoveConfirmed();
                            setUninstallIsCask(false);
                        }}
                        onCancel={() => {
                            setShowConfirm(false);
                            setUninstallDependents([]);
                            setUninstallIsCask(false);
                        }}
                        confirmLabel={t("buttons.yesUninstall")}
                        destructive={true}
                        dependents={uninstallDependents}
                        checkboxLabel={uninstallIsCask ? t("dialogs.zapUninstall") : undefined}
                        checkboxHint={uninstallIsCask ? t("dialogs.zapUninstallHint") : undefined}
                        checkboxChecked={zapUninstall}
                        onCheckboxChange={uninstallIsCask ? handleToggleZapUninstall : undefined}
                        commandSpec={{
                            action: "uninstall",
                            targets: selectedPackage ? [packageTarget(selectedPackage)] : [],
                            isCask: uninstallIsCask,
                            zap: uninstallIsCask && zapUninstall,
                        }}
                    />
                    <ConfirmDialog
                        open={showInstallConfirm}
                        message={t("dialogs.confirmInstall", { name: selectedPackage?.name })}
                        onConfirm={() => handleInstallConfirmed()}
                        onCancel={() => setShowInstallConfirm(false)}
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
                        onCancel={() => setShowUpdateConfirm(false)}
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
                        onCancel={() => setShowUpdateAllConfirm(false)}
                        confirmLabel={t("buttons.yesUpdateAll")}
                        commandSpec={{ action: "upgrade-all", targets: [] }}
                    />
                    <ConfirmDialog
                        open={showUpdateSelectedConfirm}
                        message={t("dialogs.confirmUpdateSelected", { count: selectedTargets.length })}
                        onConfirm={handleUpdateSelectedConfirmed}
                        onCancel={() => setShowUpdateSelectedConfirm(false)}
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
                        onCancel={() => setShowUntapConfirm(false)}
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
                        open={appManagementBlockedApp !== null}
                        message={t("dialogs.appManagementRequired", { app: appManagementBlockedApp })}
                        onConfirm={() => {
                            setAppManagementBlockedApp(null);
                            void OpenAppManagementSettings();
                        }}
                        onCancel={() => setAppManagementBlockedApp(null)}
                        confirmLabel={t("buttons.openSystemSettings")}
                    />
                    <ConfirmDialog
                        open={adoptPrompt !== null}
                        message={adoptPromptMessage()}
                        onConfirm={() => void handleAdoptConfirmed()}
                        onCancel={() => setAdoptPrompt(null)}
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
                        onCancel={() => setBrewfilePreview(null)}
                    />
                    <LogDialog
                        open={brewfileLogs !== null && brewfileLogOpen}
                        title={brewfileLogTitle}
                        log={brewfileLogs}
                        isRunning={isBrewfileImportRunning}
                        onClose={handleCloseBrewfileLog}
                    />
                    <SnapshotNameDialog
                        open={showSnapshotNameDialog}
                        onConfirm={handleConfirmNewSnapshot}
                        onCancel={() => setShowSnapshotNameDialog(false)}
                    />
                    <ConfirmDialog
                        open={snapshotToRestore !== null}
                        message={t("dialogs.confirmRestoreSnapshot", {
                            name: snapshotToRestore?.label || snapshotToRestore?.fileName,
                        })}
                        onConfirm={handleConfirmRestoreSnapshot}
                        onCancel={() => setSnapshotToRestore(null)}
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
                        onCancel={() => setSnapshotToDelete(null)}
                        confirmLabel={t("snapshots.buttons.deleteConfirm")}
                        destructive={true}
                    />
                    <LogDialog
                        open={updateLogs !== null && !updateOp.isHidden}
                        title={getUpdateLogTitle()}
                        log={updateLogs}
                        isRunning={isUpdateRunning}
                        onClose={async () => {
                            // While brew is still running, only hide the dialog. Removing the
                            // listeners here would let the next update receive this one's
                            // output and completion (#542).
                            if (isUpdateRunning) {
                                updateOp.setIsHidden(true);
                                return;
                            }

                            // Clean up any pending event listeners (prevents duplicate listeners bug)
                            if (updateListenersRef.current.progress) updateListenersRef.current.progress();
                            if (updateListenersRef.current.complete) updateListenersRef.current.complete();
                            updateListenersRef.current = { progress: null, complete: null };

                            setUpdateLogs(null);
                            setUpdateLogTitle(null);
                            setCurrentlyUpdatingPackage(null);
                            // Refresh packages if this was an update all operation
                            if (isUpdateAllOperation) {
                                setIsUpdateAllOperation(false);
                                await handleRefreshPackages();
                            }
                        }}
                    />
                    <LogDialog
                        open={installLogs !== null && !installOp.isHidden}
                        title={installLogTitle ?? t("dialogs.installLogs")}
                        log={installLogs}
                        isRunning={isInstallRunning}
                        onClose={() => {
                            // While brew is still running, only hide the dialog (#542)
                            if (isInstallRunning) {
                                installOp.setIsHidden(true);
                                return;
                            }
                            setInstallLogs(null);
                            setInstallLogTitle(null);
                        }}
                    />
                    <LogDialog
                        open={uninstallLogs !== null && !uninstallOp.isHidden}
                        title={uninstallLogTitle ?? t("dialogs.uninstallLogs")}
                        log={uninstallLogs}
                        isRunning={isUninstallRunning}
                        onClose={() => {
                            // While brew is still running, only hide the dialog (#542)
                            if (isUninstallRunning) {
                                uninstallOp.setIsHidden(true);
                                return;
                            }
                            setUninstallLogs(null);
                            setUninstallLogTitle(null);
                        }}
                    />
                    <LogDialog
                        open={untapLogs !== null}
                        title={
                            selectedRepository
                                ? t("dialogs.untapLogs", { name: selectedRepository.name })
                                : t("dialogs.untapLogs")
                        }
                        log={untapLogs}
                        isRunning={false}
                        clickablePackages={untapLogPackages}
                        onPackageClick={handleUntapPackageClick}
                        onClose={() => {
                            setUntapLogs(null);
                            setUntapLogPackages([]);
                        }}
                    />
                    <LogDialog
                        open={tapLogs !== null}
                        title={
                            tappingRepository ? t("dialogs.tapLogs", { name: tappingRepository }) : t("dialogs.tapLogs")
                        }
                        log={tapLogs}
                        isRunning={false}
                        onClose={() => {
                            setTapLogs(null);
                            setTappingRepository(null);
                        }}
                    />
                    <TapInputDialog
                        open={showTapInput}
                        onConfirm={handleTapConfirmed}
                        onCancel={() => setShowTapInput(false)}
                    />
                    <PackageInfoDialog
                        open={!!infoLogs}
                        title={t("dialogs.packageInfo", { name: infoPackage?.name })}
                        packageEntry={infoPackage}
                        log={infoLogs}
                        isRunning={isInfoRunning}
                        onNavigateToOutdated={() => {
                            infoRequestIdRef.current++;
                            setInfoLogs(null);
                            setInfoPackage(null);
                            setIsInfoRunning(false);
                            setView("updatable");
                        }}
                        onSelectDependency={(dependencyName) => {
                            infoRequestIdRef.current++;
                            setInfoLogs(null);
                            setInfoPackage(null);
                            setIsInfoRunning(false);
                            handleSelectDependency(dependencyName);
                        }}
                        onClose={() => {
                            // Invalidate any pending info request (prevents dialog from reopening)
                            infoRequestIdRef.current++;
                            setInfoLogs(null);
                            setInfoPackage(null);
                            setIsInfoRunning(false);
                        }}
                    />
                    <LogDialog
                        open={infoRepository !== null}
                        title={t("dialogs.repositoryInfo", { name: infoRepository?.name || "" })}
                        log={repositoryInfoLogs}
                        onClose={() => {
                            repositoryInfoRequestIdRef.current++;
                            setRepositoryInfoLogs(null);
                            setInfoRepository(null);
                            setIsRepositoryInfoRunning(false);
                        }}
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
                        onClose={() => {
                            setServiceActionLogs(null);
                            setIsServiceActionRunning(false);
                        }}
                    />
                    <LogDialog
                        open={showServiceInfo}
                        title={t("dialogs.serviceInfo", { name: selectedService?.name || "" })}
                        log={serviceInfoLogs}
                        onClose={() => {
                            setServiceInfoLogs(null);
                            setShowServiceInfo(false);
                        }}
                        isRunning={false}
                    />
                    <LogDialog
                        open={showSessionLogs}
                        title={t("dialogs.sessionLogs")}
                        log={sessionLogs.join("\n")}
                        entries={sessionLogs}
                        appVersion={appVersion}
                        onClose={() => {
                            setShowSessionLogs(false);
                            setSessionLogs([]);
                        }}
                    />
                    <AboutDialog open={showAbout} onClose={() => setShowAbout(false)} appVersion={appVersion} />
                    <UpdateDialog
                        isOpen={showUpdate}
                        onClose={() => setShowUpdate(false)}
                        onUpdateNow={handleUpdateWailbrewNow}
                        onChecked={setAppUpdateInfo}
                    />
                    <RestartDialog isOpen={showRestart} onClose={() => setShowRestart(false)} />
                    <SponsorDialog
                        isOpen={sponsorPrompt.isPending && updateLogs === null && !showRestart}
                        updatedCount={sponsorPrompt.updatedCount}
                        onClose={sponsorPrompt.dismiss}
                    />
                    <ShortcutsDialog open={showShortcuts} onClose={() => setShowShortcuts(false)} />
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
                                    primary: "#4CAF50",
                                    secondary: "#fff",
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
