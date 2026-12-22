import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { TakePendingDeepLink } from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";
import { type DeepLink, resolveDeepLinkPackage } from "../utils/deepLink";
import { onEvent } from "../utils/events";
import type { UpdateCheckStatus } from "./useUpdateWarning";

interface DeepLinkOptions {
    updateCheckStatus: UpdateCheckStatus;
    startupUpdatePending?: boolean;
    /** Links run once the installed lists are loaded, so they see the real installed state. */
    loading: boolean;
    packages: PackageEntry[];
    casks: PackageEntry[];
    updatableCount: number;
    /** `wailbrew://update`: open the updatable view ... */
    showUpdatable: () => void;
    /** ... and ask to update everything. */
    updateAll: () => void;
    install: (pkg: PackageEntry) => void;
    showInfo: (pkg: PackageEntry) => void;
    refreshPackages: (() => void) | (() => Promise<void>);
    importBrewfile: (() => void) | (() => Promise<void>);
    exportBrewfile: (() => void) | (() => Promise<void>);
}

/**
 * wailbrew:// links (deeplink.go). The backend keeps the latest link until it is
 * taken: on start for a link that launched the app, and on "deepLinkPending" for
 * links sent while it runs. Install and update only open their confirmation dialogs.
 */
export function useDeepLinks(options: DeepLinkOptions) {
    const { t } = useTranslation();
    const optionsRef = useRef(options);
    optionsRef.current = options;
    const [pendingDeepLink, setPendingDeepLink] = useState<DeepLink | null>(null);

    useEffect(() => {
        const takeLink = async () => {
            try {
                const link = await TakePendingDeepLink();
                if (link) setPendingDeepLink(link);
            } catch (err) {
                console.error("Failed to read deep link:", err);
            }
        };
        const unsubscribe = onEvent("deepLinkPending", () => {
            void takeLink();
        });
        void takeLink();
        return unsubscribe;
    }, []);

    // biome-ignore lint/correctness/useExhaustiveDependencies: run once per link, after loading
    useEffect(() => {
        if (!pendingDeepLink || options.loading) return;
        const link = pendingDeepLink;
        if ((link.action === "update" || link.action === "check") && options.startupUpdatePending) {
            optionsRef.current.showUpdatable();
            return;
        }
        setPendingDeepLink(null);
        const {
            packages,
            casks,
            updatableCount,
            showUpdatable,
            updateAll,
            install,
            showInfo,
            refreshPackages,
            importBrewfile,
            exportBrewfile,
        } = optionsRef.current;

        const run = (action: (() => void) | (() => Promise<void>)) => {
            Promise.resolve()
                .then(action)
                .catch((error) => {
                    console.error("Failed to handle deep link:", error);
                    toast.error(String(error));
                });
        };
        if (link.action === "check") {
            showUpdatable();
            run(refreshPackages);
            return;
        }
        if (link.action === "import") {
            run(importBrewfile);
            return;
        }
        if (link.action === "export") {
            run(exportBrewfile);
            return;
        }

        if (link.action === "update") {
            showUpdatable();
            // The list can still contain stale rows while a check runs or after a query error.
            if (optionsRef.current.updateCheckStatus !== "complete") return;
            if (updatableCount > 0) {
                updateAll();
            } else {
                toast.success(t("table.allUpToDate"));
            }
            return;
        }

        const pkg = resolveDeepLinkPackage(link, packages, casks);
        if (!pkg) return;
        if (link.action === "install" && !pkg.isInstalled) {
            install(pkg);
            return;
        }
        if (link.action === "install") {
            toast(t("deepLink.alreadyInstalled", { name: pkg.name }));
        }
        showInfo(pkg);
    }, [pendingDeepLink, options.loading, options.startupUpdatePending]);
}
