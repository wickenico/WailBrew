import { AppWindow, Package } from "lucide-react";
import { useEffect, useState } from "react";
import { GetAppIcon } from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";

// Virtualized cards remount on scroll. Share pending reads and bound the number of
// native icon conversions, including when the user scrolls quickly.
const icons = new Map<string, Promise<string>>();
const slots = [Promise.resolve(), Promise.resolve(), Promise.resolve()];

function loadIcon(path: string, version: string) {
    const key = JSON.stringify([path, version]);
    const cached = icons.get(key);
    if (cached) return cached;
    const slot = slots.shift() ?? Promise.resolve();
    const result = slot.then(() => GetAppIcon(path)).catch(() => "");
    slots.push(result.then(() => undefined));
    if (icons.size >= 128) icons.delete(icons.keys().next().value as string);
    icons.set(key, result);
    return result;
}

export default function PackageCardIcon({ pkg }: { pkg: PackageEntry }) {
    const path = pkg.isCask && pkg.isInstalled ? pkg.appPath : undefined;
    const [icon, setIcon] = useState("");
    useEffect(() => {
        setIcon("");
        if (!path) return;
        let active = true;
        const timer = setTimeout(() => {
            loadIcon(path, pkg.installedVersion).then((url) => {
                if (active) setIcon(url);
            });
        }, 80);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [path, pkg.installedVersion]);

    return (
        <span className="package-card-icon">
            {icon ? (
                <img src={icon} alt="" onError={() => setIcon("")} />
            ) : pkg.isCask ? (
                <AppWindow size={22} />
            ) : (
                <Package size={22} />
            )}
        </span>
    );
}
