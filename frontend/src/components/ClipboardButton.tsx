import { Check, Copy, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

interface ClipboardButtonProps {
    value: string;
    label: string;
    successLabel: string;
    errorLabel?: string;
    text?: string;
    showFeedbackText?: boolean;
    className?: string;
    disabled?: boolean;
    size?: number;
}

/** Copy feedback belongs to the button, not a notification. */
export default function ClipboardButton({
    value,
    label,
    successLabel,
    errorLabel,
    text,
    showFeedbackText = false,
    className,
    disabled,
    size = 14,
}: ClipboardButtonProps) {
    const { t } = useTranslation();
    const [feedback, setFeedback] = useState<{ result: "copied" | "failed" } | null>(null);

    useEffect(() => {
        if (!feedback) return;
        const timer = setTimeout(() => setFeedback(null), 2000);
        return () => clearTimeout(timer);
    }, [feedback]);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(value);
            setFeedback({ result: "copied" });
        } catch {
            setFeedback({ result: "failed" });
        }
    };

    const status = feedback?.result;
    const accessibleLabel =
        status === "copied" ? successLabel : status === "failed" ? errorLabel || t("logDialog.copyFailed") : label;
    const Icon = status === "copied" ? Check : status === "failed" ? X : Copy;
    const color = status === "copied" ? "var(--success)" : status === "failed" ? "var(--error-color)" : undefined;

    return (
        <button
            type="button"
            className={className}
            disabled={disabled}
            onClick={copy}
            title={accessibleLabel}
            aria-label={accessibleLabel}
        >
            <Icon size={size} color={color} aria-hidden="true" />
            {text !== undefined && (
                <span aria-live={showFeedbackText ? "polite" : undefined}>
                    {showFeedbackText && feedback ? accessibleLabel : text}
                </span>
            )}
            {!showFeedbackText && (
                <span className="sr-only" aria-live="polite">
                    {feedback ? accessibleLabel : ""}
                </span>
            )}
        </button>
    );
}
