import type { View } from "../types";

export type AnnouncementLink = {
    labelKey: string;
    url: string;
    icon: "notes" | "star" | "community" | "heart";
};

/** One highlight card. An optional action jumps straight to the feature and closes the dialog. */
export type AnnouncementFeature = {
    id: string;
    icon: "history" | "notifications" | "search" | "security";
    titleKey: string;
    descriptionKey: string;
    action?: { labelKey: string; view: View };
};

export const SPONSOR_URL = "https://github.com/sponsors/wickenico";

/** Add future announcements with a new, stable ID; previously dismissed IDs stay dismissed. */
export interface Announcement {
    id: string;
    minimumVersion: string;
    titleKey: string;
    descriptionKey: string;
    links?: readonly AnnouncementLink[];
    features?: readonly AnnouncementFeature[];
    /** Shows a short sponsor note with a link below the subtitle. */
    sponsorHint?: boolean;
    offerLandingTab?: boolean;
    celebration?: "fireworks";
}

export const RELEASE_ANNOUNCEMENTS: readonly Announcement[] = [
    {
        id: "welcome-1.0",
        minimumVersion: "1.0.0",
        titleKey: "announcements.welcome.title",
        descriptionKey: "announcements.welcome.description",
        offerLandingTab: true,
        celebration: "fireworks",
        links: [
            {
                labelKey: "announcements.notes",
                url: "https://github.com/wickenico/WailBrew/releases/tag/v1.0.0",
                icon: "notes",
            },
            {
                labelKey: "announcements.star",
                url: "https://github.com/wickenico/WailBrew",
                icon: "star",
            },
            {
                labelKey: "announcements.community",
                url: "https://www.reddit.com/r/WailBrew",
                icon: "community",
            },
            {
                labelKey: "announcements.support",
                url: "https://github.com/sponsors/wickenico",
                icon: "heart",
            },
        ],
    },
    {
        id: "whats-new-1.1",
        minimumVersion: "1.1.0",
        titleKey: "announcements.whatsNew.title",
        descriptionKey: "announcements.whatsNew.description",
        sponsorHint: true,
        features: [
            {
                id: "history",
                icon: "history",
                titleKey: "announcements.features.history.title",
                descriptionKey: "announcements.features.history.description",
                action: { labelKey: "announcements.features.history.action", view: "history" },
            },
            {
                id: "notifications",
                icon: "notifications",
                titleKey: "announcements.features.notifications.title",
                descriptionKey: "announcements.features.notifications.description",
                action: { labelKey: "announcements.features.notifications.action", view: "settings" },
            },
            {
                id: "search",
                icon: "search",
                titleKey: "announcements.features.search.title",
                descriptionKey: "announcements.features.search.description",
            },
            {
                id: "security",
                icon: "security",
                titleKey: "announcements.features.security.title",
                descriptionKey: "announcements.features.security.description",
                action: { labelKey: "announcements.features.security.action", view: "security" },
            },
        ],
        links: [
            {
                labelKey: "announcements.notes",
                url: "https://github.com/wickenico/WailBrew/releases/tag/v1.1.0",
                icon: "notes",
            },
            {
                labelKey: "announcements.community",
                url: "https://www.reddit.com/r/WailBrew",
                icon: "community",
            },
        ],
    },
];

/** Only real stable versions are eligible (not development placeholders or pre-releases). */
export function meetsAnnouncementVersion(version: string | null, minimum: string): boolean {
    const parse = (value: string | null) => {
        const match = value?.match(/^v?(\d+)\.(\d+)\.(\d+)(?:\+[\w.-]+)?$/);
        return match ? match.slice(1).map(Number) : null;
    };
    const current = parse(version);
    const required = parse(minimum);
    if (!current || !required) return false;
    for (let i = 0; i < 3; i++) {
        if (current[i] !== required[i]) return current[i] > required[i];
    }
    return true;
}

export const announcementStorageKey = (id: string) => `wailbrew.announcements.dismissed.${id}`;
