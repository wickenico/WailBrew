import { useEffect, useRef, useState } from "react";
import { GetAdoptableApps } from "../../bindings/WailBrew/app";
import type { AdoptScanResult } from "../types";

/**
 * Scan for apps that can be adopted into Homebrew casks. Scans the first time
 * `active` becomes true; later scans come from the rescan button or after an adoption.
 */
export function useAdoptableScan(active: boolean) {
    const [adoptResult, setAdoptResult] = useState<AdoptScanResult | null>(null);
    const [adoptError, setAdoptError] = useState<string | null>(null);
    const [scanningAdoptable, setScanningAdoptable] = useState(false);
    const scanRequestedRef = useRef(false);

    const scanAdoptableApps = async () => {
        scanRequestedRef.current = true;
        setScanningAdoptable(true);
        setAdoptError(null);
        try {
            // The generated binding types the status fields as plain strings.
            setAdoptResult((await GetAdoptableApps()) as AdoptScanResult);
        } catch (err) {
            setAdoptError(String(err));
        } finally {
            setScanningAdoptable(false);
        }
    };

    // biome-ignore lint/correctness/useExhaustiveDependencies: run only when the view becomes active
    useEffect(() => {
        if (active && !scanRequestedRef.current) void scanAdoptableApps();
    }, [active]);

    return { adoptResult, adoptError, scanningAdoptable, scanAdoptableApps };
}
