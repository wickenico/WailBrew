import {
    Check,
    ChevronRight,
    Code2,
    Eraser,
    FolderOpen,
    Globe,
    Home,
    Info,
    Loader2,
    Network,
    RefreshCw,
    RotateCcw,
    Search,
    Settings,
    Shield,
    Sparkles,
    Star,
    Terminal,
    Trash2,
} from "lucide-react";
import type React from "react";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import {
    CheckBrewLocation,
    GetAdminUsername,
    GetAutoCleanupAfterUpgrade,
    GetAutoRelaunch,
    GetBrewPath,
    GetCaskAppDir,
    GetCustomCaskOpts,
    GetCustomOutdatedArgs,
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
    SetAdminUsername,
    SetAutoCleanupAfterUpgrade,
    SetAutoRelaunch,
    SetBrewPath,
    SetCaskAppDir,
    SetCustomCaskOpts,
    SetCustomOutdatedArgs,
    SetLandingTab,
    SetMirrorSource,
    SetNoQuarantine,
    SetOutdatedFlag,
    SetProxy,
    SetSortFavoritesToTop,
    SetUninstallCaskWithZap,
    TestProxyConnection,
} from "../../bindings/WailBrew/app";

import ConfigDirectorySetting from "./ConfigDirectorySetting";

interface SettingsViewProps {
    onRefreshPackages: () => void;
    onSortFavoritesToTopChange: (val: boolean) => void;
}

const SettingsView: React.FC<SettingsViewProps> = ({ onRefreshPackages, onSortFavoritesToTopChange }) => {
    const { t } = useTranslation();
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
    const [customGitRemote, setCustomGitRemote] = useState<string>("");
    const [customBottleDomain, setCustomBottleDomain] = useState<string>("");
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
    const [adminUsername, setAdminUsername] = useState<string>("");
    const [newAdminUsername, setNewAdminUsername] = useState<string>("");
    const [savingAdminUsername, setSavingAdminUsername] = useState<boolean>(false);
    const [isAdminUsernameExpanded, setIsAdminUsernameExpanded] = useState<boolean>(false);
    const [macOSVersion, setMacOSVersion] = useState<string>("");
    const [macOSReleaseName, setMacOSReleaseName] = useState<string>("");
    const [systemArchitecture, setSystemArchitecture] = useState<string>("");

    const [proxy, setProxy] = useState<string>("");
    const [newProxy, setNewProxy] = useState<string>("");
    const [savingProxy, setSavingProxy] = useState<boolean>(false);
    const [isProxyExpanded, setIsProxyExpanded] = useState<boolean>(false);
    const [testProxyUrl, setTestProxyUrl] = useState<string>("https://brew.sh");
    const [testingProxy, setTestingProxy] = useState<boolean>(false);
    const [testProxyResult, setTestProxyResult] = useState<{ success: boolean; message: string } | null>(null);

    const [landingTab, setLandingTab] = useState<string>("installed");
    const [newLandingTab, setNewLandingTab] = useState<string>("installed");
    const [savingLandingTab, setSavingLandingTab] = useState<boolean>(false);
    const [isLandingTabExpanded, setIsLandingTabExpanded] = useState<boolean>(false);

    const [noQuarantine, setNoQuarantine] = useState<boolean>(false);
    const [autoRelaunch, setAutoRelaunch] = useState<boolean>(true);
    const [autoCleanup, setAutoCleanup] = useState<boolean>(false);
    const [uninstallCaskWithZap, setUninstallCaskWithZap] = useState<boolean>(false);
    const [sortFavoritesToTop, setSortFavoritesToTop] = useState<boolean>(false);

    useEffect(() => {
        loadCurrentBrewPath();
        loadCurrentMirrorSource();
        loadCurrentOutdatedFlag();
        loadCurrentCaskAppDir();
        loadCustomCaskOpts();
        loadCustomOutdatedArgs();
        loadAdminUsername();
        loadSystemInfo();
        loadCurrentProxy();
        loadLandingTab();
        loadNoQuarantine();
        loadAutoRelaunch();
        loadAutoCleanup();
        loadUninstallCaskWithZap();
        loadSortFavoritesToTop();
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
            const currentMirror = await GetMirrorSource();
            if (currentMirror.gitRemote === "" && currentMirror.bottleDomain === "") {
                setMirrorSource("official");
                setCustomGitRemote("");
                setCustomBottleDomain("");
            } else {
                const knownMirrors = getKnownMirrors();
                const foundMirror = knownMirrors.find(
                    (m) => m.gitRemote === currentMirror.gitRemote && m.bottleDomain === currentMirror.bottleDomain,
                );
                if (foundMirror) {
                    setMirrorSource(foundMirror.id);
                    setCustomGitRemote("");
                    setCustomBottleDomain("");
                } else {
                    setMirrorSource("custom");
                    setCustomGitRemote(currentMirror.gitRemote || "");
                    setCustomBottleDomain(currentMirror.bottleDomain || "");
                }
            }
        } catch (error) {
            console.error("Failed to get mirror source:", error);
        }
    };

    const getKnownMirrors = () => {
        return [
            {
                id: "official",
                name: t("settings.mirrorSource.mirrors.official"),
                gitRemote: "",
                bottleDomain: "",
            },
            {
                id: "tsinghua",
                name: t("settings.mirrorSource.mirrors.tsinghua"),
                gitRemote: "https://mirrors.tuna.tsinghua.edu.cn/git/homebrew/brew.git",
                bottleDomain: "https://mirrors.tuna.tsinghua.edu.cn/homebrew-bottles",
            },
            {
                id: "aliyun",
                name: t("settings.mirrorSource.mirrors.aliyun"),
                gitRemote: "https://mirrors.aliyun.com/homebrew/brew.git",
                bottleDomain: "https://mirrors.aliyun.com/homebrew/homebrew-bottles",
            },
            {
                id: "ustc",
                name: t("settings.mirrorSource.mirrors.ustc"),
                gitRemote: "https://mirrors.ustc.edu.cn/brew.git",
                bottleDomain: "https://mirrors.ustc.edu.cn/homebrew-bottles",
            },
            {
                id: "tencent",
                name: t("settings.mirrorSource.mirrors.tencent"),
                gitRemote: "https://mirrors.cloud.tencent.com/homebrew/brew.git",
                bottleDomain: "https://mirrors.cloud.tencent.com/homebrew/homebrew-bottles",
            },
        ];
    };

    const handleMirrorSourceChange = (sourceId: string) => {
        setMirrorSource(sourceId);
        if (sourceId !== "custom") {
            const mirrors = getKnownMirrors();
            const selectedMirror = mirrors.find((m) => m.id === sourceId);
            if (selectedMirror) {
                setCustomGitRemote(selectedMirror.gitRemote);
                setCustomBottleDomain(selectedMirror.bottleDomain);
            }
        }
    };

    const handleSaveMirrorSource = async () => {
        try {
            setSavingMirror(true);
            const mirrors = getKnownMirrors();
            const selectedMirror = mirrors.find((m) => m.id === mirrorSource);

            let gitRemote = "";
            let bottleDomain = "";

            if (mirrorSource === "custom") {
                gitRemote = customGitRemote.trim();
                bottleDomain = customBottleDomain.trim();
            } else if (selectedMirror) {
                gitRemote = selectedMirror.gitRemote;
                bottleDomain = selectedMirror.bottleDomain;
            }

            await SetMirrorSource(gitRemote, bottleDomain);
            toast.success(t("settings.messages.mirrorSourceUpdated"));
            onRefreshPackages();
        } catch (error) {
            console.error("Failed to set mirror source:", error);
            toast.error(t("settings.errors.failedToSetMirrorSource"));
        } finally {
            setSavingMirror(false);
        }
    };

    const handleResetMirrorSource = () => {
        loadCurrentMirrorSource();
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

    const loadAdminUsername = async () => {
        try {
            const username = await GetAdminUsername();
            setAdminUsername(username);
            setNewAdminUsername(username);
        } catch (error) {
            console.error("Failed to get admin username:", error);
            setAdminUsername("");
            setNewAdminUsername("");
        }
    };

    const handleSaveAdminUsername = async () => {
        const trimmedUsername = newAdminUsername.trim();
        if (trimmedUsername === adminUsername) {
            toast.success(t("settings.messages.noChanges"));
            return;
        }

        try {
            setSavingAdminUsername(true);
            await SetAdminUsername(trimmedUsername);
            setAdminUsername(trimmedUsername);
            setNewAdminUsername(trimmedUsername);
            toast.success(t("settings.messages.adminUsernameUpdated"));
        } catch (error) {
            console.error("Failed to set admin username:", error);
            toast.error(t("settings.errors.failedToSetAdminUsername"));
            setNewAdminUsername(adminUsername);
        } finally {
            setSavingAdminUsername(false);
        }
    };

    const handleResetAdminUsername = () => {
        setNewAdminUsername(adminUsername);
    };

    const loadSystemInfo = async () => {
        try {
            const [version, releaseName, architecture] = await Promise.all([
                GetMacOSVersion().catch(() => ""),
                GetMacOSReleaseName().catch(() => ""),
                GetSystemArchitecture().catch(() => ""),
            ]);
            setMacOSVersion(version);
            setMacOSReleaseName(releaseName);
            setSystemArchitecture(architecture);
        } catch (error) {
            console.error("Failed to get system info:", error);
        }
    };

    const landingTabOptions = [
        { id: "installed", label: t("sidebar.installed") },
        { id: "casks", label: t("sidebar.casks") },
        { id: "updatable", label: t("sidebar.outdated") },
        { id: "leaves", label: t("sidebar.leaves") },
        { id: "repositories", label: t("sidebar.repositories") },
        { id: "all", label: t("sidebar.allFormulae") },
        { id: "allCasks", label: t("sidebar.allCasks") },
        { id: "homebrew", label: t("sidebar.homebrew") },
        { id: "doctor", label: t("sidebar.doctor") },
        { id: "cleanup", label: t("sidebar.cleanup") },
        { id: "security", label: t("sidebar.security") },
    ];

    const loadLandingTab = async () => {
        try {
            const tab = await GetLandingTab();
            setLandingTab(tab);
            setNewLandingTab(tab);
        } catch (error) {
            console.error("Failed to get landing tab:", error);
        }
    };

    const handleSaveLandingTab = async () => {
        if (newLandingTab === landingTab) {
            toast.success(t("settings.messages.noChanges"));
            return;
        }
        try {
            setSavingLandingTab(true);
            await SetLandingTab(newLandingTab);
            setLandingTab(newLandingTab);
            toast.success(t("settings.messages.landingTabUpdated"));
        } catch (error) {
            console.error("Failed to set landing tab:", error);
            toast.error(t("settings.errors.failedToSetLandingTab"));
            setNewLandingTab(landingTab);
        } finally {
            setSavingLandingTab(false);
        }
    };

    const handleResetLandingTab = () => {
        setNewLandingTab(landingTab);
        toast.success(t("settings.messages.landingTabReset"));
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

    const getMirrorDisplayName = () => {
        if (mirrorSource === "official") {
            return t("settings.mirrorSource.mirrors.official");
        }
        if (mirrorSource === "custom") {
            return t("settings.mirrorSource.custom");
        }
        return getKnownMirrors().find((m) => m.id === mirrorSource)?.name || "";
    };

    if (loading) {
        return (
            <div className="settings-view-modern">
                <div className="settings-header-modern">
                    <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                        <div className="settings-header-icon">
                            <Settings size={28} />
                        </div>
                        <div className="settings-header-text">
                            <h2>{t("settings.title")}</h2>
                            <p>{t("settings.loading")}</p>
                        </div>
                    </div>
                    {(macOSVersion || macOSReleaseName || systemArchitecture) && (
                        <div className="settings-header-version">
                            {macOSVersion && <div>macOS {macOSVersion}</div>}
                            {(macOSReleaseName || systemArchitecture) && (
                                <div className="settings-header-version-details">
                                    {macOSReleaseName && <span>{macOSReleaseName}</span>}
                                    {macOSReleaseName && systemArchitecture && <span> • </span>}
                                    {systemArchitecture && <span>{systemArchitecture}</span>}
                                </div>
                            )}
                        </div>
                    )}
                </div>
                <div className="settings-loading">
                    <Loader2 className="spin" size={32} />
                </div>
            </div>
        );
    }

    return (
        <div className="settings-view-modern">
            <div className="settings-header-modern">
                <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                    <div className="settings-header-icon">
                        <Settings size={28} />
                    </div>
                    <div className="settings-header-text">
                        <h2>{t("settings.title")}</h2>
                        <p>{t("settings.subtitle") || "Configure your Homebrew experience"}</p>
                    </div>
                </div>
                {(macOSVersion || macOSReleaseName || systemArchitecture) && (
                    <div className="settings-header-version">
                        {macOSVersion && <div>macOS {macOSVersion}</div>}
                        {(macOSReleaseName || systemArchitecture) && (
                            <div className="settings-header-version-details">
                                {macOSReleaseName && <span>{macOSReleaseName}</span>}
                                {macOSReleaseName && systemArchitecture && <span> • </span>}
                                {systemArchitecture && <span>{systemArchitecture}</span>}
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div className="settings-cards-container">
                <ConfigDirectorySetting />
                {/* Landing Tab Card */}
                <div className={`settings-card ${isLandingTabExpanded ? "expanded" : ""}`}>
                    <button
                        type="button"
                        className="settings-card-header"
                        onClick={() => setIsLandingTabExpanded(!isLandingTabExpanded)}
                        aria-expanded={isLandingTabExpanded}
                    >
                        <div className="settings-card-icon">
                            <Home size={20} />
                        </div>
                        <div className="settings-card-info">
                            <h3>{t("settings.landingTab.title")}</h3>
                            <span className="settings-card-value">
                                {landingTabOptions.find((o) => o.id === landingTab)?.label || landingTab}
                            </span>
                        </div>
                        <ChevronRight
                            className={`settings-card-chevron ${isLandingTabExpanded ? "rotated" : ""}`}
                            size={20}
                        />
                    </button>

                    <div className={`settings-card-content ${isLandingTabExpanded ? "show" : ""}`}>
                        <p className="settings-card-description">{t("settings.landingTab.description")}</p>

                        <div className="settings-input-group">
                            <label htmlFor="settings-landing-tab">{t("settings.landingTab.label")}</label>
                            <select
                                id="settings-landing-tab"
                                value={newLandingTab}
                                onChange={(e) => setNewLandingTab(e.target.value)}
                                disabled={savingLandingTab}
                            >
                                {landingTabOptions.map((option) => (
                                    <option key={option.id} value={option.id}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="settings-card-actions">
                            <button
                                type="button"
                                className="settings-btn-secondary"
                                onClick={handleResetLandingTab}
                                disabled={savingLandingTab || newLandingTab === landingTab}
                            >
                                <RotateCcw size={16} />
                                {t("settings.buttons.reset")}
                            </button>
                            <button
                                type="button"
                                className="settings-btn-primary"
                                onClick={handleSaveLandingTab}
                                disabled={savingLandingTab || newLandingTab === landingTab}
                            >
                                {savingLandingTab ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
                                {savingLandingTab ? t("settings.buttons.saving") : t("settings.buttons.save")}
                            </button>
                        </div>
                    </div>
                </div>

                {/* No Quarantine Toggle Card */}
                <div className={`settings-card ${noQuarantine ? "expanded" : ""}`}>
                    <div className="settings-card-header" style={{ cursor: "default" }}>
                        <div className="settings-card-icon">
                            <Shield size={20} />
                        </div>
                        <div className="settings-card-info">
                            <h3>{t("settings.noQuarantine.title")}</h3>
                            <span
                                className="settings-card-value"
                                style={{ whiteSpace: "normal", fontFamily: "inherit" }}
                            >
                                {t("settings.noQuarantine.description")}
                            </span>
                        </div>
                        <button
                            type="button"
                            className={`settings-toggle ${noQuarantine ? "active" : ""}`}
                            onClick={handleToggleNoQuarantine}
                            aria-checked={noQuarantine}
                            role="switch"
                        />
                    </div>
                </div>

                {/* Auto-Relaunch Toggle Card */}
                <div className={`settings-card ${autoRelaunch ? "expanded" : ""}`}>
                    <div className="settings-card-header" style={{ cursor: "default" }}>
                        <div className="settings-card-icon">
                            <RefreshCw size={20} />
                        </div>
                        <div className="settings-card-info">
                            <h3>{t("settings.autoRelaunch.title")}</h3>
                            <span
                                className="settings-card-value"
                                style={{ whiteSpace: "normal", fontFamily: "inherit" }}
                            >
                                {t("settings.autoRelaunch.description")}
                            </span>
                        </div>
                        <button
                            type="button"
                            className={`settings-toggle ${autoRelaunch ? "active" : ""}`}
                            onClick={handleToggleAutoRelaunch}
                            aria-checked={autoRelaunch}
                            role="switch"
                            id="settings-auto-relaunch-toggle"
                        />
                    </div>
                </div>

                {/* Auto-Cleanup After Upgrade Toggle Card */}
                <div className={`settings-card ${autoCleanup ? "expanded" : ""}`}>
                    <div className="settings-card-header" style={{ cursor: "default" }}>
                        <div className="settings-card-icon">
                            <Trash2 size={20} />
                        </div>
                        <div className="settings-card-info">
                            <h3>{t("settings.autoCleanupAfterUpgrade.title")}</h3>
                            <span
                                className="settings-card-value"
                                style={{ whiteSpace: "normal", fontFamily: "inherit" }}
                            >
                                {t("settings.autoCleanupAfterUpgrade.description")}
                            </span>
                        </div>
                        <button
                            type="button"
                            className={`settings-toggle ${autoCleanup ? "active" : ""}`}
                            onClick={handleToggleAutoCleanup}
                            aria-checked={autoCleanup}
                            role="switch"
                            id="settings-auto-cleanup-toggle"
                        />
                    </div>
                </div>

                {/* Uninstall Casks With Zap Toggle Card */}
                <div className={`settings-card ${uninstallCaskWithZap ? "expanded" : ""}`}>
                    <div className="settings-card-header" style={{ cursor: "default" }}>
                        <div className="settings-card-icon">
                            <Eraser size={20} />
                        </div>
                        <div className="settings-card-info">
                            <h3>{t("settings.uninstallCaskWithZap.title")}</h3>
                            <span
                                className="settings-card-value"
                                style={{ whiteSpace: "normal", fontFamily: "inherit" }}
                            >
                                {t("settings.uninstallCaskWithZap.description")}
                            </span>
                        </div>
                        <button
                            type="button"
                            className={`settings-toggle ${uninstallCaskWithZap ? "active" : ""}`}
                            onClick={handleToggleUninstallCaskWithZap}
                            aria-checked={uninstallCaskWithZap}
                            role="switch"
                            id="settings-uninstall-cask-zap-toggle"
                        />
                    </div>
                </div>

                {/* Sort Favorites to Top Toggle Card */}
                <div className={`settings-card ${sortFavoritesToTop ? "expanded" : ""}`}>
                    <div className="settings-card-header" style={{ cursor: "default" }}>
                        <div className="settings-card-icon">
                            <Star size={20} />
                        </div>
                        <div className="settings-card-info">
                            <h3>{t("settings.sortFavoritesToTop.title")}</h3>
                            <span
                                className="settings-card-value"
                                style={{ whiteSpace: "normal", fontFamily: "inherit" }}
                            >
                                {t("settings.sortFavoritesToTop.description")}
                            </span>
                        </div>
                        <button
                            type="button"
                            className={`settings-toggle ${sortFavoritesToTop ? "active" : ""}`}
                            onClick={handleToggleSortFavoritesToTop}
                            aria-checked={sortFavoritesToTop}
                            role="switch"
                            id="settings-sort-favorites-toggle"
                        />
                    </div>
                </div>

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

                    <div className={`settings-card-content ${isBrewPathExpanded ? "show" : ""}`}>
                        <p className="settings-card-description">{t("settings.brewPath.description")}</p>

                        <div className="settings-input-group">
                            <label htmlFor="settings-brew-path">{t("settings.brewPath.currentPath")}</label>
                            <div className="settings-input-row">
                                <input
                                    id="settings-brew-path"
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
                            <h3>
                                {t("settings.mirrorSource.title")}
                                <span className="settings-badge">BETA</span>
                            </h3>
                            <span className="settings-card-value">{getMirrorDisplayName()}</span>
                        </div>
                        <ChevronRight
                            className={`settings-card-chevron ${isMirrorSourceExpanded ? "rotated" : ""}`}
                            size={20}
                        />
                    </button>

                    <div className={`settings-card-content ${isMirrorSourceExpanded ? "show" : ""}`}>
                        <p className="settings-card-description">{t("settings.mirrorSource.description")}</p>

                        <div className="settings-input-group">
                            <label htmlFor="settings-mirror-source">{t("settings.mirrorSource.selectMirror")}</label>
                            <select
                                id="settings-mirror-source"
                                value={mirrorSource}
                                onChange={(e) => handleMirrorSourceChange(e.target.value)}
                                disabled={savingMirror}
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
                                    <label htmlFor="settings-mirror-git-remote">
                                        {t("settings.mirrorSource.customGitRemote")}
                                    </label>
                                    <input
                                        id="settings-mirror-git-remote"
                                        type="text"
                                        value={customGitRemote}
                                        onChange={(e) => setCustomGitRemote(e.target.value)}
                                        placeholder="https://mirrors.example.com/git/homebrew/brew.git"
                                        disabled={savingMirror}
                                    />
                                </div>
                                <div className="settings-input-group">
                                    <label htmlFor="settings-mirror-bottle-domain">
                                        {t("settings.mirrorSource.customBottleDomain")}
                                    </label>
                                    <input
                                        id="settings-mirror-bottle-domain"
                                        type="text"
                                        value={customBottleDomain}
                                        onChange={(e) => setCustomBottleDomain(e.target.value)}
                                        placeholder="https://mirrors.example.com/homebrew-bottles"
                                        disabled={savingMirror}
                                    />
                                </div>
                            </div>
                        )}

                        <div className="settings-info-box">
                            <Info size={16} />
                            <span>{t("settings.mirrorSource.note")}</span>
                        </div>

                        <div className="settings-card-actions">
                            <button
                                type="button"
                                className="settings-btn-secondary"
                                onClick={handleResetMirrorSource}
                                disabled={savingMirror}
                            >
                                <RotateCcw size={16} />
                                {t("settings.buttons.reset")}
                            </button>
                            <button
                                type="button"
                                className="settings-btn-primary"
                                onClick={handleSaveMirrorSource}
                                disabled={savingMirror}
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

                    <div className={`settings-card-content ${isProxyExpanded ? "show" : ""}`}>
                        <p className="settings-card-description">{t("settings.proxy.description")}</p>

                        <div className="settings-input-group">
                            <label htmlFor="settings-proxy">{t("settings.proxy.currentProxy")}</label>
                            <input
                                id="settings-proxy"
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
                                style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                            >
                                <span>{t("settings.proxy.testConnection")}</span>
                            </label>
                            <div className="settings-input-row">
                                <input
                                    id="settings-proxy-test-url"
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
                                    {testingProxy ? <Loader2 className="spin" size={16} /> : <Globe size={16} />}
                                    <span style={{ marginLeft: "6px" }}>
                                        {testingProxy ? t("settings.proxy.testing") : t("settings.proxy.testButton")}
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

                    <div className={`settings-card-content ${isOutdatedFlagExpanded ? "show" : ""}`}>
                        <p className="settings-card-description">{t("settings.outdatedFlag.description")}</p>

                        <div className="settings-input-group">
                            <label htmlFor="settings-outdated-flag">{t("settings.outdatedFlag.selectFlag")}</label>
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
                                {savingOutdatedFlag ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
                                {savingOutdatedFlag ? t("settings.buttons.saving") : t("settings.buttons.save")}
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

                    <div className={`settings-card-content ${isCaskAppDirExpanded ? "show" : ""}`}>
                        <p className="settings-card-description">{t("settings.caskAppDir.description")}</p>

                        <div className="settings-input-group">
                            <label htmlFor="settings-cask-app-dir">{t("settings.caskAppDir.currentDir")}</label>
                            <div className="settings-input-row">
                                <input
                                    id="settings-cask-app-dir"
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
                                {savingCaskAppDir ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
                                {savingCaskAppDir ? t("settings.buttons.saving") : t("settings.buttons.save")}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Admin Username Card */}
                <div className={`settings-card ${isAdminUsernameExpanded ? "expanded" : ""}`}>
                    <button
                        type="button"
                        className="settings-card-header"
                        onClick={() => setIsAdminUsernameExpanded(!isAdminUsernameExpanded)}
                        aria-expanded={isAdminUsernameExpanded}
                    >
                        <div className="settings-card-icon">
                            <Shield size={20} />
                        </div>
                        <div className="settings-card-info">
                            <h3>{t("settings.adminUsername.title")}</h3>
                            <span className="settings-card-value">
                                {adminUsername || t("settings.adminUsername.currentUser")}
                            </span>
                        </div>
                        <ChevronRight
                            className={`settings-card-chevron ${isAdminUsernameExpanded ? "rotated" : ""}`}
                            size={20}
                        />
                    </button>

                    <div className={`settings-card-content ${isAdminUsernameExpanded ? "show" : ""}`}>
                        <p className="settings-card-description">{t("settings.adminUsername.description")}</p>

                        <div className="settings-info-box" style={{ marginBottom: "1rem" }}>
                            <Info size={16} />
                            <span>{t("settings.adminUsername.info")}</span>
                        </div>

                        <div className="settings-input-group">
                            <label htmlFor="settings-admin-username">{t("settings.adminUsername.label")}</label>
                            <input
                                id="settings-admin-username"
                                type="text"
                                value={newAdminUsername}
                                onChange={(e) => setNewAdminUsername(e.target.value)}
                                placeholder={t("settings.adminUsername.placeholder")}
                                disabled={savingAdminUsername}
                            />
                        </div>

                        <div className="settings-card-actions">
                            <button
                                type="button"
                                className="settings-btn-secondary"
                                onClick={handleResetAdminUsername}
                                disabled={savingAdminUsername || newAdminUsername === adminUsername}
                            >
                                <RotateCcw size={16} />
                                {t("settings.buttons.reset")}
                            </button>
                            <button
                                type="button"
                                className="settings-btn-primary"
                                onClick={handleSaveAdminUsername}
                                disabled={savingAdminUsername || newAdminUsername.trim() === adminUsername}
                            >
                                {savingAdminUsername ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
                                {savingAdminUsername ? t("settings.buttons.saving") : t("settings.buttons.save")}
                            </button>
                        </div>
                    </div>
                </div>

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
                            <span className="settings-card-value">{t("settings.advancedOptions.subtitle")}</span>
                        </div>
                        <ChevronRight
                            className={`settings-card-chevron ${isAdvancedOptsExpanded ? "rotated" : ""}`}
                            size={20}
                        />
                    </button>

                    <div className={`settings-card-content ${isAdvancedOptsExpanded ? "show" : ""}`}>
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
                                {savingCustomCaskOpts ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
                                {savingCustomCaskOpts ? t("settings.buttons.saving") : t("settings.buttons.save")}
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
                                disabled={savingCustomOutdatedArgs || newCustomOutdatedArgs === customOutdatedArgs}
                            >
                                <RotateCcw size={16} />
                                {t("settings.buttons.reset")}
                            </button>
                            <button
                                type="button"
                                className="settings-btn-primary"
                                onClick={handleSaveCustomOutdatedArgs}
                                disabled={
                                    savingCustomOutdatedArgs || newCustomOutdatedArgs.trim() === customOutdatedArgs
                                }
                            >
                                {savingCustomOutdatedArgs ? (
                                    <Loader2 className="spin" size={16} />
                                ) : (
                                    <Check size={16} />
                                )}
                                {savingCustomOutdatedArgs ? t("settings.buttons.saving") : t("settings.buttons.save")}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default SettingsView;
