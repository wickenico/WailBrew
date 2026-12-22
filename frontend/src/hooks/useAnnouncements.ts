import { useState } from "react";
import { announcementStorageKey, meetsAnnouncementVersion, RELEASE_ANNOUNCEMENTS } from "../utils/announcements";

function readDismissed(): Set<string> {
    return new Set(
        RELEASE_ANNOUNCEMENTS.filter(({ id }) => {
            try {
                return localStorage.getItem(announcementStorageKey(id)) === "true";
            } catch {
                return false;
            }
        }).map(({ id }) => id),
    );
}

/** Independent, persistent dismissal per announcement, with an isolated development preview. */
export function useAnnouncements(version: string | null) {
    const [dismissed, setDismissed] = useState(readDismissed);
    const [previewId, setPreviewId] = useState<string | null>(null);
    const preview = RELEASE_ANNOUNCEMENTS.find(({ id }) => id === previewId);
    const announcement =
        preview ??
        RELEASE_ANNOUNCEMENTS.find(({ id, minimumVersion }) => {
            return !dismissed.has(id) && meetsAnnouncementVersion(version, minimumVersion);
        });

    const dismiss = () => {
        if (preview) {
            setPreviewId(null);
            return;
        }
        if (!announcement) return;
        setDismissed((previous) => new Set(previous).add(announcement.id));
        try {
            localStorage.setItem(announcementStorageKey(announcement.id), "true");
        } catch {
            // Still dismiss for this session if storage is unavailable.
        }
    };

    return {
        announcement,
        isPreview: Boolean(preview),
        dismiss,
        preview: (id: string) => {
            if (import.meta.env.DEV) setPreviewId(id);
        },
    };
}
