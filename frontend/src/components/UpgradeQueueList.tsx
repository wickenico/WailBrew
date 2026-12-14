import { ListOrdered, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { PackageEntry } from "../types";
import { packageTarget } from "../utils/packages";

interface UpgradeQueueListProps {
    queue: PackageEntry[];
    onRemove: (target: string) => void;
    onClear: () => void;
}

/** The packages waiting behind the running update, in upgrade order (#664). */
export default function UpgradeQueueList({ queue, onRemove, onClear }: UpgradeQueueListProps) {
    const { t } = useTranslation();
    if (queue.length === 0) return null;

    return (
        <section className="upgrade-queue" aria-label={t("upgradeQueue.title", { count: queue.length })}>
            <div className="upgrade-queue-header">
                <ListOrdered size={14} />
                <span>{t("upgradeQueue.title", { count: queue.length })}</span>
                <button type="button" className="upgrade-queue-clear" onClick={onClear}>
                    {t("upgradeQueue.clear")}
                </button>
            </div>
            <ol className="upgrade-queue-list">
                {queue.map((pkg) => {
                    const target = packageTarget(pkg);
                    return (
                        <li key={target} className="upgrade-queue-item">
                            <span className="upgrade-queue-name" title={target}>
                                {pkg.name}
                            </span>
                            <button
                                type="button"
                                className="upgrade-queue-remove"
                                onClick={() => onRemove(target)}
                                title={t("upgradeQueue.removeButton", { name: pkg.name })}
                                aria-label={t("upgradeQueue.removeButton", { name: pkg.name })}
                            >
                                <X size={12} />
                            </button>
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}
