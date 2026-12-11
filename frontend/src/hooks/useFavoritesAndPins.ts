import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
    GetFavorites,
    GetSortFavoritesToTop,
    PinBrewPackage,
    ToggleFavorite,
    UnpinBrewPackage,
} from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";
import { packageTarget } from "../utils/packages";

interface FavoritesAndPinsOptions {
    setPackages: (update: (list: PackageEntry[]) => PackageEntry[]) => void;
    setCasks: (update: (list: PackageEntry[]) => PackageEntry[]) => void;
    setUpdatablePackages: (update: (list: PackageEntry[]) => PackageEntry[]) => void;
}

/** Favorites (persisted names, sorting, filter) and brew pins (with the "pinned only" filter). */
export function useFavoritesAndPins({ setPackages, setCasks, setUpdatablePackages }: FavoritesAndPinsOptions) {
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
