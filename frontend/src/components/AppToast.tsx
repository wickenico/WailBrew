import { Sparkles, X } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";

// react-hot-toast wraps custom content in its own chrome; ToastCard draws the
// real card, so the wrapper is made invisible.
const transparentToastStyle = {
    background: "transparent",
    border: "none",
    boxShadow: "none",
    padding: 0,
} as const;

/** Shows a card toast at the bottom centre. `render` receives the toast id. */
export function showAppToast(id: string, duration: number, render: (toastId: string) => ReactElement) {
    toast((t) => render(t.id), {
        id,
        duration,
        position: "bottom-center",
        style: transparentToastStyle,
    });
}

interface ToastAction {
    label: ReactNode;
    onClick: () => void;
    variant?: "accent" | "success" | "update";
    icon?: ReactNode;
}

interface ToastCardProps {
    toastId: string;
    icon: ReactNode;
    title: ReactNode;
    subtitle?: ReactNode;
    children?: ReactNode;
    action?: ToastAction;
}

/** The shared notification card: icon, text, optional action button, dismiss. */
export function ToastCard({ toastId, icon, title, subtitle, children, action }: ToastCardProps) {
    const { t } = useTranslation();
    const hasBody = Boolean(action || children || subtitle);

    return (
        <div className="toast-notification">
            <div className="toast-leading-icon">{icon}</div>
            <div style={{ flex: 1 }}>
                <div
                    style={{
                        fontWeight: hasBody ? 600 : undefined,
                        marginBottom: !subtitle && (action || children) ? "0.5rem" : undefined,
                    }}
                >
                    {title}
                </div>
                {subtitle && (
                    <div style={{ fontSize: "0.85rem", opacity: 0.8, marginBottom: "0.5rem" }}>{subtitle}</div>
                )}
                {children}
                {action && (
                    <button
                        type="button"
                        onClick={() => {
                            action.onClick();
                            toast.dismiss(toastId);
                        }}
                        className={`toast-action-btn toast-action-btn--${action.variant ?? "accent"}`}
                    >
                        {action.icon}
                        {action.label}
                    </button>
                )}
            </div>
            <button
                type="button"
                onClick={() => toast.dismiss(toastId)}
                className="toast-dismiss-btn"
                title={t("common.dismiss")}
                aria-label={t("common.dismiss")}
            >
                <X size={18} />
            </button>
        </div>
    );
}

const MAX_LISTED_PACKAGES = 5;

function PackageNameList({ label, names }: { label: string; names: string[] }) {
    const { t } = useTranslation();
    if (names.length === 0) return null;
    return (
        <div style={{ marginBottom: "0.25rem" }}>
            <strong>{label}</strong> {names.slice(0, MAX_LISTED_PACKAGES).join(", ")}
            {names.length > MAX_LISTED_PACKAGES &&
                ` ${t("toast.andMore", { count: names.length - MAX_LISTED_PACKAGES })}`}
        </div>
    );
}

interface NewPackagesToastProps {
    toastId: string;
    newFormulae: string[];
    newCasks: string[];
    onViewAll: () => void;
}

/** Toast announcing newly discovered formulae/casks (after update or tap). */
export function NewPackagesToast({ toastId, newFormulae, newCasks, onViewAll }: NewPackagesToastProps) {
    const { t } = useTranslation();
    const formulaeText =
        newFormulae.length > 0 ? `${newFormulae.length} ${t("toast.newFormula", { count: newFormulae.length })}` : "";
    const casksText = newCasks.length > 0 ? `${newCasks.length} ${t("toast.newCask", { count: newCasks.length })}` : "";
    const message = [formulaeText, casksText].filter(Boolean).join(t("toast.and"));

    return (
        <ToastCard
            toastId={toastId}
            icon={<Sparkles size={20} color="var(--success)" />}
            title={t("toast.newPackagesDiscovered", { count: newFormulae.length + newCasks.length, message })}
            action={{ label: t("toast.viewAllPackages"), onClick: onViewAll, variant: "success" }}
        >
            <div
                style={{
                    fontSize: "0.8rem",
                    opacity: 0.9,
                    marginBottom: "0.5rem",
                    maxHeight: "100px",
                    overflowY: "auto",
                }}
            >
                <PackageNameList label={t("toast.newFormulaeLabel")} names={newFormulae} />
                <PackageNameList label={t("toast.newCasksLabel")} names={newCasks} />
            </div>
        </ToastCard>
    );
}
