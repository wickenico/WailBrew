import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import {
    CreateSnapshot,
    DeleteSnapshot,
    ListSnapshots,
    RestoreSnapshot,
    RevealSnapshot,
} from "../../bindings/WailBrew/app";
import type { SnapshotEntry } from "../types";

interface SnapshotOptions {
    /** Snapshots load lazily the first time this is true. */
    active: boolean;
    /** Runs the restore with a live log and reloads all lists afterwards (useBrewfileImport). */
    runRestore: (title: string, run: () => PromiseLike<string>) => Promise<void>;
}

/** Brewfile snapshots: list, create, restore (optionally removing extras), delete, reveal. */
export function useSnapshots({ active, runRestore }: SnapshotOptions) {
    const { t } = useTranslation();

    const [snapshots, setSnapshots] = useState<SnapshotEntry[]>([]);
    const [snapshotsLoaded, setSnapshotsLoaded] = useState(false);
    const [loadingSnapshots, setLoadingSnapshots] = useState(false);
    const [creatingSnapshot, setCreatingSnapshot] = useState(false);
    const [showSnapshotNameDialog, setShowSnapshotNameDialog] = useState(false);
    const [snapshotToRestore, setSnapshotToRestore] = useState<SnapshotEntry | null>(null);
    const [snapshotToDelete, setSnapshotToDelete] = useState<SnapshotEntry | null>(null);
    const [restoreCleanup, setRestoreCleanup] = useState(false);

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

    // biome-ignore lint/correctness/useExhaustiveDependencies: loadSnapshots is recreated every render
    useEffect(() => {
        if (active && !snapshotsLoaded && !loadingSnapshots) {
            void loadSnapshots();
        }
    }, [active, snapshotsLoaded, loadingSnapshots]);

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
        const cleanup = restoreCleanup;
        setSnapshotToRestore(null);
        await runRestore(t("snapshots.restoring", { name: snapshot.label || snapshot.fileName }), () =>
            RestoreSnapshot(snapshot.fileName, cleanup),
        );
    };

    const handleDeleteSnapshot = (snapshot: SnapshotEntry) => setSnapshotToDelete(snapshot);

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

    return {
        /** One of its dialogs covers the app. */
        dialogOpen: Boolean(showSnapshotNameDialog || snapshotToRestore || snapshotToDelete),
        snapshots,
        loadingSnapshots,
        creatingSnapshot,
        showSnapshotNameDialog,
        snapshotToRestore,
        snapshotToDelete,
        restoreCleanup,
        setRestoreCleanup,
        handleNewSnapshot,
        handleConfirmNewSnapshot,
        handleRestoreSnapshot,
        handleConfirmRestoreSnapshot,
        handleDeleteSnapshot,
        handleConfirmDeleteSnapshot,
        handleRevealSnapshot,
        cancelNewSnapshot: () => setShowSnapshotNameDialog(false),
        cancelRestoreSnapshot: () => setSnapshotToRestore(null),
        cancelDeleteSnapshot: () => setSnapshotToDelete(null),
    };
}

export type Snapshots = ReturnType<typeof useSnapshots>;
