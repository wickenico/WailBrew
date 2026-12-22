export type AnnouncementLink = {
    labelKey: string;
    url: string;
    icon: "notes" | "star" | "community" | "heart";
};

/** Add future announcements with a new, stable ID; previously dismissed IDs stay dismissed. */
export interface Announcement {
    id: string;
    minimumVersion: string;
    titleKey: string;
    descriptionKey: string;
    links?: readonly AnnouncementLink[];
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
