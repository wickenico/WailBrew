import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { GetMacOSVersion } from "../../bindings/WailBrew/app";
import ConfirmDialog from "./ConfirmDialog";

interface PermissionDialogProps {
    open: boolean;
    kind: "disk" | "adopt" | "uninstall";
    app?: string;
    paths?: string[];
    onConfirm: () => void;
    onCancel: () => void;
}

/** Unknown versions get conditional, least-privilege guidance, never an unconditional full-access request. */
function hasLegacyPermissions(version: string): boolean {
    const match = /^(\d+)\.(\d+)(?:\.\d+)*$/.exec(version.trim());
    if (!match) return false;
    const major = Number(match[1]);
    const minor = Number(match[2]);
    return major < 27 || (major === 27 && minor < 3);
}

export default function PermissionDialog({ open, kind, app, paths, onConfirm, onCancel }: PermissionDialogProps) {
    const { t } = useTranslation();
    const [version, setVersion] = useState("");

    // Read the OS version only when a permission issue actually occurs.
    useEffect(() => {
        if (!open || version) return;
        let active = true;
        Promise.resolve()
            .then(() => GetMacOSVersion())
            .then((value) => {
                if (active && typeof value === "string") setVersion(value);
            })
            .catch((error) => console.error("Could not read macOS version:", error));
        return () => {
            active = false;
        };
    }, [open, version]);

    const legacy = hasLegacyPermissions(version);
    const message =
        kind === "disk"
            ? t(legacy ? "dialogs.fullDiskAccessRequired" : "dialogs.granularDiskAccessRequired")
            : t(
                  legacy
                      ? kind === "adopt"
                          ? "dialogs.appManagementRequired"
                          : "dialogs.appManagementRequiredUninstall"
                      : "dialogs.granularAppAccessRequired",
                  { app },
              );

    return (
        <ConfirmDialog
            open={open}
            message={message}
            onConfirm={onConfirm}
            onCancel={onCancel}
            confirmLabel={t("buttons.openSystemSettings")}
        >
            {kind === "disk" && !!paths?.length && (
                <div className="permission-paths">
                    <span>{t("dialogs.permissionDeniedPaths")}</span>
                    <ul>
                        {paths.map((path) => (
                            <li key={path} dir="ltr">
                                <code>{path}</code>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </ConfirmDialog>
    );
}
