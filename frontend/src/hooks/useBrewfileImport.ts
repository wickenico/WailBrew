import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { ImportBrewfile, PreviewBrewfile, SelectBrewfile } from "../../bindings/WailBrew/app";
import { type BrewfilePreview, brewfileName } from "../utils/brewfile";
import { onEvent } from "../utils/events";
import { type OperationStatus, parseOperationResult } from "../utils/operationResult";

interface BrewfileImportOptions {
    /** Reloads all lists after an import. */
    refreshPackages: () => Promise<void>;
}

/**
 * Brewfile import: pick a file, preview what it would install, confirm, then
 * stream `brew bundle install` into a log dialog. Started from the Snapshots
 * view or the Tools menu (which only sends the `importBrewfile` event).
 * Restoring a snapshot runs the same command, so it shares the log dialog and
 * only one of them runs at a time (`runBrewfileOperation`).
 */
export function useBrewfileImport({ refreshPackages }: BrewfileImportOptions) {
    const { t } = useTranslation();
    const refreshRef = useRef(refreshPackages);
    refreshRef.current = refreshPackages;

    const [brewfileStatus, setBrewfileStatus] = useState<OperationStatus>();
    const [brewfilePreview, setBrewfilePreview] = useState<BrewfilePreview | null>(null);
    const [brewfileCleanup, setBrewfileCleanup] = useState(false);
    const [brewfileLogs, setBrewfileLogs] = useState<string | null>(null);
    const [brewfileLogTitle, setBrewfileLogTitle] = useState("");
    const [brewfileLogOpen, setBrewfileLogOpen] = useState(false);
    const [isBrewfileImportRunning, setIsBrewfileImportRunning] = useState(false);
    const brewfileLogOpenRef = useRef(false);
    brewfileLogOpenRef.current = brewfileLogOpen;
    const runningRef = useRef(false);

    const handleStartBrewfileImport = async () => {
        if (isBrewfileImportRunning) {
            setBrewfileLogOpen(true);
            return;
        }
        try {
            const path = await SelectBrewfile();
            if (!path) return;
            const preview = (await PreviewBrewfile(path)) as BrewfilePreview | null;
            if (!preview) return;
            setBrewfileCleanup(false);
            setBrewfilePreview(preview);
        } catch (err) {
            toast.error(t("brewfileImport.previewFailed", { error: String(err) }));
        }
    };

    // The Tools menu item only sends an event; the ref keeps the listener on
    // the current handler without re-subscribing every render.
    const startRef = useRef(handleStartBrewfileImport);
    startRef.current = handleStartBrewfileImport;
    useEffect(
        () =>
            onEvent("importBrewfile", () => {
                void startRef.current();
            }),
        [],
    );

    const handleConfirmBrewfileImport = async () => {
        if (!brewfilePreview) return;
        const { path } = brewfilePreview;
        const cleanup = brewfileCleanup;
        setBrewfilePreview(null);
        await runBrewfileOperation(t("brewfileImport.logTitle", { name: brewfileName(path) }), () =>
            ImportBrewfile(path, cleanup),
        );
    };

    /** Runs a backend call that streams brewfileImportProgress events, showing them in the log dialog. */
    const runBrewfileOperation = async (title: string, run: () => PromiseLike<string>) => {
        if (runningRef.current) {
            setBrewfileLogOpen(true);
            return;
        }
        runningRef.current = true;
        setBrewfileLogTitle(title);
        setBrewfileStatus(undefined);
        setBrewfileLogs("");
        setBrewfileLogOpen(true);
        setIsBrewfileImportRunning(true);

        const unlistenProgress = onEvent("brewfileImportProgress", (line: string) => {
            setBrewfileLogs((prev) => (prev ? `${prev}\n${line}` : line));
        });
        let result = "";
        let status: OperationStatus = "failed";
        try {
            // Resolves once brew bundle has finished; output arrives as events meanwhile.
            ({ message: result, status } = parseOperationResult(await run()));
        } catch (err) {
            result = `❌ ${String(err)}`;
            setBrewfileLogs((prev) => (prev ? `${prev}\n${result}` : result));
        } finally {
            unlistenProgress();
            runningRef.current = false;
            setBrewfileStatus(status);
            setIsBrewfileImportRunning(false);
        }
        // The log was closed while it ran: report the outcome instead.
        if (!brewfileLogOpenRef.current && result) {
            if (status === "failed") toast.error(result);
            else if (status === "cancelled") toast(result);
            else toast.success(result);
        }
        await refreshRef.current();
    };

    const handleCloseBrewfileLog = () => {
        setBrewfileLogOpen(false);
        if (!isBrewfileImportRunning) setBrewfileLogs(null);
    };

    return {
        /** One of its dialogs covers the app. */
        dialogOpen: Boolean(brewfilePreview || (brewfileLogs !== null && brewfileLogOpen)),
        brewfileStatus,
        brewfilePreview,
        brewfileCleanup,
        setBrewfileCleanup,
        brewfileLogs,
        brewfileLogTitle,
        brewfileLogOpen,
        isBrewfileImportRunning,
        handleStartBrewfileImport,
        handleConfirmBrewfileImport,
        runBrewfileOperation,
        handleCloseBrewfileLog,
        cancelBrewfilePreview: () => setBrewfilePreview(null),
    };
}

export type BrewfileImport = ReturnType<typeof useBrewfileImport>;
