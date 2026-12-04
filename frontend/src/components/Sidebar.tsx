/// <reference types="react" />
import {
    AppWindow,
    Beer,
    ChartPie,
    FolderGit2,
    History,
    Layers,
    Leaf,
    Library,
    type LucideIcon,
    Package,
    PackagePlus,
    RefreshCw,
    Rocket,
    ShieldAlert,
    Sparkles,
    Stethoscope,
    TrendingUp,
} from "lucide-react";
import type React from "react";
import { useTranslation } from "react-i18next";
import appIcon from "../assets/images/appicon_256.png";
import type { View } from "../types";
import { formatShortcut } from "../utils/shortcuts";
import "./Sidebar.css";

interface SidebarProps {
    view: View;
    setView: (view: View) => void;
    packagesCount: number;
    casksCount: number;
    updatableCount: number;
    allCount: number;
    allCasksCount: number;
    adoptableCount: number;
    leavesCount: number;
    repositoriesCount: number;
    servicesCount: number;
    securityCount: number;
    onClearSelection: () => void;
    appVersion: string;
    onOpenAbout: () => void;
    sidebarWidth?: number;
    sidebarRef?: React.RefObject<HTMLElement | null>;
    isCollapsed?: boolean;
}

interface NavigationItem {
    view: View;
    icon: LucideIcon;
    label: string;
    shortcut: string;
    shift?: boolean;
    badge?: number | string;
    needsAttention?: boolean;
    beta?: boolean;
}

interface NavigationSection {
    title: string;
    items: NavigationItem[];
}

const Sidebar: React.FC<SidebarProps> = ({
    view,
    setView,
    packagesCount,
    casksCount,
    updatableCount,
    allCount,
    allCasksCount,
    adoptableCount,
    leavesCount,
    repositoriesCount,
    servicesCount,
    securityCount,
    onClearSelection,
    appVersion,
    onOpenAbout,
    sidebarWidth,
    sidebarRef,
    isCollapsed = false,
}) => {
    const { t } = useTranslation();

    const sections: NavigationSection[] = [
        {
            title: t("sidebar.packages"),
            items: [
                {
                    view: "installed",
                    icon: Package,
                    label: t("sidebar.installed"),
                    badge: packagesCount,
                    shortcut: "1",
                },
                { view: "casks", icon: AppWindow, label: t("sidebar.casks"), badge: casksCount, shortcut: "2" },
                {
                    view: "updatable",
                    icon: RefreshCw,
                    label: t("sidebar.outdated"),
                    badge: updatableCount,
                    needsAttention: updatableCount > 0,
                    shortcut: "3",
                },
                { view: "leaves", icon: Leaf, label: t("sidebar.leaves"), badge: leavesCount, shortcut: "4" },
                {
                    view: "repositories",
                    icon: FolderGit2,
                    label: t("sidebar.repositories"),
                    badge: repositoriesCount,
                    shortcut: "5",
                },
            ],
        },
        {
            title: t("sidebar.browseInstall"),
            items: [
                {
                    view: "all",
                    icon: Library,
                    label: t("sidebar.allFormulae"),
                    badge: allCount === -1 ? "—" : allCount,
                    shortcut: "6",
                },
                {
                    view: "allCasks",
                    icon: Layers,
                    label: t("sidebar.allCasks"),
                    badge: allCasksCount === -1 ? "—" : allCasksCount,
                    shortcut: "7",
                },
                {
                    view: "trending",
                    icon: TrendingUp,
                    label: t("sidebar.trending"),
                    shortcut: "T",
                    shift: true,
                },
                {
                    view: "adoptable",
                    icon: PackagePlus,
                    label: t("sidebar.adoptable"),
                    badge: adoptableCount >= 0 ? adoptableCount : undefined,
                    shortcut: "A",
                    shift: true,
                },
            ],
        },
        {
            title: t("sidebar.tools"),
            items: [
                { view: "homebrew", icon: Beer, label: t("sidebar.homebrew"), shortcut: "8" },
                { view: "services", icon: Rocket, label: t("sidebar.services"), badge: servicesCount, shortcut: "P" },
                { view: "doctor", icon: Stethoscope, label: t("sidebar.doctor"), shortcut: "9" },
                {
                    view: "security",
                    icon: ShieldAlert,
                    label: t("sidebar.security"),
                    badge: securityCount >= 0 ? securityCount : undefined,
                    needsAttention: securityCount > 0,
                    shortcut: "V",
                    shift: true,
                },
                { view: "cleanup", icon: Sparkles, label: t("sidebar.cleanup"), shortcut: "0" },
                { view: "snapshots", icon: History, label: t("sidebar.snapshots"), shortcut: "B" },
                { view: "dashboard", icon: ChartPie, label: t("sidebar.dashboard"), shortcut: "D", beta: true },
            ],
        },
    ];

    const navigate = (nextView: View) => {
        setView(nextView);
        onClearSelection();
    };

    return (
        <nav
            className={`sidebar${isCollapsed ? " collapsed" : ""}`}
            ref={sidebarRef}
            style={!isCollapsed && sidebarWidth ? { width: `${sidebarWidth}px` } : undefined}
            aria-label={t("sidebar.packages")}
        >
            <div className="sidebar-drag-region" style={{ "--wails-draggable": "drag" } as React.CSSProperties} />
            {sections.map((section) => (
                <section className="sidebar-section" key={section.title}>
                    <h4>{section.title}</h4>
                    <ul>
                        {section.items.map(
                            ({ view: itemView, icon: Icon, label, shortcut, shift, badge, needsAttention, beta }) => {
                                const isActive = view === itemView;
                                return (
                                    <li className="sidebar-nav-item" key={itemView}>
                                        <button
                                            type="button"
                                            className={`sidebar-nav-button${isActive ? " active" : ""}`}
                                            onClick={() => navigate(itemView)}
                                            title={isCollapsed ? label : undefined}
                                            aria-current={isActive ? "page" : undefined}
                                        >
                                            <Icon className="sidebar-icon" size={16} strokeWidth={2} />
                                            <span className="sidebar-label">{label}</span>
                                            {beta && <span className="settings-badge sidebar-beta-badge">BETA</span>}
                                            {badge !== undefined && (
                                                <span className={`badge${needsAttention ? " badge-attention" : ""}`}>
                                                    {badge}
                                                </span>
                                            )}
                                            <span className="sidebar-shortcut">
                                                {formatShortcut(shortcut, { shift })}
                                            </span>
                                        </button>
                                    </li>
                                );
                            },
                        )}
                    </ul>
                </section>
            ))}
            <div className="sidebar-footer">
                <span className="sidebar-footer-version">
                    <img src={appIcon} alt="" />
                    WailBrew v{appVersion}
                </span>
                <button type="button" onClick={onOpenAbout}>
                    {t("about.title")}
                </button>
            </div>
        </nav>
    );
};

export default Sidebar;
