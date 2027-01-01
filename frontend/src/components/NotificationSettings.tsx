import { Bell, CircleCheck, CircleX, RefreshCw } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import {
    GetNotificationSettings,
    OpenNotificationSettings,
    RequestNotificationPermission,
    SetNotificationSettings,
} from "../../bindings/WailBrew/app";
import type { NotificationSettings as Settings } from "../../bindings/WailBrew/backend/config/models";

const KINDS = [
    { id: "updates", icon: <RefreshCw size={20} /> },
    { id: "finished", icon: <CircleCheck size={20} /> },
    { id: "failed", icon: <CircleX size={20} /> },
] as const;

/** Switches for the macOS notifications, and a way out when macOS blocks them. */
export default function NotificationSettings() {
    const { t } = useTranslation();
    const [settings, setSettings] = useState<Settings | null>(null);
    const [blocked, setBlocked] = useState(false);

    useEffect(() => {
        GetNotificationSettings()
            .then((value) => setSettings(value ?? null))
            .catch((error) => console.error("Failed to get notification settings:", error));
    }, []);

    const enabled = settings?.enabled ?? false;
    useEffect(() => {
        setBlocked(false);
        if (!enabled) return;
        let current = true;
        // macOS asks the user only the first time. Afterwards this just reads the
        // decision, which can change in System Settings while WailBrew is open.
        const checkPermission = () => {
            RequestNotificationPermission()
                .then((allowed) => current && setBlocked(!allowed))
                .catch((error) => console.error("Failed to check the notification permission:", error));
        };
        checkPermission();
        window.addEventListener("focus", checkPermission);
        return () => {
            current = false;
            window.removeEventListener("focus", checkPermission);
        };
    }, [enabled]);

    if (!settings) return null;

    const toggle = async (key: keyof Settings) => {
        const next = { ...settings, [key]: !settings[key] };
        setSettings(next);
        try {
            await SetNotificationSettings(next);
        } catch (error) {
            setSettings(settings);
            toast.error(String(error));
        }
    };

    const openSystemSettings = () => {
        OpenNotificationSettings().catch((error) => toast.error(String(error)));
    };

    const row = (key: keyof Settings, icon: ReactNode, disabled = false, extra?: ReactNode) => (
        <div className="settings-card settings-switch-row" key={key}>
            <div className="settings-card-header">
                <div className="settings-card-icon">{icon}</div>
                <div className="settings-card-info">
                    <h3>{t(`settings.notifications.${key}.title`)}</h3>
                    <span className="settings-card-value">{t(`settings.notifications.${key}.description`)}</span>
                    {extra}
                </div>
                <button
                    type="button"
                    className={`settings-toggle ${settings[key] ? "active" : ""}`}
                    onClick={() => void toggle(key)}
                    aria-checked={settings[key]}
                    role="switch"
                    aria-label={t(`settings.notifications.${key}.title`)}
                    disabled={disabled}
                />
            </div>
        </div>
    );

    return (
        <>
            {row(
                "enabled",
                <Bell size={20} />,
                false,
                blocked && (
                    <div role="status">
                        <span className="settings-security-warning">{t("settings.notifications.blocked")}</span>
                        <button
                            type="button"
                            className="settings-group-action settings-notification-action"
                            onClick={openSystemSettings}
                        >
                            {t("buttons.openSystemSettings")}
                        </button>
                    </div>
                ),
            )}
            {KINDS.map(({ id, icon }) => row(id, icon, !enabled))}
        </>
    );
}
