import type React from "react";
import { useTranslation } from "react-i18next";
import ClipboardButton from "./ClipboardButton";
import type { ServiceEntry } from "./ServicesTable";

interface ServiceInfoProps {
    service: ServiceEntry | null;
}

const ServiceInfo: React.FC<ServiceInfoProps> = ({ service }) => {
    const { t } = useTranslation();
    if (!service) {
        return (
            <p>
                <strong>{t("services.noSelection")}</strong>
            </p>
        );
    }

    const known = ["started", "stopped", "error", "scheduled", "none", "other", "unknown"];
    const statusLabel = known.includes(service.status) ? t(`services.status.${service.status}`) : service.status;

    return (
        <>
            <p>
                <strong>{service.name}</strong>
            </p>
            <p>
                {t("services.statusLabel")}: {statusLabel || t("common.notAvailable")}
            </p>
            <p>
                {t("services.user")}: {service.user || t("common.notAvailable")}
            </p>
            {service.status === "started" && service.pid ? (
                <p style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    {t("services.pid")}: {service.pid}
                    <ClipboardButton
                        key={`${service.name}:${service.pid}`}
                        value={String(service.pid)}
                        className="pid-copy-button"
                        label={t("services.copyPid")}
                        successLabel={t("services.pidCopied")}
                    />
                </p>
            ) : null}
        </>
    );
};

export default ServiceInfo;
