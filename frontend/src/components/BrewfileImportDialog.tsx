import { TriangleAlert } from "lucide-react";
import type React from "react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useModalA11y } from "../hooks/useModalA11y";
import { type BrewfilePreview, groupBrewfileEntries, needsMas, summarizeBrewfile } from "../utils/brewfile";
import "./BrewfileImportDialog.css";

interface BrewfileImportDialogProps {
    preview: BrewfilePreview | null;
    cleanup: boolean;
    onCleanupChange: (cleanup: boolean) => void;
    onConfirm: () => void;
    onCancel: () => void;
}

/** Shows what importing a Brewfile would install before `brew bundle install` runs. */
const BrewfileImportDialog: React.FC<BrewfileImportDialogProps> = ({
    preview,
    cleanup,
    onCleanupChange,
    onConfirm,
    onCancel,
}) => {
    const { t } = useTranslation();
    const boxRef = useRef<HTMLDivElement>(null);
    useModalA11y(preview !== null, onCancel, boxRef);

    if (!preview) return null;

    const groups = groupBrewfileEntries(preview.entries);
    const summary = summarizeBrewfile(preview);
    const nothingToInstall = summary.missing === 0 && summary.appStore === 0 && preview.otherLines.length === 0;

    return (
        <div className="confirm-overlay">
            <div
                className="confirm-box brewfile-import-box"
                ref={boxRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="brewfile-import-title"
                tabIndex={-1}
            >
                <h4 id="brewfile-import-title" className="brewfile-import-title">
                    {t("brewfileImport.title")}
                </h4>
                <code className="brewfile-import-path" dir="ltr">
                    {preview.path}
                </code>

                <p className="brewfile-import-summary">
                    {nothingToInstall
                        ? t("brewfileImport.allInstalled")
                        : t("brewfileImport.summary", { missing: summary.missing, installed: summary.installed })}
                </p>

                {needsMas(preview) && (
                    <div className="brewfile-import-warning" role="alert">
                        <TriangleAlert size={14} strokeWidth={2} />
                        <span>{t("brewfileImport.masMissing", { count: summary.appStore })}</span>
                    </div>
                )}

                <div className="brewfile-import-list">
                    {groups.map((group) => (
                        <section key={group.kind} className="brewfile-import-group">
                            <h5>
                                {t(`brewfileImport.kind.${group.kind}`)} <span>({group.entries.length})</span>
                            </h5>
                            <ul>
                                {group.entries.map((entry) => (
                                    <li key={`${entry.kind}:${entry.name}`}>
                                        <span className="brewfile-import-name" dir="ltr">
                                            {entry.name}
                                        </span>
                                        <span className={`brewfile-import-status status-${entry.status}`}>
                                            {t(`brewfileImport.status.${entry.status}`)}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>

                {preview.otherLines.length > 0 && (
                    <p className="brewfile-import-note">
                        {t("brewfileImport.otherLines", { count: preview.otherLines.length })}
                    </p>
                )}

                <div className="confirm-checkbox">
                    <label>
                        <input
                            type="checkbox"
                            checked={cleanup}
                            onChange={(event) => onCleanupChange(event.target.checked)}
                        />
                        <span>{t("brewfileImport.cleanup")}</span>
                    </label>
                    <span className="confirm-checkbox-hint">{t("brewfileImport.cleanupHint")}</span>
                </div>

                <div className="confirm-actions">
                    <button type="button" onClick={onCancel}>
                        {t("buttons.cancel")}
                    </button>
                    <button type="button" className={cleanup ? "destructive" : "primary"} onClick={onConfirm}>
                        {t("brewfileImport.confirm")}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default BrewfileImportDialog;
