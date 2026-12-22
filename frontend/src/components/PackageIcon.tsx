import { AppWindow, Package } from "lucide-react";
import { useEffect, useState } from "react";
import { GetAppIcon, GetCaskAppDir } from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";
import "./PackageIcon.css";

// Only visible installed casks request icons. Keep the cache bounded and
// limit concurrent native calls; never retrieve remote icons.
const iconCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();
let activeRequests = 0;
const waiting: Array<() => void> = [];
function loadIcon(target: string, version: string): Promise<string> {
    const key = JSON.stringify([target, version]);
    const cached = iconCache.get(key);
    if (cached !== undefined) return Promise.resolve(cached);
    const pending = inFlight.get(key);
    if (pending) return pending;
    const promise = (async () => {
        if (activeRequests >= 3) await new Promise<void>((resolve) => waiting.push(resolve));
        else activeRequests++;
        try {
            const icon = await GetAppIcon(target);
            if (iconCache.size >= 256) {
                const oldest = iconCache.keys().next().value;
                if (oldest !== undefined) iconCache.delete(oldest);
            }
            iconCache.set(key, icon);
            return icon;
        } catch {
            return "";
        } finally {
            inFlight.delete(key);
            const next = waiting.shift();
            if (next) next();
            else activeRequests--;
        }
    })();
    inFlight.set(key, promise);
    return promise;
}

export function PackageIcon({
    pkg,
    version,
    bundle,
    appDir,
    variant = "card",
}: {
    pkg: PackageEntry;
    version: string;
    bundle?: string;
    appDir: string;
    variant?: "card" | "list";
}) {
    const target = bundle ? (bundle.startsWith("/") ? bundle : `${appDir}/${bundle}`) : "";
    const native = !!pkg.isCask && !!pkg.isInstalled && !!target && !!appDir;
    const [loaded, setLoaded] = useState<{ target: string; version: string; icon: string } | null>(null);
    useEffect(() => {
        if (!native) return;
        let cancelled = false;
        // Don't queue requests for items that are only visible during a quick scroll.
        const timer = setTimeout(() => {
            void loadIcon(target, version).then((icon) => {
                if (!cancelled) setLoaded({ target, version, icon });
            });
        }, 120);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [native, target, version]);
    const icon = native && loaded?.target === target && loaded.version === version ? loaded.icon : "";
    const size = variant === "list" ? 16 : 20;
    return (
        <span className={variant === "list" ? "package-list-icon" : "package-card-icon"} aria-hidden="true">
            {icon ? (
                <img src={icon} alt="" />
            ) : pkg.isCask ? (
                <AppWindow size={size} strokeWidth={1.75} />
            ) : (
                <Package size={size} strokeWidth={1.75} />
            )}
        </span>
    );
}

export function useCaskAppDir(enabled: boolean): string {
    const [appDir, setAppDir] = useState("");
    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;
        void GetCaskAppDir()
            .then((dir) => {
                if (!cancelled) setAppDir((dir || "/Applications").replace(/\/$/, ""));
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [enabled]);
    return appDir;
}
