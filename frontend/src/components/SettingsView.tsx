import {
    Check,
    ChevronRight,
    Code2,
    Cpu,
    Eraser,
    FolderOpen,
    Globe,
    Home,
    Info,
    Languages,
    LayoutGrid,
    Loader2,
    Monitor,
    Network,
    Package,
    PanelTop,
    RefreshCw,
    RotateCcw,
    Search,
    Settings,
    Shield,
    Sparkles,
    Star,
    Sun,
    Terminal,
    Trash2,
    X,
    ZoomIn,
} from "lucide-react";
import type React from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import {
    CheckBrewLocation,
    GetAppVersion,
    GetAutoCleanupAfterUpgrade,
    GetAutoRelaunch,
    GetBrewPath,
    GetCaskAppDir,
    GetCustomCaskOpts,
    GetCustomOutdatedArgs,
    GetHomebrewVersion,
    GetKeepInMenuBar,
    GetLandingTab,
    GetMacOSReleaseName,
    GetMacOSVersion,
    GetMirrorSource,
    GetNoQuarantine,
    GetOutdatedFlag,
    GetProxy,
    GetSortFavoritesToTop,
    GetSystemArchitecture,
    GetUninstallCaskWithZap,
    SelectCaskAppDir,
    SetAutoCleanupAfterUpgrade,
    SetAutoRelaunch,
    SetBrewPath,
    SetCaskAppDir,
    SetCustomCaskOpts,
    SetCustomOutdatedArgs,
    SetKeepInMenuBar,
    SetLandingTab,
    SetMirrorSource,
    SetNoQuarantine,
    SetOutdatedFlag,
    SetProxy,
    SetSortFavoritesToTop,
    SetUninstallCaskWithZap,
    TestProxyConnection,
} from "../../bindings/WailBrew/app";

import { useTheme } from "../context/ThemeContext";
import { mapToSupportedLanguage, toIntlLocale } from "../i18n/languageUtils";
import { displaySizes, saveDisplaySize, useDisplaySize } from "../utils/displaySize";
import { LANDING_TABS } from "../utils/landingTabs";
import { isMacPlatform } from "../utils/shortcuts";
import ClipboardButton from "./ClipboardButton";
import ConfigDirectorySetting from "./ConfigDirectorySetting";
import { LANGUAGE_OPTIONS } from "./LanguageSwitcher";
import NotificationSettings from "./NotificationSettings";

interface SettingsViewProps {
    onRefreshPackages: () => void;
    onSortFavoritesToTopChange: (val: boolean) => void;
    cards: boolean;
    onPackageViewChange: (cards: boolean) => void;
    onClose: () => void;
    escapeDisabled?: boolean;
}

function isValidMirrorURL(value: string): boolean {
    if (!/^https?:\/\//i.test(value) || /[?#\\\s]/.test(value)) return false;
    try {
        const url = new URL(value);
        const authority = value.split("/")[2];
        return Boolean(authority && url.hostname) && !url.username && !url.password && !authority.includes("@");
    } catch {
        return false;
    }
}

const SETTINGS_CATEGORIES = [
    { id: "general", icon: Settings },
    { id: "packages", icon: Package },
    { id: "network", icon: Globe },
    { id: "advanced", icon: Terminal },
] as const;

function SettingsGroup({
    title,
    children,
    action,
}: {
    title: string;
    children: React.ReactNode;
    action?: React.ReactNode;
}) {
    return (
        <div className="settings-group">
            <div className="settings-group-heading">
                <h3 className="settings-group-title">{title}</h3>
                {action}
            </div>
            <div className="settings-group-rows">{children}</div>
        </div>
    );
}

function SettingsInfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
    return (
        <div className="settings-card settings-info-row">
            <div className="settings-card-header">
                <div className="settings-card-icon" aria-hidden="true">
                    {icon}
                </div>
                <div className="settings-card-info">
                    <h3>{label}</h3>
                </div>
                <span className="settings-readonly-value">{value}</span>
            </div>
        </div>
    );
}

function SettingsSelectRow({
    id,
    icon,
    label,
    description,
    value,
    onChange,
    disabled,
    children,
}: {
    id: string;
    icon: React.ReactNode;
    label: string;
    description?: string;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    children: React.ReactNode;
}) {
    return (
        <div className="settings-card settings-direct-row">
            <div className="settings-card-header">
                <div className="settings-card-icon" aria-hidden="true">
                    {icon}
                </div>
                <div className="settings-card-info">
                    <label className="settings-direct-label" htmlFor={id}>
                        {label}
                    </label>
                    {description && <span className="settings-card-value">{description}</span>}
                </div>
                <select
                    id={id}
                    className="settings-direct-select"
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    disabled={disabled}
                >
                    {children}
                </select>
            </div>
        </div>
    );
}

const SettingsView: React.FC<SettingsViewProps> = ({
    onRefreshPackages,
    onSortFavoritesToTopChange,
    cards,
    onPackageViewChange,
    onClose,
    escapeDisabled = false,
}) => {
    const { t, i18n } = useTranslation();
    const { preference, setPreference } = useTheme();
    const displaySize = useDisplaySize();
    useEffect(() => {
        if (escapeDisabled) return;
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || event.repeat || event.defaultPrevented) return;
            // Modal dialogs have their own Escape handling and take priority.
            if (document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden])')) return;
            event.preventDefault();
            onClose();
        };
        window.addEventListener("keydown", handleEscape);
        return () => window.removeEventListener("keydown", handleEscape);
    }, [escapeDisabled, onClose]);
    const [category, setCategory] = useState<(typeof SETTINGS_CATEGORIES)[number]["id"]>("general");
    const panelScrollRef = useRef<HTMLDivElement>(null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: reset scroll when the visible category changes
    useEffect(() => {
        if (panelScrollRef.current) panelScrollRef.current.scrollTop = 0;
    }, [category]);
    const [brewPath, setBrewPath] = useState<string>("");
    const [newBrewPath, setNewBrewPath] = useState<string>("");
    const [loading, setLoading] = useState<boolean>(true);
    const [saving, setSaving] = useState<boolean>(false);
    const [isBrewPathExpanded, setIsBrewPathExpanded] = useState<boolean>(false);
    const [isMirrorSourceExpanded, setIsMirrorSourceExpanded] = useState<boolean>(false);
    const [isOutdatedFlagExpanded, setIsOutdatedFlagExpanded] = useState<boolean>(false);
    const [isCaskAppDirExpanded, setIsCaskAppDirExpanded] = useState<boolean>(false);
    const [isAdvancedOptsExpanded, setIsAdvancedOptsExpanded] = useState<boolean>(false);
    const [mirrorSource, setMirrorSource] = useState<string>("official");
    const [customBottleDomain, setCustomBottleDomain] = useState<string>("");
    const [savedMirrorDomain, setSavedMirrorDomain] = useState<string | null>(null);
    const [loadingMirror, setLoadingMirror] = useState(true);
    const [savingMirror, setSavingMirror] = useState<boolean>(false);
    const [outdatedFlag, setOutdatedFlag] = useState<string>("greedy-auto-updates");
    const [newOutdatedFlag, setNewOutdatedFlag] = useState<string>("greedy-auto-updates");
    const [savingOutdatedFlag, setSavingOutdatedFlag] = useState<boolean>(false);
    const [caskAppDir, setCaskAppDir] = useState<string>("");
    const [newCaskAppDir, setNewCaskAppDir] = useState<string>("");
    const [savingCaskAppDir, setSavingCaskAppDir] = useState<boolean>(false);
    const [customCaskOpts, setCustomCaskOpts] = useState<string>("");
    const [newCustomCaskOpts, setNewCustomCaskOpts] = useState<string>("");
    const [savingCustomCaskOpts, setSavingCustomCaskOpts] = useState<boolean>(false);
    const [customOutdatedArgs, setCustomOutdatedArgs] = useState<string>("");
    const [newCustomOutdatedArgs, setNewCustomOutdatedArgs] = useState<string>("");
    const [savingCustomOutdatedArgs, setSavingCustomOutdatedArgs] = useState<boolean>(false);
    const [macOSVersion, setMacOSVersion] = useState<string>("");
    const [macOSReleaseName, setMacOSReleaseName] = useState<string>("");
    const [systemArchitecture, setSystemArchitecture] = useState<string>("");
    const [homebrewVersion, setHomebrewVersion] = useState<string>("");
    const [appVersion, setAppVersion] = useState<string>("");
    const [systemInfoLoaded, setSystemInfoLoaded] = useState(false);

    const [proxy, setProxy] = useState<string>("");
    const [newProxy, setNewProxy] = useState<string>("");
    const [savingProxy, setSavingProxy] = useState<boolean>(false);
    const [isProxyExpanded, setIsProxyExpanded] = useState<boolean>(false);
    const [testProxyUrl, setTestProxyUrl] = useState<string>("https://brew.sh");
    const [testingProxy, setTestingProxy] = useState<boolean>(false);
    const [testProxyResult, setTestProxyResult] = useState<{ success: boolean; message: string } | null>(null);

    const [landingTab, setLandingTab] = useState<string>("installed");
    const [savingLandingTab, setSavingLandingTab] = useState<boolean>(false);

    const [noQuarantine, setNoQuarantine] = useState<boolean>(false);
    const [autoRelaunch, setAutoRelaunch] = useState<boolean>(true);
    const [autoCleanup, setAutoCleanup] = useState<boolean>(false);
    const [uninstallCaskWithZap, setUninstallCaskWithZap] = useState<boolean>(false);
    const [sortFavoritesToTop, setSortFavoritesToTop] = useState<boolean>(false);
    const [keepInMenuBar, setKeepInMenuBar] = useState<boolean>(false);

    const loadSettings = useEffectEvent(() => {
        loadCurrentBrewPath();
        loadCurrentMirrorSource();
        loadCurrentOutdatedFlag();
        loadCurrentCaskAppDir();
        loadCustomCaskOpts();
        loadCustomOutdatedArgs();
        loadSystemInfo();
        loadCurrentProxy();
        loadLandingTab();
        loadNoQuarantine();
        loadAutoRelaunch();
        loadAutoCleanup();
        loadUninstallCaskWithZap();
        loadSortFavoritesToTop();
        loadKeepInMenuBar();
    });

    useEffect(() => {
        loadSettings();
    }, []);

    const loadCurrentBrewPath = async () => {
        try {
            setLoading(true);
            const currentPath = await GetBrewPath();
            setBrewPath(currentPath);
            setNewBrewPath(currentPath);
        } catch (error) {
            console.error("Failed to get brew path:", error);
            toast.error(t("settings.errors.failedToGetPath"));
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (newBrewPath.trim() === "") {
            toast.error(t("settings.errors.emptyPath"));
            return;
        }

        if (newBrewPath === brewPath) {
            toast.success(t("settings.messages.noChanges"));
            return;
        }

        try {
            setSaving(true);
            await SetBrewPath(newBrewPath.trim());
            setBrewPath(newBrewPath.trim());
            toast.success(t("settings.messages.pathUpdated"));
            onRefreshPackages();
        } catch (error) {
            console.error("Failed to set brew path:", error);
            toast.error(t("settings.errors.invalidPath"));
            setNewBrewPath(brewPath);
        } finally {
            setSaving(false);
        }
    };

    const handleReset = () => {
        setNewBrewPath(brewPath);
        toast.success(t("settings.messages.pathReset"));
    };

    const handleDetectPath = async () => {
        // Try the smart discovery first (queries the login shell + known
        // locations), so custom HOMEBREW_PREFIX installs are found too.
        try {
            const suggestion = await CheckBrewLocation();
            if (suggestion?.suggestedPath) {
                await SetBrewPath(suggestion.suggestedPath);
                setNewBrewPath(suggestion.suggestedPath);
                setBrewPath(suggestion.suggestedPath);
                toast.success(t("settings.messages.pathDetected", { path: suggestion.suggestedPath }));
                onRefreshPackages();
                return;
            }
        } catch (error) {
            console.log("Smart brew detection failed, falling back to known paths:", error);
        }

        const commonPaths = [
            "/opt/workbrew/bin/brew",
            "/opt/homebrew/bin/brew",
            "/usr/local/bin/brew",
            "/home/linuxbrew/.linuxbrew/bin/brew",
        ];

        for (const path of commonPaths) {
            try {
                await SetBrewPath(path);
                setNewBrewPath(path);
                setBrewPath(path);
                toast.success(t("settings.messages.pathDetected", { path }));
                onRefreshPackages();
                return;
            } catch (error) {
                console.log(`Failed to set path ${path}:`, error);
            }
        }

        toast.error(t("settings.errors.autoDetectionFailed"));
    };

    const loadCurrentProxy = async () => {
        try {
            const currentProxy = await GetProxy();
            setProxy(currentProxy);
            setNewProxy(currentProxy);
        } catch (error) {
            console.error("Failed to get proxy:", error);
        }
    };

    const handleSaveProxy = async () => {
        const trimmedProxy = newProxy.trim();
        if (trimmedProxy === proxy) {
            toast.success(t("settings.messages.noChanges"));
            return;
        }

        try {
            setSavingProxy(true);
            await SetProxy(trimmedProxy);
            setProxy(trimmedProxy);
            setNewProxy(trimmedProxy);
            toast.success(t("settings.messages.proxyUpdated"));
            onRefreshPackages();
        } catch (error) {
            console.error("Failed to set proxy:", error);
            toast.error(t("settings.errors.failedToSetProxy"));
            setNewProxy(proxy);
        } finally {
            setSavingProxy(false);
        }
    };

    const handleResetProxy = () => {
        setNewProxy(proxy);
    };

    const handleTestProxy = async () => {
        if (!testProxyUrl.trim()) {
            toast.error(t("settings.errors.emptyTestUrl"));
            return;
        }

        try {
            setTestingProxy(true);
            setTestProxyResult(null);

            const proxyToTest = newProxy.trim() || proxy;
            if (!proxyToTest) {
                toast.error(t("settings.errors.emptyProxyForTest"));
                setTestingProxy(false);
                return;
            }

            const result = await TestProxyConnection(proxyToTest, testProxyUrl.trim());
            setTestProxyResult({ success: true, message: result });
            toast.success(t("settings.messages.proxyTestSuccess"));
        } catch (error) {
            console.error("Proxy test failed:", error);
            setTestProxyResult({
                success: false,
                message: (error instanceof Error && error.message) || String(error),
            });
            toast.error(t("settings.errors.proxyTestFailed"));
        } finally {
            setTestingProxy(false);
        }
    };

    const loadCurrentMirrorSource = async () => {
        try {
            setLoadingMirror(true);
            const currentMirror = await GetMirrorSource();
            applySavedMirrorDomain(currentMirror.bottleDomain ?? "");
        } catch (error) {
            console.error("Failed to get mirror source:", error);
        } finally {
            setLoadingMirror(false);
        }
    };

    const getKnownMirrors = () => {
        return [
            {
                id: "official",
                name: t("settings.mirrorSource.mirrors.official"),
                bottleDomain: "",
            },
            {
                id: "tsinghua",
                name: t("settings.mirrorSource.mirrors.tsinghua"),
                bottleDomain: "https://mirrors.tuna.tsinghua.edu.cn/homebrew-bottles",
            },
            {
                id: "aliyun",
                name: t("settings.mirrorSource.mirrors.aliyun"),
                bottleDomain: "https://mirrors.aliyun.com/homebrew/homebrew-bottles",
            },
            {
                id: "ustc",
                name: t("settings.mirrorSource.mirrors.ustc"),
                bottleDomain: "https://mirrors.ustc.edu.cn/homebrew-bottles",
            },
            {
                id: "tencent",
                name: t("settings.mirrorSource.mirrors.tencent"),
                bottleDomain: "https://mirrors.cloud.tencent.com/homebrew/homebrew-bottles",
            },
        ];
    };

    const applySavedMirrorDomain = (domain: string) => {
        const preset = getKnownMirrors().find((mirror) => mirror.bottleDomain === domain);
        setSavedMirrorDomain(domain);
        setMirrorSource(preset?.id ?? "custom");
        setCustomBottleDomain(preset ? "" : domain);
    };

    const selectedMirrorDomain =
        getKnownMirrors().find((mirror) => mirror.id === mirrorSource)?.bottleDomain ??
        customBottleDomain.trim().replace(/\/+$/, "");
    const validMirror = mirrorSource !== "custom" || isValidMirrorURL(customBottleDomain.trim());
    const mirrorChanged = selectedMirrorDomain !== savedMirrorDomain;

    const handleSaveMirrorSource = async () => {
        if (savedMirrorDomain === null || !validMirror || !mirrorChanged || savingMirror) return;
        try {
            setSavingMirror(true);
            await SetMirrorSource(selectedMirrorDomain);
            applySavedMirrorDomain(selectedMirrorDomain);
            toast.success(t("settings.messages.mirrorSourceUpdated"));
        } catch (error) {
            console.error("Failed to set mirror source:", error);
            toast.error(t("settings.errors.failedToSetMirrorSource"));
        } finally {
            setSavingMirror(false);
        }
    };

    const handleResetMirrorSource = () => {
        if (savedMirrorDomain === null) {
            void loadCurrentMirrorSource();
            return;
        }
        applySavedMirrorDomain(savedMirrorDomain);
        toast.success(t("settings.messages.mirrorSourceReset"));
    };

    const loadCurrentOutdatedFlag = async () => {
        try {
            const currentFlag = await GetOutdatedFlag();
            setOutdatedFlag(currentFlag);
            setNewOutdatedFlag(currentFlag);
        } catch (error) {
            console.error("Failed to get outdated flag:", error);
        }
    };

    const handleSaveOutdatedFlag = async () => {
        if (newOutdatedFlag === outdatedFlag) {
            toast.success(t("settings.messages.noChanges"));
            return;
        }

        try {
            setSavingOutdatedFlag(true);
            await SetOutdatedFlag(newOutdatedFlag);
            setOutdatedFlag(newOutdatedFlag);
            toast.success(t("settings.messages.outdatedFlagUpdated"));
            onRefreshPackages();
        } catch (error) {
            console.error("Failed to set outdated flag:", error);
            toast.error(t("settings.errors.failedToSetOutdatedFlag"));
            setNewOutdatedFlag(outdatedFlag);
        } finally {
            setSavingOutdatedFlag(false);
        }
    };

    const handleResetOutdatedFlag = () => {
        setNewOutdatedFlag(outdatedFlag);
        toast.success(t("settings.messages.outdatedFlagReset"));
    };

    const getOutdatedFlagLabel = (flag: string) => {
        switch (flag) {
            case "none":
                return t("settings.outdatedFlag.options.none");
            case "greedy":
                return t("settings.outdatedFlag.options.greedy");
            case "greedy-auto-updates":
                return t("settings.outdatedFlag.options.greedyAutoUpdates");
            default:
                return flag;
        }
    };

    const loadCurrentCaskAppDir = async () => {
        try {
            const currentDir = await GetCaskAppDir();
            setCaskAppDir(currentDir);
            setNewCaskAppDir(currentDir);
        } catch (error) {
            console.error("Failed to get cask app directory:", error);
            setCaskAppDir("");
            setNewCaskAppDir("");
        }
    };

    const handleSaveCaskAppDir = async () => {
        const trimmedDir = newCaskAppDir.trim();
        if (trimmedDir === caskAppDir) {
            toast.success(t("settings.messages.noChanges"));
            return;
        }

        try {
            setSavingCaskAppDir(true);
            await SetCaskAppDir(trimmedDir);
            setCaskAppDir(trimmedDir);
            setNewCaskAppDir(trimmedDir);
            toast.success(t("settings.messages.caskAppDirUpdated"));
            onRefreshPackages();
        } catch (error) {
            console.error("Failed to set cask app directory:", error);
            toast.error(t("settings.errors.failedToSetCaskAppDir"));
            setNewCaskAppDir(caskAppDir);
        } finally {
            setSavingCaskAppDir(false);
        }
    };

    const handleResetCaskAppDir = () => {
        setNewCaskAppDir(caskAppDir);
    };

    const handleSelectCaskAppDir = async () => {
        try {
            const selectedDir = await SelectCaskAppDir();
            if (selectedDir) {
                setNewCaskAppDir(selectedDir);
            }
        } catch (error) {
            console.error("Failed to select directory:", error);
            toast.error(t("settings.errors.failedToSelectDirectory"));
        }
    };

    const loadCustomCaskOpts = async () => {
        try {
            const currentOpts = await GetCustomCaskOpts();
            setCustomCaskOpts(currentOpts);
            setNewCustomCaskOpts(currentOpts);
        } catch (error) {
            console.error("Failed to get custom cask options:", error);
            setCustomCaskOpts("");
            setNewCustomCaskOpts("");
        }
    };

    const handleSaveCustomCaskOpts = async () => {
        const trimmedOpts = newCustomCaskOpts.trim();
        if (trimmedOpts === customCaskOpts) {
            toast.success(t("settings.messages.noChanges"));
            return;
        }

        try {
            setSavingCustomCaskOpts(true);
            await SetCustomCaskOpts(trimmedOpts);
            setCustomCaskOpts(trimmedOpts);
            setNewCustomCaskOpts(trimmedOpts);
            toast.success(t("settings.messages.customCaskOptsUpdated"));
            onRefreshPackages();
        } catch (error) {
            console.error("Failed to set custom cask options:", error);
            toast.error(t("settings.errors.failedToSetCustomCaskOpts"));
            setNewCustomCaskOpts(customCaskOpts);
        } finally {
            setSavingCustomCaskOpts(false);
        }
    };

    const handleResetCustomCaskOpts = () => {
        setNewCustomCaskOpts(customCaskOpts);
    };

    const loadCustomOutdatedArgs = async () => {
        try {
            const currentArgs = await GetCustomOutdatedArgs();
            setCustomOutdatedArgs(currentArgs);
            setNewCustomOutdatedArgs(currentArgs);
        } catch (error) {
            console.error("Failed to get custom outdated args:", error);
            setCustomOutdatedArgs("");
            setNewCustomOutdatedArgs("");
        }
    };

    const handleSaveCustomOutdatedArgs = async () => {
        const trimmedArgs = newCustomOutdatedArgs.trim();
        if (trimmedArgs === customOutdatedArgs) {
            toast.success(t("settings.messages.noChanges"));
            return;
        }

        try {
            setSavingCustomOutdatedArgs(true);
            await SetCustomOutdatedArgs(trimmedArgs);
            setCustomOutdatedArgs(trimmedArgs);
            setNewCustomOutdatedArgs(trimmedArgs);
            toast.success(t("settings.messages.customOutdatedArgsUpdated"));
            onRefreshPackages();
        } catch (error) {
            console.error("Failed to set custom outdated args:", error);
            toast.error(t("settings.errors.failedToSetCustomOutdatedArgs"));
            setNewCustomOutdatedArgs(customOutdatedArgs);
        } finally {
            setSavingCustomOutdatedArgs(false);
        }
    };

    const handleResetCustomOutdatedArgs = () => {
        setNewCustomOutdatedArgs(customOutdatedArgs);
    };

    const loadSystemInfo = async () => {
        try {
            const [version, releaseName, architecture, brewVersion, wailbrewVersion] = await Promise.all([
                GetMacOSVersion().catch(() => ""),
                GetMacOSReleaseName().catch(() => ""),
                GetSystemArchitecture().catch(() => ""),
                GetHomebrewVersion().catch(() => ""),
                GetAppVersion().catch(() => ""),
            ]);
            setMacOSVersion(version);
            setMacOSReleaseName(releaseName);
            setSystemArchitecture(architecture);
            setHomebrewVersion(brewVersion);
            setAppVersion(wailbrewVersion);
        } catch (error) {
            console.error("Failed to get system info:", error);
        } finally {
            setSystemInfoLoaded(true);
        }
    };

    const osValue =
        macOSVersion || macOSReleaseName
            ? ["macOS", macOSReleaseName, macOSVersion].filter(Boolean).join(" ")
            : t("common.notAvailable");
    const chipValue =
        systemArchitecture === "arm64"
            ? "Apple Silicon (arm64)"
            : systemArchitecture === "amd64" || systemArchitecture === "x86_64"
              ? "Intel (x86_64)"
              : systemArchitecture || t("common.notAvailable");
    const brewValue = homebrewVersion || t("common.notAvailable");
    const appValue = appVersion || t("common.notAvailable");

    // Fixed support labels work across locales. Only public version and
    // architecture values are copied, never paths or configuration.
    const systemInfoText = [
        `OS: ${osValue}`,
        `Chip: ${chipValue}`,
        `Homebrew: ${brewValue}`,
        `WailBrew: ${appValue}`,
    ].join("\n");

    const percentFormat = new Intl.NumberFormat(
        toIntlLocale(mapToSupportedLanguage(i18n.resolvedLanguage ?? i18n.language)),
        { style: "percent" },
    );
    const landingTabOptions = LANDING_TABS.map(({ id, labelKey }) => ({ id, label: t(labelKey) }));

    const loadLandingTab = async () => {
        try {
            const tab = await GetLandingTab();
            setLandingTab(tab);
        } catch (error) {
            console.error("Failed to get landing tab:", error);
        }
    };

    const handleSaveLandingTab = async (value: string) => {
        if (value === landingTab) {
            toast.success(t("settings.messages.noChanges"));
            return;
        }
        try {
            setSavingLandingTab(true);
            await SetLandingTab(value);
            setLandingTab(value);
            toast.success(t("settings.messages.landingTabUpdated"));
        } catch (error) {
            console.error("Failed to set landing tab:", error);
            toast.error(t("settings.errors.failedToSetLandingTab"));
        } finally {
            setSavingLandingTab(false);
        }
    };

    const loadNoQuarantine = async () => {
        try {
            const val = await GetNoQuarantine();
            setNoQuarantine(val);
        } catch (error) {
            console.error("Failed to get no-quarantine setting:", error);
        }
    };

    const handleToggleNoQuarantine = async () => {
        const newVal = !noQuarantine;
        try {
            await SetNoQuarantine(newVal);
            setNoQuarantine(newVal);
        } catch (error) {
            console.error("Failed to set no-quarantine:", error);
            toast.error(String(error));
        }
    };

    const loadAutoRelaunch = async () => {
        try {
            const val = await GetAutoRelaunch();
            setAutoRelaunch(val);
        } catch (error) {
            console.error("Failed to get auto-relaunch setting:", error);
        }
    };

    const handleToggleAutoRelaunch = async () => {
        const newVal = !autoRelaunch;
        try {
            await SetAutoRelaunch(newVal);
            setAutoRelaunch(newVal);
        } catch (error) {
            console.error("Failed to set auto-relaunch:", error);
            toast.error(String(error));
        }
    };

    const loadAutoCleanup = async () => {
        try {
            const val = await GetAutoCleanupAfterUpgrade();
            setAutoCleanup(val);
        } catch (error) {
            console.error("Failed to get auto-cleanup setting:", error);
        }
    };

    const handleToggleAutoCleanup = async () => {
        const newVal = !autoCleanup;
        try {
            await SetAutoCleanupAfterUpgrade(newVal);
            setAutoCleanup(newVal);
        } catch (error) {
            console.error("Failed to set auto-cleanup:", error);
            toast.error(String(error));
        }
    };

    const loadUninstallCaskWithZap = async () => {
        try {
            const val = await GetUninstallCaskWithZap();
            setUninstallCaskWithZap(val);
        } catch (error) {
            console.error("Failed to get zap uninstall setting:", error);
        }
    };

    const handleToggleUninstallCaskWithZap = async () => {
        const newVal = !uninstallCaskWithZap;
        try {
            await SetUninstallCaskWithZap(newVal);
            setUninstallCaskWithZap(newVal);
        } catch (error) {
            console.error("Failed to set zap uninstall setting:", error);
            toast.error(String(error));
        }
    };

    const loadSortFavoritesToTop = async () => {
        try {
            const val = await GetSortFavoritesToTop();
            setSortFavoritesToTop(val);
        } catch (error) {
            console.error("Failed to get sort-favorites-to-top setting:", error);
        }
    };

    const handleToggleSortFavoritesToTop = async () => {
        const newVal = !sortFavoritesToTop;
        try {
            await SetSortFavoritesToTop(newVal);
            setSortFavoritesToTop(newVal);
            onSortFavoritesToTopChange(newVal);
        } catch (error) {
            console.error("Failed to set sort-favorites-to-top setting:", error);
            toast.error(String(error));
        }
    };

    const loadKeepInMenuBar = async () => {
        try {
            const val = await GetKeepInMenuBar();
            setKeepInMenuBar(val);
        } catch (error) {
            console.error("Failed to get keep-in-menu-bar setting:", error);
        }
    };

    const handleToggleKeepInMenuBar = async () => {
        const newVal = !keepInMenuBar;
        try {
            await SetKeepInMenuBar(newVal);
            setKeepInMenuBar(newVal);
        } catch (error) {
            console.error("Failed to set keep-in-menu-bar setting:", error);
            toast.error(String(error));
        }
    };

    const getMirrorDisplayName = () => {
        if (loadingMirror) return t("settings.loading");
        if (savedMirrorDomain === null) return t("common.notAvailable");
        return getKnownMirrors().find((m) => m.bottleDomain === savedMirrorDomain)?.name ?? savedMirrorDomain;
    };

    const header = (
        <div className="settings-header-modern">
            <div className="settings-header-text">
                <h2>{t("settings.title")}</h2>
                {loading && <p>{t("settings.loading")}</p>}
            </div>
            <div className="settings-header-actions">
                <button
                    type="button"
                    className="settings-close-button"
                    onClick={onClose}
                    aria-label={t("buttons.close")}
                    aria-keyshortcuts="Escape"
                    title={`${t("buttons.close")} (Esc)`}
                >
                    <X size={18} />
                </button>
            </div>
        </div>
    );

    if (loading) {
        return (
            <div className="settings-view-modern">
                {header}
                <div className="settings-loading">
                    <Loader2 className="spin" size={32} />
                </div>
            </div>
        );
    }

    return (
        <div className="settings-view-modern">
            {header}

            <div className="settings-tabs" role="tablist" aria-label={t("settings.title")}>
                {SETTINGS_CATEGORIES.map(({ id, icon: Icon }, index) => (
                    <button
                        key={id}
                        id={`settings-tab-${id}`}
                        className="settings-tab"
                        type="button"
                        role="tab"
                        aria-selected={category === id}
                        aria-controls={`settings-panel-${id}`}
                        tabIndex={category === id ? 0 : -1}
                        onClick={() => setCategory(id)}
                        onKeyDown={(event) => {
                            const last = SETTINGS_CATEGORIES.length - 1;
                            const rtl = document.documentElement.dir === "rtl";
                            const next =
                                event.key === (rtl ? "ArrowLeft" : "ArrowRight")
                                    ? (index + 1) % SETTINGS_CATEGORIES.length
                                    : event.key === (rtl ? "ArrowRight" : "ArrowLeft")
                                      ? (index + last) % SETTINGS_CATEGORIES.length
                                      : event.key === "Home"
                                        ? 0
                                        : event.key === "End"
                                          ? last
                                          : null;
                            if (next === null) return;
                            event.preventDefault();
                            const target = SETTINGS_CATEGORIES[next].id;
                            setCategory(target);
                            document.getElementById(`settings-tab-${target}`)?.focus();
                        }}
                    >
                        <Icon size={17} aria-hidden="true" />
                        {t(`settings.categories.${id}`)}
                    </button>
                ))}
            </div>
            <div className="settings-cards-container" ref={panelScrollRef}>
                <section
                    id="settings-panel-general"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-tab-general"
                    hidden={category !== "general"}
                >
                    <SettingsGroup title={t("settings.categories.appearance")}>
                        <SettingsSelectRow
                            id="settings-theme"
                            icon={<Sun size={18} />}
                            label={t("settings.categories.theme")}
                            value={preference}
                            onChange={(value) => {
                                if (value === "system" || value === "light" || value === "dark") setPreference(value);
                            }}
                        >
                            <option value="system">{t("settings.categories.system")}</option>
                            <option value="light">{t("settings.categories.light")}</option>
                            <option value="dark">{t("settings.categories.dark")}</option>
                        </SettingsSelectRow>
                        <SettingsSelectRow
                            id="settings-language"
                            icon={<Languages size={18} />}
                            label={t("language.switchLanguage")}
                            value={mapToSupportedLanguage(i18n.resolvedLanguage ?? i18n.language)}
                            onChange={(value) => {
                                void i18n.changeLanguage(value).catch((error) => {
                                    console.error("Failed to change frontend language:", error);
                                });
                            }}
                        >
                            {Object.entries(LANGUAGE_OPTIONS).map(([code, { nameKey }]) => (
                                <option key={code} value={code}>
                                    {t(nameKey)}
                                </option>
                            ))}
                        </SettingsSelectRow>
                        <SettingsSelectRow
                            id="settings-display-size"
                            icon={<ZoomIn size={18} />}
                            label={t("settings.displaySize.title")}
                            value={String(displaySize)}
                            onChange={(value) => saveDisplaySize(Number(value))}
                        >
                            {displaySizes().map((size) => (
                                <option key={size} value={size}>
                                    {percentFormat.format(size / 100)}
                                </option>
                            ))}
                        </SettingsSelectRow>
                    </SettingsGroup>
                    <SettingsGroup title={t("settings.categories.behavior")}>
                        <SettingsSelectRow
                            id="settings-landing-tab"
                            icon={<Home size={18} />}
                            label={t("settings.landingTab.title")}
                            description={t("settings.landingTab.description")}
                            value={landingTab}
                            onChange={(value) => {
                                void handleSaveLandingTab(value);
                            }}
                            disabled={savingLandingTab}
                        >
                            {landingTabOptions.map((option) => (
                                <option key={option.id} value={option.id}>
                                    {option.label}
                                </option>
                            ))}
                        </SettingsSelectRow>
                        <SettingsSelectRow
                            id="settings-package-view"
                            icon={<LayoutGrid size={18} />}
                            label={t("settings.categories.packageView")}
                            value={cards ? "cards" : "list"}
                            onChange={(value) => onPackageViewChange(value === "cards")}
                        >
                            <option value="list">{t("buttons.listView")}</option>
                            <option value="cards">{t("buttons.cardView")}</option>
                        </SettingsSelectRow>
                        {/* Sort Favorites to Top Toggle Card */}
                        <div className="settings-card settings-switch-row">
                            <div className="settings-card-header">
                                <div className="settings-card-icon">
                                    <Star size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.sortFavoritesToTop.title")}</h3>
                                    <span className="settings-card-value">
                                        {t("settings.sortFavoritesToTop.description")}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className={`settings-toggle ${sortFavoritesToTop ? "active" : ""}`}
                                    onClick={handleToggleSortFavoritesToTop}
                                    aria-checked={sortFavoritesToTop}
                                    role="switch"
                                    aria-label={t("settings.sortFavoritesToTop.title")}
                                    id="settings-sort-favorites-toggle"
                                />
                            </div>
                        </div>
                        {/* Keep Running in Menu Bar Toggle Card (macOS only) */}
                        {isMacPlatform() && (
                            <div className="settings-card settings-switch-row">
                                <div className="settings-card-header">
                                    <div className="settings-card-icon">
                                        <PanelTop size={20} />
                                    </div>
                                    <div className="settings-card-info">
                                        <h3>{t("settings.keepInMenuBar.title")}</h3>
                                        <span className="settings-card-value">
                                            {t("settings.keepInMenuBar.description")}
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        className={`settings-toggle ${keepInMenuBar ? "active" : ""}`}
                                        onClick={handleToggleKeepInMenuBar}
                                        aria-checked={keepInMenuBar}
                                        role="switch"
                                        aria-label={t("settings.keepInMenuBar.title")}
                                        id="settings-keep-in-menu-bar-toggle"
                                    />
                                </div>
                            </div>
                        )}
                    </SettingsGroup>
                    {isMacPlatform() && (
                        <SettingsGroup title={t("settings.notifications.heading")}>
                            <NotificationSettings />
                        </SettingsGroup>
                    )}
                    <SettingsGroup
                        title={t("settings.categories.systemInfo")}
                        action={
                            <ClipboardButton
                                value={systemInfoText}
                                className="settings-group-action"
                                disabled={!systemInfoLoaded}
                                label={t("settings.categories.copySystemInfo")}
                                text={t("settings.categories.copySystemInfo")}
                                successLabel={t("settings.categories.systemInfoCopied")}
                                errorLabel={t("settings.categories.systemInfoCopyFailed")}
                                showFeedbackText
                            />
                        }
                    >
                        <SettingsInfoRow
                            icon={<Monitor size={18} />}
                            label={t("settings.categories.operatingSystem")}
                            value={osValue}
                        />
                        <SettingsInfoRow
                            icon={<Cpu size={18} />}
                            label={t("settings.categories.chip")}
                            value={chipValue}
                        />
                        <SettingsInfoRow
                            icon={<Terminal size={18} />}
                            label={t("settings.categories.homebrewVersion")}
                            value={brewValue}
                        />
                        <SettingsInfoRow
                            icon={<Package size={18} />}
                            label={t("settings.categories.wailbrewVersion")}
                            value={appValue}
                        />
                    </SettingsGroup>
                </section>
                <section
                    id="settings-panel-packages"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-tab-packages"
                    hidden={category !== "packages"}
                >
                    <SettingsGroup title={t("settings.categories.updates")}>
                        {/* Auto-Cleanup After Upgrade Toggle Card */}
                        <div className="settings-card settings-switch-row">
                            <div className="settings-card-header">
                                <div className="settings-card-icon">
                                    <Trash2 size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.autoCleanupAfterUpgrade.title")}</h3>
                                    <span className="settings-card-value">
                                        {t("settings.autoCleanupAfterUpgrade.description")}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className={`settings-toggle ${autoCleanup ? "active" : ""}`}
                                    onClick={handleToggleAutoCleanup}
                                    aria-checked={autoCleanup}
                                    role="switch"
                                    aria-label={t("settings.autoCleanupAfterUpgrade.title")}
                                    id="settings-auto-cleanup-toggle"
                                />
                            </div>
                        </div>
                        {/* Outdated Detection Card */}
                        <div className={`settings-card ${isOutdatedFlagExpanded ? "expanded" : ""}`}>
                            <button
                                type="button"
                                className="settings-card-header"
                                onClick={() => setIsOutdatedFlagExpanded(!isOutdatedFlagExpanded)}
                                aria-expanded={isOutdatedFlagExpanded}
                            >
                                <div className="settings-card-icon">
                                    <RefreshCw size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.outdatedFlag.title")}</h3>
                                    <span className="settings-card-value">{getOutdatedFlagLabel(outdatedFlag)}</span>
                                </div>
                                <ChevronRight
                                    className={`settings-card-chevron ${isOutdatedFlagExpanded ? "rotated" : ""}`}
                                    size={20}
                                />
                            </button>

                            <div
                                inert={!isOutdatedFlagExpanded}
                                className={`settings-card-content ${isOutdatedFlagExpanded ? "show" : ""}`}
                            >
                                <p className="settings-card-description">{t("settings.outdatedFlag.description")}</p>

                                <div className="settings-input-group">
                                    <label htmlFor="settings-outdated-flag">
                                        {t("settings.outdatedFlag.selectFlag")}
                                    </label>
                                    <select
                                        id="settings-outdated-flag"
                                        value={newOutdatedFlag}
                                        onChange={(e) => setNewOutdatedFlag(e.target.value)}
                                        disabled={savingOutdatedFlag}
                                    >
                                        <option value="none">{t("settings.outdatedFlag.options.none")}</option>
                                        <option value="greedy">{t("settings.outdatedFlag.options.greedy")}</option>
                                        <option value="greedy-auto-updates">
                                            {t("settings.outdatedFlag.options.greedyAutoUpdates")}
                                        </option>
                                    </select>
                                </div>

                                <div className="settings-option-hint">
                                    {newOutdatedFlag === "none" && t("settings.outdatedFlag.descriptions.none")}
                                    {newOutdatedFlag === "greedy" && t("settings.outdatedFlag.descriptions.greedy")}
                                    {newOutdatedFlag === "greedy-auto-updates" &&
                                        t("settings.outdatedFlag.descriptions.greedyAutoUpdates")}
                                </div>

                                <div className="settings-info-box">
                                    <Info size={16} />
                                    <span>{t("settings.outdatedFlag.note")}</span>
                                </div>

                                <div className="settings-card-actions">
                                    <button
                                        type="button"
                                        className="settings-btn-secondary"
                                        onClick={handleResetOutdatedFlag}
                                        disabled={savingOutdatedFlag || newOutdatedFlag === outdatedFlag}
                                    >
                                        <RotateCcw size={16} />
                                        {t("settings.buttons.reset")}
                                    </button>
                                    <button
                                        type="button"
                                        className="settings-btn-primary"
                                        onClick={handleSaveOutdatedFlag}
                                        disabled={savingOutdatedFlag || newOutdatedFlag === outdatedFlag}
                                    >
                                        {savingOutdatedFlag ? (
                                            <Loader2 className="spin" size={16} />
                                        ) : (
                                            <Check size={16} />
                                        )}
                                        {savingOutdatedFlag ? t("settings.buttons.saving") : t("settings.buttons.save")}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </SettingsGroup>
                    <SettingsGroup title={t("settings.categories.casks")}>
                        {/* Uninstall Casks With Zap Toggle Card */}
                        <div className="settings-card settings-switch-row">
                            <div className="settings-card-header">
                                <div className="settings-card-icon">
                                    <Eraser size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.uninstallCaskWithZap.title")}</h3>
                                    <span className="settings-card-value">
                                        {t("settings.uninstallCaskWithZap.description")}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className={`settings-toggle ${uninstallCaskWithZap ? "active" : ""}`}
                                    onClick={handleToggleUninstallCaskWithZap}
                                    aria-checked={uninstallCaskWithZap}
                                    role="switch"
                                    aria-label={t("settings.uninstallCaskWithZap.title")}
                                    id="settings-uninstall-cask-zap-toggle"
                                />
                            </div>
                        </div>
                        {/* No Quarantine Toggle Card */}
                        <div className="settings-card settings-switch-row">
                            <div className="settings-card-header">
                                <div className="settings-card-icon">
                                    <Shield size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.noQuarantine.title")}</h3>
                                    <span className="settings-card-value">
                                        {t("settings.noQuarantine.description")}
                                    </span>
                                    <span className="settings-security-warning">
                                        {t("settings.noQuarantine.warning")}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className={`settings-toggle ${noQuarantine ? "active" : ""}`}
                                    onClick={handleToggleNoQuarantine}
                                    aria-checked={noQuarantine}
                                    role="switch"
                                    aria-label={t("settings.noQuarantine.title")}
                                />
                            </div>
                        </div>
                        {/* Auto-Relaunch Toggle Card */}
                        <div className="settings-card settings-switch-row">
                            <div className="settings-card-header">
                                <div className="settings-card-icon">
                                    <RefreshCw size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.autoRelaunch.title")}</h3>
                                    <span className="settings-card-value">
                                        {t("settings.autoRelaunch.description")}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className={`settings-toggle ${noQuarantine && autoRelaunch ? "active" : ""}`}
                                    onClick={handleToggleAutoRelaunch}
                                    aria-checked={noQuarantine && autoRelaunch}
                                    disabled={!noQuarantine}
                                    role="switch"
                                    aria-label={t("settings.autoRelaunch.title")}
                                    id="settings-auto-relaunch-toggle"
                                />
                            </div>
                        </div>
                    </SettingsGroup>
                </section>
                <section
                    id="settings-panel-network"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-tab-network"
                    hidden={category !== "network"}
                >
                    <SettingsGroup title={t("settings.categories.network")}>
                        {/* Mirror Source Card */}
                        <div className={`settings-card ${isMirrorSourceExpanded ? "expanded" : ""}`}>
                            <button
                                type="button"
                                className="settings-card-header"
                                onClick={() => setIsMirrorSourceExpanded(!isMirrorSourceExpanded)}
                                aria-expanded={isMirrorSourceExpanded}
                            >
                                <div className="settings-card-icon">
                                    <Globe size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.mirrorSource.title")}</h3>
                                    <span className="settings-card-value" title={getMirrorDisplayName()}>
                                        {getMirrorDisplayName()}
                                    </span>
                                </div>
                                <ChevronRight
                                    className={`settings-card-chevron ${isMirrorSourceExpanded ? "rotated" : ""}`}
                                    size={20}
                                />
                            </button>

                            <div
                                inert={!isMirrorSourceExpanded}
                                className={`settings-card-content ${isMirrorSourceExpanded ? "show" : ""}`}
                            >
                                <p className="settings-card-description">{t("settings.mirrorSource.description")}</p>

                                <div className="settings-input-group">
                                    <label htmlFor="settings-mirror-source">
                                        {t("settings.mirrorSource.selectMirror")}
                                    </label>
                                    <select
                                        id="settings-mirror-source"
                                        value={mirrorSource}
                                        onChange={(e) => setMirrorSource(e.target.value)}
                                        disabled={savingMirror || loadingMirror || savedMirrorDomain === null}
                                    >
                                        {getKnownMirrors().map((mirror) => (
                                            <option key={mirror.id} value={mirror.id}>
                                                {mirror.name}
                                            </option>
                                        ))}
                                        <option value="custom">{t("settings.mirrorSource.custom")}</option>
                                    </select>
                                </div>

                                {mirrorSource === "custom" && (
                                    <div className="settings-custom-fields">
                                        <div className="settings-input-group">
                                            <label htmlFor="settings-mirror-bottle-domain">
                                                {t("settings.mirrorSource.customBottleDomain")}
                                            </label>
                                            <input
                                                id="settings-mirror-bottle-domain"
                                                dir="ltr"
                                                type="url"
                                                aria-invalid={customBottleDomain.trim() !== "" && !validMirror}
                                                aria-describedby={
                                                    customBottleDomain.trim() !== "" && !validMirror
                                                        ? "settings-mirror-domain-error"
                                                        : undefined
                                                }
                                                value={customBottleDomain}
                                                onChange={(e) => setCustomBottleDomain(e.target.value)}
                                                placeholder="https://mirrors.example.com/homebrew-bottles"
                                                disabled={savingMirror || loadingMirror || savedMirrorDomain === null}
                                            />
                                            {customBottleDomain.trim() !== "" && !validMirror && (
                                                <span
                                                    className="settings-mirror-error"
                                                    id="settings-mirror-domain-error"
                                                >
                                                    {t("settings.mirrorSource.invalidBottleDomain")}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                )}

                                <div className="settings-info-box">
                                    <Info size={16} />
                                    <span>{t("settings.mirrorSource.note")}</span>
                                </div>
                                {mirrorSource !== "official" && (
                                    <div className="settings-info-box">
                                        <Info size={16} />
                                        <span>{t("settings.mirrorSource.attestationNote")}</span>
                                    </div>
                                )}

                                <div className="settings-card-actions">
                                    <button
                                        type="button"
                                        className="settings-btn-secondary"
                                        onClick={handleResetMirrorSource}
                                        disabled={
                                            savingMirror ||
                                            loadingMirror ||
                                            (savedMirrorDomain !== null && !mirrorChanged && validMirror)
                                        }
                                    >
                                        <RotateCcw size={16} />
                                        {t(
                                            savedMirrorDomain === null
                                                ? "updateDialog.tryAgain"
                                                : "settings.buttons.reset",
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        className="settings-btn-primary"
                                        onClick={handleSaveMirrorSource}
                                        disabled={
                                            savingMirror ||
                                            loadingMirror ||
                                            savedMirrorDomain === null ||
                                            !validMirror ||
                                            !mirrorChanged
                                        }
                                    >
                                        {savingMirror ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
                                        {savingMirror ? t("settings.buttons.saving") : t("settings.buttons.save")}
                                    </button>
                                </div>
                            </div>
                        </div>
                        {/* Proxy Card */}
                        <div className={`settings-card ${isProxyExpanded ? "expanded" : ""}`}>
                            <button
                                type="button"
                                className="settings-card-header"
                                onClick={() => setIsProxyExpanded(!isProxyExpanded)}
                                aria-expanded={isProxyExpanded}
                            >
                                <div className="settings-card-icon">
                                    <Network size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.proxy.title")}</h3>
                                    <span className="settings-card-value">
                                        {proxy ? proxy : t("settings.proxy.none", "None")}
                                    </span>
                                </div>
                                <ChevronRight
                                    className={`settings-card-chevron ${isProxyExpanded ? "rotated" : ""}`}
                                    size={20}
                                />
                            </button>

                            <div
                                inert={!isProxyExpanded}
                                className={`settings-card-content ${isProxyExpanded ? "show" : ""}`}
                            >
                                <p className="settings-card-description">{t("settings.proxy.description")}</p>

                                <div className="settings-input-group">
                                    <label htmlFor="settings-proxy">{t("settings.proxy.currentProxy")}</label>
                                    <input
                                        id="settings-proxy"
                                        dir="ltr"
                                        type="text"
                                        value={newProxy}
                                        onChange={(e) => {
                                            setNewProxy(e.target.value);
                                            setTestProxyResult(null);
                                        }}
                                        placeholder={t("settings.proxy.placeholder")}
                                        disabled={savingProxy || testingProxy}
                                    />
                                </div>

                                <div
                                    className="settings-input-group"
                                    style={{
                                        marginTop: "16px",
                                        paddingTop: "16px",
                                        borderTop: "1px solid var(--wails-border, #eee)",
                                    }}
                                >
                                    <label
                                        htmlFor="settings-proxy-test-url"
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            alignItems: "center",
                                        }}
                                    >
                                        <span>{t("settings.proxy.testConnection")}</span>
                                    </label>
                                    <div className="settings-input-row">
                                        <input
                                            id="settings-proxy-test-url"
                                            dir="ltr"
                                            type="text"
                                            value={testProxyUrl}
                                            onChange={(e) => setTestProxyUrl(e.target.value)}
                                            placeholder={t("settings.proxy.testUrlPlaceholder")}
                                            disabled={savingProxy || testingProxy}
                                        />
                                        <button
                                            type="button"
                                            className="settings-btn-secondary"
                                            onClick={handleTestProxy}
                                            disabled={savingProxy || testingProxy || !testProxyUrl.trim()}
                                            style={{ whiteSpace: "nowrap" }}
                                            title={t("settings.proxy.testButton")}
                                        >
                                            {testingProxy ? (
                                                <Loader2 className="spin" size={16} />
                                            ) : (
                                                <Globe size={16} />
                                            )}
                                            <span style={{ marginLeft: "6px" }}>
                                                {testingProxy
                                                    ? t("settings.proxy.testing")
                                                    : t("settings.proxy.testButton")}
                                            </span>
                                        </button>
                                    </div>
                                    {testProxyResult && (
                                        <div
                                            style={{
                                                marginTop: "12px",
                                                padding: "10px 12px",
                                                borderRadius: "6px",
                                                fontSize: "13px",
                                                color: testProxyResult.success
                                                    ? "var(--success-color, #10b981)"
                                                    : "var(--error-color, #ef4444)",
                                                backgroundColor: testProxyResult.success
                                                    ? "rgba(16, 185, 129, 0.1)"
                                                    : "rgba(239, 68, 68, 0.1)",
                                                display: "flex",
                                                alignItems: "flex-start",
                                                gap: "8px",
                                            }}
                                        >
                                            {testProxyResult.success ? (
                                                <Check size={16} style={{ flexShrink: 0, marginTop: "1px" }} />
                                            ) : (
                                                <Info size={16} style={{ flexShrink: 0, marginTop: "1px" }} />
                                            )}
                                            <span style={{ wordBreak: "break-all", lineHeight: "1.4" }}>
                                                {testProxyResult.message}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                <div className="settings-info-box" style={{ marginTop: "16px" }}>
                                    <Info size={16} />
                                    <span>{t("settings.proxy.note")}</span>
                                </div>

                                <div className="settings-card-actions">
                                    <button
                                        type="button"
                                        className="settings-btn-secondary"
                                        onClick={handleResetProxy}
                                        disabled={savingProxy || testingProxy || newProxy === proxy}
                                    >
                                        <RotateCcw size={16} />
                                        {t("settings.buttons.reset")}
                                    </button>
                                    <button
                                        type="button"
                                        className="settings-btn-primary"
                                        onClick={handleSaveProxy}
                                        disabled={savingProxy || testingProxy || newProxy === proxy}
                                    >
                                        {savingProxy ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
                                        {savingProxy ? t("settings.buttons.saving") : t("settings.buttons.save")}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </SettingsGroup>
                </section>
                <section
                    id="settings-panel-advanced"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-tab-advanced"
                    hidden={category !== "advanced"}
                >
                    <SettingsGroup title={t("settings.categories.paths")}>
                        <ConfigDirectorySetting />
                        {/* Brew Path Card */}
                        <div className={`settings-card ${isBrewPathExpanded ? "expanded" : ""}`}>
                            <button
                                type="button"
                                className="settings-card-header"
                                onClick={() => setIsBrewPathExpanded(!isBrewPathExpanded)}
                                aria-expanded={isBrewPathExpanded}
                            >
                                <div className="settings-card-icon">
                                    <Terminal size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.brewPath.title")}</h3>
                                    <span className="settings-card-value">{brewPath}</span>
                                </div>
                                <ChevronRight
                                    className={`settings-card-chevron ${isBrewPathExpanded ? "rotated" : ""}`}
                                    size={20}
                                />
                            </button>

                            <div
                                inert={!isBrewPathExpanded}
                                className={`settings-card-content ${isBrewPathExpanded ? "show" : ""}`}
                            >
                                <p className="settings-card-description">{t("settings.brewPath.description")}</p>

                                <div className="settings-input-group">
                                    <label htmlFor="settings-brew-path">{t("settings.brewPath.currentPath")}</label>
                                    <div className="settings-input-row">
                                        <input
                                            id="settings-brew-path"
                                            dir="ltr"
                                            type="text"
                                            value={newBrewPath}
                                            onChange={(e) => setNewBrewPath(e.target.value)}
                                            placeholder={t("settings.brewPath.placeholder")}
                                            disabled={saving}
                                        />
                                        <button
                                            type="button"
                                            className="settings-icon-btn"
                                            onClick={handleDetectPath}
                                            disabled={saving}
                                            title={t("settings.brewPath.autoDetect")}
                                            aria-label={t("settings.brewPath.autoDetect")}
                                        >
                                            <Search size={18} />
                                        </button>
                                    </div>
                                </div>

                                <div className="settings-info-box">
                                    <Info size={16} />
                                    <span>{t("settings.brewPath.note")}</span>
                                </div>

                                <div className="settings-card-actions">
                                    <button
                                        type="button"
                                        className="settings-btn-secondary"
                                        onClick={handleReset}
                                        disabled={saving || newBrewPath === brewPath}
                                    >
                                        <RotateCcw size={16} />
                                        {t("settings.buttons.reset")}
                                    </button>
                                    <button
                                        type="button"
                                        className="settings-btn-primary"
                                        onClick={handleSave}
                                        disabled={saving || newBrewPath.trim() === ""}
                                    >
                                        {saving ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
                                        {saving ? t("settings.buttons.saving") : t("settings.buttons.save")}
                                    </button>
                                </div>
                            </div>
                        </div>
                        {/* Cask App Directory Card */}
                        <div className={`settings-card ${isCaskAppDirExpanded ? "expanded" : ""}`}>
                            <button
                                type="button"
                                className="settings-card-header"
                                onClick={() => setIsCaskAppDirExpanded(!isCaskAppDirExpanded)}
                                aria-expanded={isCaskAppDirExpanded}
                            >
                                <div className="settings-card-icon">
                                    <FolderOpen size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.caskAppDir.title")}</h3>
                                    <span className="settings-card-value">
                                        {caskAppDir || t("settings.caskAppDir.default")}
                                    </span>
                                </div>
                                <ChevronRight
                                    className={`settings-card-chevron ${isCaskAppDirExpanded ? "rotated" : ""}`}
                                    size={20}
                                />
                            </button>

                            <div
                                inert={!isCaskAppDirExpanded}
                                className={`settings-card-content ${isCaskAppDirExpanded ? "show" : ""}`}
                            >
                                <p className="settings-card-description">{t("settings.caskAppDir.description")}</p>

                                <div className="settings-input-group">
                                    <label htmlFor="settings-cask-app-dir">{t("settings.caskAppDir.currentDir")}</label>
                                    <div className="settings-input-row">
                                        <input
                                            id="settings-cask-app-dir"
                                            dir="ltr"
                                            type="text"
                                            value={newCaskAppDir || t("settings.caskAppDir.default")}
                                            readOnly
                                            disabled={savingCaskAppDir}
                                        />
                                        <button
                                            type="button"
                                            className="settings-icon-btn"
                                            onClick={handleSelectCaskAppDir}
                                            disabled={savingCaskAppDir}
                                            title={t("settings.caskAppDir.selectDirectory")}
                                            aria-label={t("settings.caskAppDir.selectDirectory")}
                                        >
                                            <FolderOpen size={18} />
                                        </button>
                                    </div>
                                </div>

                                {newCaskAppDir !== caskAppDir && (
                                    <div className="settings-preview-box">
                                        <Sparkles size={16} />
                                        <span>
                                            {t("settings.caskAppDir.newDirectory")}:{" "}
                                            <code>{newCaskAppDir || t("settings.caskAppDir.default")}</code>
                                        </span>
                                    </div>
                                )}

                                <div className="settings-info-box">
                                    <Info size={16} />
                                    <span>{t("settings.caskAppDir.note")}</span>
                                </div>

                                <div className="settings-card-actions">
                                    <button
                                        type="button"
                                        className="settings-btn-secondary"
                                        onClick={handleResetCaskAppDir}
                                        disabled={savingCaskAppDir || newCaskAppDir === caskAppDir}
                                    >
                                        <RotateCcw size={16} />
                                        {t("settings.buttons.reset")}
                                    </button>
                                    <button
                                        type="button"
                                        className="settings-btn-primary"
                                        onClick={handleSaveCaskAppDir}
                                        disabled={savingCaskAppDir || newCaskAppDir.trim() === caskAppDir}
                                    >
                                        {savingCaskAppDir ? (
                                            <Loader2 className="spin" size={16} />
                                        ) : (
                                            <Check size={16} />
                                        )}
                                        {savingCaskAppDir ? t("settings.buttons.saving") : t("settings.buttons.save")}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </SettingsGroup>
                    <SettingsGroup title={t("settings.advancedOptions.title")}>
                        {/* Advanced Options Card */}
                        <div className={`settings-card ${isAdvancedOptsExpanded ? "expanded" : ""}`}>
                            <button
                                type="button"
                                className="settings-card-header"
                                onClick={() => setIsAdvancedOptsExpanded(!isAdvancedOptsExpanded)}
                                aria-expanded={isAdvancedOptsExpanded}
                            >
                                <div className="settings-card-icon">
                                    <Code2 size={20} />
                                </div>
                                <div className="settings-card-info">
                                    <h3>{t("settings.advancedOptions.title")}</h3>
                                    <span className="settings-card-value">
                                        {t("settings.advancedOptions.subtitle")}
                                    </span>
                                </div>
                                <ChevronRight
                                    className={`settings-card-chevron ${isAdvancedOptsExpanded ? "rotated" : ""}`}
                                    size={20}
                                />
                            </button>

                            <div
                                inert={!isAdvancedOptsExpanded}
                                className={`settings-card-content ${isAdvancedOptsExpanded ? "show" : ""}`}
                            >
                                <p className="settings-card-description">{t("settings.advancedOptions.description")}</p>

                                <div className="settings-info-box" style={{ marginBottom: "1rem" }}>
                                    <Info size={16} />
                                    <span>{t("settings.advancedOptions.warning")}</span>
                                </div>

                                {/* Custom Cask Options */}
                                <div className="settings-input-group">
                                    <label htmlFor="settings-custom-cask-opts">
                                        {t("settings.advancedOptions.customCaskOpts.label")}
                                    </label>
                                    <input
                                        id="settings-custom-cask-opts"
                                        dir="ltr"
                                        type="text"
                                        value={newCustomCaskOpts}
                                        onChange={(e) => setNewCustomCaskOpts(e.target.value)}
                                        placeholder={t("settings.advancedOptions.customCaskOpts.placeholder")}
                                        disabled={savingCustomCaskOpts}
                                    />
                                    <small className="settings-input-hint">
                                        {t("settings.advancedOptions.customCaskOpts.hint")}
                                    </small>
                                </div>

                                {newCustomCaskOpts !== customCaskOpts && (
                                    <div className="settings-preview-box">
                                        <Sparkles size={16} />
                                        <span>
                                            {t("settings.advancedOptions.customCaskOpts.preview")}:{" "}
                                            <code>{newCustomCaskOpts || t("settings.advancedOptions.none")}</code>
                                        </span>
                                    </div>
                                )}

                                <div className="settings-card-actions">
                                    <button
                                        type="button"
                                        className="settings-btn-secondary"
                                        onClick={handleResetCustomCaskOpts}
                                        disabled={savingCustomCaskOpts || newCustomCaskOpts === customCaskOpts}
                                    >
                                        <RotateCcw size={16} />
                                        {t("settings.buttons.reset")}
                                    </button>
                                    <button
                                        type="button"
                                        className="settings-btn-primary"
                                        onClick={handleSaveCustomCaskOpts}
                                        disabled={savingCustomCaskOpts || newCustomCaskOpts.trim() === customCaskOpts}
                                    >
                                        {savingCustomCaskOpts ? (
                                            <Loader2 className="spin" size={16} />
                                        ) : (
                                            <Check size={16} />
                                        )}
                                        {savingCustomCaskOpts
                                            ? t("settings.buttons.saving")
                                            : t("settings.buttons.save")}
                                    </button>
                                </div>

                                <div className="settings-divider" style={{ margin: "1.5rem 0" }}></div>

                                {/* Custom Outdated Arguments */}
                                <div className="settings-input-group">
                                    <label htmlFor="settings-custom-outdated-args">
                                        {t("settings.advancedOptions.customOutdatedArgs.label")}
                                    </label>
                                    <input
                                        id="settings-custom-outdated-args"
                                        dir="ltr"
                                        type="text"
                                        value={newCustomOutdatedArgs}
                                        onChange={(e) => setNewCustomOutdatedArgs(e.target.value)}
                                        placeholder={t("settings.advancedOptions.customOutdatedArgs.placeholder")}
                                        disabled={savingCustomOutdatedArgs}
                                    />
                                    <small className="settings-input-hint">
                                        {t("settings.advancedOptions.customOutdatedArgs.hint")}
                                    </small>
                                </div>

                                {newCustomOutdatedArgs !== customOutdatedArgs && (
                                    <div className="settings-preview-box">
                                        <Sparkles size={16} />
                                        <span>
                                            {t("settings.advancedOptions.customOutdatedArgs.preview")}:{" "}
                                            <code>{newCustomOutdatedArgs || t("settings.advancedOptions.none")}</code>
                                        </span>
                                    </div>
                                )}

                                <div className="settings-card-actions">
                                    <button
                                        type="button"
                                        className="settings-btn-secondary"
                                        onClick={handleResetCustomOutdatedArgs}
                                        disabled={
                                            savingCustomOutdatedArgs || newCustomOutdatedArgs === customOutdatedArgs
                                        }
                                    >
                                        <RotateCcw size={16} />
                                        {t("settings.buttons.reset")}
                                    </button>
                                    <button
                                        type="button"
                                        className="settings-btn-primary"
                                        onClick={handleSaveCustomOutdatedArgs}
                                        disabled={
                                            savingCustomOutdatedArgs ||
                                            newCustomOutdatedArgs.trim() === customOutdatedArgs
                                        }
                                    >
                                        {savingCustomOutdatedArgs ? (
                                            <Loader2 className="spin" size={16} />
                                        ) : (
                                            <Check size={16} />
                                        )}
                                        {savingCustomOutdatedArgs
                                            ? t("settings.buttons.saving")
                                            : t("settings.buttons.save")}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </SettingsGroup>
                </section>
            </div>
        </div>
    );
};

export default SettingsView;
