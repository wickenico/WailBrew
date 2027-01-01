import type { View } from "../types";

/**
 * Shared by Settings and announcements that offer to change the start view.
 * The backend accepts the same ids (validLandingTabs in app.go).
 */
export const LANDING_TABS = [
    { id: "installed", labelKey: "sidebar.installed" },
    { id: "dashboard", labelKey: "sidebar.dashboard" },
    { id: "casks", labelKey: "sidebar.casks" },
    { id: "updatable", labelKey: "sidebar.outdated" },
    { id: "leaves", labelKey: "sidebar.leaves" },
    { id: "repositories", labelKey: "sidebar.repositories" },
    { id: "all", labelKey: "sidebar.allFormulae" },
    { id: "allCasks", labelKey: "sidebar.allCasks" },
    { id: "trending", labelKey: "sidebar.trending" },
    { id: "adoptable", labelKey: "sidebar.adoptable" },
    { id: "services", labelKey: "sidebar.services" },
    { id: "homebrew", labelKey: "sidebar.homebrew" },
    { id: "doctor", labelKey: "sidebar.doctor" },
    { id: "cleanup", labelKey: "sidebar.cleanup" },
    { id: "security", labelKey: "sidebar.security" },
    { id: "snapshots", labelKey: "sidebar.snapshots" },
] as const satisfies readonly { id: View; labelKey: string }[];

export type LandingTab = (typeof LANDING_TABS)[number]["id"];

export function isLandingTab(value: string): value is LandingTab {
    return LANDING_TABS.some(({ id }) => id === value);
}
