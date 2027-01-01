import { useTranslation } from "react-i18next";
import type { Services } from "../../hooks/useServices";
import LogDialog from "../LogDialog";

interface ServiceDialogsProps {
    services: Services;
}

/** Log of a service action and the service details. */
export default function ServiceDialogs({ services }: ServiceDialogsProps) {
    const { t } = useTranslation();
    const {
        serviceActionStatus,
        selectedService,
        serviceActionLogs,
        isServiceActionRunning,
        serviceInfoLogs,
        showServiceInfo,
        closeServiceActionLogs,
        closeServiceInfo,
    } = services;
    return (
        <>
            <LogDialog
                open={serviceActionLogs !== null}
                title={
                    selectedService
                        ? t("dialogs.serviceActionLogs", { name: selectedService.name })
                        : t("dialogs.serviceActionLogs")
                }
                log={serviceActionLogs}
                isRunning={isServiceActionRunning}
                status={serviceActionStatus}
                onClose={closeServiceActionLogs}
            />
            <LogDialog
                open={showServiceInfo}
                title={t("dialogs.serviceInfo", { name: selectedService?.name || "" })}
                log={serviceInfoLogs}
                status={null}
                onClose={closeServiceInfo}
                isRunning={false}
            />
        </>
    );
}
