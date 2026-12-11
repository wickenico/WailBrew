/** Prefixes brew/WailBrew put in front of lines in the untap output. */
const LINE_DECORATION = /^(⚠️|▲|🗑️|❌)\s*/;

/**
 * When `brew untap` is refused because formulae or casks from the tap are
 * still installed, returns their names (parsed from the untap log) so the UI
 * can link to them. Returns an empty list for any other outcome.
 */
export function parseUntapBlockers(allLogs: string): string[] {
    const failed = allLogs.includes("❌") || allLogs.includes("failed") || allLogs.includes("Error:");
    const blockedByInstalled =
        allLogs.includes("contains the following installed") || allLogs.includes("installed formulae or casks");
    if (!failed || !blockedByInstalled) return [];

    const packages: string[] = [];
    let inPackageList = false;

    for (const line of allLogs.split("\n")) {
        const trimmed = line.trim();
        // The package names follow the line announcing the installed packages
        if (trimmed.includes("contains the following installed")) {
            inPackageList = true;
            continue;
        }
        if (inPackageList && trimmed.length > 0) {
            const name = trimmed.replace(LINE_DECORATION, "").trim();
            // Skip lines that are still part of the error message
            if (
                name.length > 0 &&
                !name.includes("Error:") &&
                !name.includes("failed") &&
                !name.includes("exit status") &&
                !name.includes("Refusing to untap") &&
                !name.includes("because it contains")
            ) {
                packages.push(name);
            }
        }
        // The final error line ends the list
        if (trimmed.includes("failed:") || trimmed.includes("exit status")) break;
    }

    return packages;
}
