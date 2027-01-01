import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    GetBrewServiceInfo,
    GetBrewServicePid,
    GetBrewServices,
    RestartBrewService,
    RunBrewService,
    StartBrewService,
    StopBrewService,
} from "../../bindings/WailBrew/app";
import type { ServiceEntry } from "../components/ServicesTable";
import { errorMessage } from "../utils/errors";
import { useOperationListeners } from "./useOperationListeners";

/** Output that means launchd refused to bootstrap the service (already loaded, or needs root). */
const BOOTSTRAP_FAILURE =
    /bootstrap failed: 5|input\/output error|exited with 5|as root for richer|re-running the command as root/i;

interface ServicesOptions {
    /** True while the services view is open and the app has finished loading; triggers the lazy load. */
    active: boolean;
}

/**
 * Homebrew-managed services (`brew services`): the lazily loaded list, the
 * selection, the info dialog, and start/stop/restart/run with live output.
 */
export function useServices({ active }: ServicesOptions) {
    const { t } = useTranslation();
    const listeners = useOperationListeners();

    const [services, setServices] = useState<ServiceEntry[]>([]);
    const [servicesLoaded, setServicesLoaded] = useState(false);
    const [servicesError, setServicesError] = useState("");
    const [loadingServices, setLoadingServices] = useState(false);
    const [selectedService, setSelectedService] = useState<ServiceEntry | null>(null);
    const [serviceActionLogs, setServiceActionLogs] = useState<string | null>(null);
    const [isServiceActionRunning, setIsServiceActionRunning] = useState(false);
    const [serviceInfoLogs, setServiceInfoLogs] = useState<string | null>(null);
    const [showServiceInfo, setShowServiceInfo] = useState(false);

    // Load Homebrew-managed services (lazy loaded when the view opens).
    const loadServices = async () => {
        if (loadingServices) return;
        setLoadingServices(true);
        try {
            setServices(await GetBrewServices());
            setServicesError("");
        } catch (err) {
            console.error("Error loading services:", err);
            setServicesError(errorMessage(err));
            setServices([]);
        } finally {
            // A failed load is not repeated until the next refresh.
            setServicesLoaded(true);
            setLoadingServices(false);
        }
    };

    // biome-ignore lint/correctness/useExhaustiveDependencies: loadServices only reads the guarded flags below
    useEffect(() => {
        if (active && !servicesLoaded && !loadingServices) {
            void loadServices();
        }
    }, [active, servicesLoaded, loadingServices]);

    const refreshServices = async () => {
        setServicesLoaded(false);
        await loadServices();
    };

    /** Forget the list so the next visit reloads it (e.g. after a full refresh). */
    const resetServices = useCallback(() => {
        setServices([]);
        setServicesError("");
        setServicesLoaded(false);
    }, []);

    /** Load the list again, now or on the next visit, keeping the current rows meanwhile. */
    const reloadServices = useCallback(() => setServicesLoaded(false), []);

    const clearSelectedService = useCallback(() => setSelectedService(null), []);

    const handleServiceSelect = async (service: ServiceEntry) => {
        setSelectedService(service);
        // Fetch the PID for running services (the list JSON doesn't include it).
        if (service.status === "started") {
            try {
                const pid = await GetBrewServicePid(service.name);
                setSelectedService((prev) =>
                    prev && prev.name === service.name ? { ...prev, pid: pid > 0 ? pid : undefined } : prev,
                );
            } catch (err) {
                console.error("Failed to load service PID:", err);
            }
        }
    };

    const handleShowServiceInfo = async (service: ServiceEntry) => {
        setSelectedService(service);
        setShowServiceInfo(true);
        setServiceInfoLogs(t("dialogs.gettingInfo", { name: service.name }));
        try {
            setServiceInfoLogs(await GetBrewServiceInfo(service.name));
        } catch (error) {
            setServiceInfoLogs(
                `${t("dialogs.serviceInfo", { name: service.name })}\n${t("errors.detail", { error: errorMessage(error) })}`,
            );
        }
    };

    // Run a service action (start/stop/restart/run) while streaming live output.
    const runServiceAction = async (service: ServiceEntry, action: (name: string) => Promise<string>) => {
        setSelectedService(service);
        setIsServiceActionRunning(true);
        const initialLog = t("dialogs.serviceActionLogs", { name: service.name });
        setServiceActionLogs(initialLog);

        // Accumulate logs in a ref-like holder so we can inspect them for known
        // failure patterns once the action completes (state updates are async).
        const logs = { current: initialLog };

        listeners.listen(
            "serviceActionProgress",
            (progress: string) => {
                setServiceActionLogs((prevLogs) => {
                    const next = prevLogs ? `${prevLogs}\n${progress}` : progress;
                    logs.current = next;
                    return next;
                });
            },
            "serviceActionComplete",
            async () => {
                // Surface a friendly hint when launchd refuses to bootstrap the service
                if (BOOTSTRAP_FAILURE.test(logs.current)) {
                    setServiceActionLogs(
                        (prevLogs) =>
                            `${prevLogs ?? ""}\n\n${t("services.hints.bootstrapFailed", { name: service.name })}`,
                    );
                }
                setIsServiceActionRunning(false);
                // Refresh the services list to reflect the new status
                await refreshServices();
            },
        );

        try {
            await action(service.name);
        } catch (error) {
            // The backend call itself failed, so no "complete" event will come
            const message = t("errors.operationFailed", { error: String(error) });
            setServiceActionLogs((prevLogs) => (prevLogs ? `${prevLogs}\n${message}` : message));
            setIsServiceActionRunning(false);
            listeners.fail();
        }
    };

    // Starting a service that is in an "error" state (or otherwise still
    // registered with launchd) fails with "Bootstrap failed: 5". Route those
    // through restart (stop + start) so the action self-heals.
    const handleStartService = (service: ServiceEntry) =>
        runServiceAction(service, service.status === "error" ? RestartBrewService : StartBrewService);
    const handleStopService = (service: ServiceEntry) => runServiceAction(service, StopBrewService);
    const handleRestartService = (service: ServiceEntry) => runServiceAction(service, RestartBrewService);
    const handleRunService = (service: ServiceEntry) => runServiceAction(service, RunBrewService);

    const closeServiceActionLogs = () => {
        setServiceActionLogs(null);
        setIsServiceActionRunning(false);
    };

    const closeServiceInfo = () => {
        setServiceInfoLogs(null);
        setShowServiceInfo(false);
    };

    return {
        /** One of its dialogs covers the app. */
        dialogOpen: Boolean(serviceActionLogs !== null || showServiceInfo),
        serviceActionStatus: listeners.status,
        services,
        servicesError,
        loadingServices,
        selectedService,
        serviceActionLogs,
        isServiceActionRunning,
        serviceInfoLogs,
        showServiceInfo,
        refreshServices,
        resetServices,
        reloadServices,
        clearSelectedService,
        handleServiceSelect,
        handleShowServiceInfo,
        handleStartService,
        handleStopService,
        handleRestartService,
        handleRunService,
        closeServiceActionLogs,
        closeServiceInfo,
    };
}

export type Services = ReturnType<typeof useServices>;
