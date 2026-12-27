import { Pin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import {
    GetFavorites,
    GetSortFavoritesToTop,
    PinBrewPackage,
    ToggleFavorite,
    UnpinBrewPackage,
} from "../../bindings/WailBrew/app";
import { showAppToast, ToastCard } from "../components/AppToast";
import type { PackageEntry } from "../types";
import { packageTarget } from "../utils/packages";

interface FavoritesAndPinsOptions {
    updatablePackages: PackageEntry[];
    setPackages: (update: (list: PackageEntry[]) => PackageEntry[]) => void;
    setCasks: (update: (list: PackageEntry[]) => PackageEntry[]) => void;
    setUpdatablePackages: (update: (list: PackageEntry[]) => PackageEntry[]) => void;
    /** Keeps the background check's baseline in step, so only *new* updates are announced. */
    noteOutdatedCount: (count: number) => void;
    /** Called when pinning removed a package from the outdated list. */
    onUpdatesPaused: (pkg: PackageEntry) => void;
}

/** A formula and a cask may share a name, and the outdated list holds both. */
const isSamePackage = (a: PackageEntry, b: PackageEntry) => a.name === b.name && !!a.isCask === !!b.isCask;

/** Favorites (persisted names, sorting, filter) and brew pins (with the "pinned only" filter). */
export function useFavoritesAndPins(options: FavoritesAndPinsOptions) {
    const { t } = useTranslation();
    // The undo action runs from a toast long after its render; read current values.
    const optionsRef = useRef(options);
    optionsRef.current = options;
    const [favorites, setFavorites] = useState<Set<string>>(new Set());
    const [sortFavoritesToTop, setSortFavoritesToTop] = useState(false);
    const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
    const [showPinnedOnly, setShowPinnedOnly] = useState(false);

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

    /** Pins or unpins through brew and updates the installed lists; returns whether it worked. */
    const setPinned = async (pkg: PackageEntry, nextPinned: boolean): Promise<boolean> => {
        try {
            // Pin/Unpin return a result message rather than throwing, matching the
            // other brew-action bindings (Install/Update/Remove), so failures must
            // be detected from the message text instead of a rejected promise.
            const message = nextPinned
                ? await PinBrewPackage(packageTarget(pkg))
                : await UnpinBrewPackage(packageTarget(pkg));
            if (message.includes("❌")) {
                toast.error(message);
                return false;
            }
            const applyPinned = (list: PackageEntry[]) =>
                list.map((p) => (isSamePackage(p, pkg) ? { ...p, isPinned: nextPinned } : p));
            optionsRef.current.setPackages(applyPinned);
            optionsRef.current.setCasks(applyPinned);
            return true;
        } catch (error) {
            console.error("Failed to toggle pin:", error);
            toast.error(String(error));
            return false;
        }
    };

    const undoPause = async (pkg: PackageEntry, index: number) => {
        if (!(await setPinned(pkg, false))) return;
        const { updatablePackages, setUpdatablePackages, noteOutdatedCount } = optionsRef.current;
        // A refresh may have brought the package back already.
        if (updatablePackages.some((p) => isSamePackage(p, pkg))) return;
        setUpdatablePackages((prev) => [...prev.slice(0, index), pkg, ...prev.slice(index)]);
        noteOutdatedCount(updatablePackages.length + 1);
    };

    const handleTogglePin = async (pkg: PackageEntry) => {
        const nextPinned = !pkg.isPinned;
        if (!(await setPinned(pkg, nextPinned)) || !nextPinned) return;

        // Pinning is the mechanism that hides a package from the Updatable view
        // (mirrors brew itself), so drop it immediately for responsive feedback.
        const { updatablePackages, setUpdatablePackages, noteOutdatedCount, onUpdatesPaused } = optionsRef.current;
        const index = updatablePackages.findIndex((p) => isSamePackage(p, pkg));
        if (index === -1) return;
        const outdated = updatablePackages[index];
        setUpdatablePackages((prev) => prev.filter((p) => !isSamePackage(p, pkg)));
        noteOutdatedCount(updatablePackages.length - 1);
        onUpdatesPaused(outdated);

        // The row is gone from the list, so say why and offer the way back.
        showAppToast(`updates-paused-${packageTarget(outdated)}`, 8000, (toastId) => (
            <ToastCard
                toastId={toastId}
                icon={<Pin size={20} color="var(--warning)" />}
                title={t("toast.updatesPaused", { name: outdated.name })}
                action={{ label: t("toast.undo"), onClick: () => void undoPause(outdated, index) }}
            />
        ));
    };

    return {
        favorites,
        sortFavoritesToTop,
        setSortFavoritesToTop,
        showFavoritesOnly,
        setShowFavoritesOnly,
        showPinnedOnly,
        setShowPinnedOnly,
        handleToggleFavorite,
        handleTogglePin,
    };
}
