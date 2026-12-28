import { TriangleAlert } from "lucide-react";
import type React from "react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PreviewBrewCommand } from "../../bindings/WailBrew/app";
import { useModalA11y } from "../hooks/useModalA11y";
import ClipboardButton from "./ClipboardButton";

export interface CommandSpec {
    action:
        | "install"
        | "adopt"
        | "adopt-replace"
        | "uninstall"
        | "uninstall-pinned"
        | "upgrade"
        | "upgrade-selected"
        | "upgrade-all"
        | "tap"
        | "untap"
        | "untrust"
        | "trust";
    targets: string[];
    // upgrade-selected only: casks, upgraded in their own run with --cask.
    caskTargets?: string[];
    isCask?: boolean;
    zap?: boolean;
}

interface ConfirmDialogProps {
    open: boolean;
    message: string;
    onConfirm: () => void;
    onCancel: () => void;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
    dependents?: string[];
    checkboxLabel?: string;
    checkboxHint?: string;
    checkboxChecked?: boolean;
    onCheckboxChange?: (checked: boolean) => void;
    commandSpec?: CommandSpec;
    children?: React.ReactNode;
}

const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
    open,
    message,
    onConfirm,
    onCancel,
    confirmLabel,
    cancelLabel,
    destructive,
    dependents,
    checkboxLabel,
    checkboxHint,
    checkboxChecked,
    onCheckboxChange,
    commandSpec,
    children,
}) => {
    const { t } = useTranslation();
    const [command, setCommand] = useState<string>("");
    const messageId = useId();
    const boxRef = useRef<HTMLDivElement>(null);

    useModalA11y(open, onCancel, boxRef);

    const action = commandSpec?.action;
    const targets = commandSpec?.targets;
    const isCask = commandSpec?.isCask ?? false;
    const zap = commandSpec?.zap ?? false;
    // Serialized so the effect compares target values instead of array identity.
    const targetKey = targets ? targets.join("\u0000") : "";
    const caskTargets = commandSpec?.caskTargets;
    const caskTargetKey = caskTargets ? caskTargets.join("\u0000") : "";

    useEffect(() => {
        if (!open || !action) {
            setCommand("");
            return;
        }

        let cancelled = false;
        const resolvedTargets = targetKey === "" ? [] : targetKey.split("\u0000");
        const resolvedCaskTargets = caskTargetKey === "" ? [] : caskTargetKey.split("\u0000");
        Promise.resolve()
            .then(() => PreviewBrewCommand(action, resolvedTargets, isCask, zap, resolvedCaskTargets))
            .then((preview) => {
                if (!cancelled) setCommand(preview);
            })
            .catch(() => {
                if (!cancelled) setCommand("");
            });

        return () => {
            cancelled = true;
        };
    }, [open, action, targetKey, caskTargetKey, isCask, zap]);

    if (!open) return null;

    const defaultConfirmLabel = confirmLabel || t("buttons.yes");
    const defaultCancelLabel = cancelLabel || t("buttons.cancel");

    return (
        <div className="confirm-overlay">
            <div
                className="confirm-box"
                ref={boxRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={messageId}
                tabIndex={-1}
            >
                <p id={messageId}>{message}</p>
                {children}
                {dependents && dependents.length > 0 && (
                    <div className="confirm-dependents-warning">
                        <span className="confirm-dependents-title">
                            <TriangleAlert size={14} strokeWidth={2} />
                            {t("dialogs.dependentsWarning", { count: dependents.length })}
                        </span>
                        <div className="confirm-dependents-chips">
                            {dependents.map((dep) => (
                                <span key={dep} className="confirm-dependent-chip">
                                    {dep}
                                </span>
                            ))}
                        </div>
                    </div>
                )}
                {checkboxLabel && onCheckboxChange && (
                    <div className="confirm-checkbox">
                        <label>
                            <input
                                type="checkbox"
                                checked={!!checkboxChecked}
                                onChange={(e) => onCheckboxChange(e.target.checked)}
                            />
                            <span>{checkboxLabel}</span>
                        </label>
                        {checkboxHint && <span className="confirm-checkbox-hint">{checkboxHint}</span>}
                    </div>
                )}
                {command && (
                    <div className="confirm-command">
                        <span className="confirm-command-label">{t("dialogs.commandPreview")}</span>
                        <div className="confirm-command-row">
                            <code className="confirm-command-text" dir="ltr">
                                {command}
                            </code>
                            <ClipboardButton
                                key={command}
                                value={command}
                                className="confirm-command-copy"
                                label={t("dialogs.copyCommand")}
                                successLabel={t("dialogs.commandCopied")}
                            />
                        </div>
                    </div>
                )}
                <div className="confirm-actions">
                    <button type="button" onClick={onCancel} data-initial-focus>
                        {defaultCancelLabel}
                    </button>
                    <button type="button" className={destructive ? "destructive" : "primary"} onClick={onConfirm}>
                        {defaultConfirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ConfirmDialog;
