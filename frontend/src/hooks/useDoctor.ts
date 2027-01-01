import { type Dispatch, type SetStateAction, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { ExecuteBrewDoctorCommand, GetDeprecatedFormulae, RunBrewDoctor } from "../../bindings/WailBrew/app";
import type { PackageEntry } from "../types";
import { errorMessage } from "../utils/errors";

interface DoctorOptions {
    setSelectedDeprecatedPackage: Dispatch<SetStateAction<PackageEntry | null>>;
    /** Reloads all lists after a doctor command changed the installation. */
    refreshPackages: () => Promise<void>;
}

/** `brew doctor`: output, deprecated formulae parsed from it, and fix commands. */
export function useDoctor(options: DoctorOptions) {
    const { t } = useTranslation();
    const optionsRef = useRef(options);
    optionsRef.current = options;
    const [doctorLog, setDoctorLog] = useState("");
    const [deprecatedFormulae, setDeprecatedFormulae] = useState<string[]>([]);
    const [runningDoctorCommand, setRunningDoctorCommand] = useState<string | null>(null);

    const clearDoctor = () => {
        setDoctorLog("");
        setDeprecatedFormulae([]);
        optionsRef.current.setSelectedDeprecatedPackage(null);
    };

    const runDoctor = async () => {
        setDoctorLog(t("dialogs.runningDoctor"));
        setDeprecatedFormulae([]);
        optionsRef.current.setSelectedDeprecatedPackage(null);
        try {
            const result = await RunBrewDoctor();
            setDoctorLog(result);
            const deprecated = await GetDeprecatedFormulae(result);
            setDeprecatedFormulae(deprecated || []);
        } catch (error) {
            setDoctorLog(`❌ ${errorMessage(error)}`);
        }
    };

    const runDoctorCommand = async (command: string) => {
        setRunningDoctorCommand(command);
        try {
            const commandResult = await ExecuteBrewDoctorCommand(command);
            // The command ran either way; its output must not get lost.
            const doctorResult = await RunBrewDoctor().catch((error: unknown) => `❌ ${errorMessage(error)}`);
            setDoctorLog(`$ ${command}\n${commandResult}\n\n${t("dialogs.doctorAfterCommand")}\n${doctorResult}`);
            const deprecated = await GetDeprecatedFormulae(doctorResult);
            setDeprecatedFormulae(deprecated || []);
            await optionsRef.current.refreshPackages();
        } catch (error) {
            toast.error(t("dialogs.doctorCommandFailed", { error: errorMessage(error) }));
        } finally {
            setRunningDoctorCommand(null);
        }
    };

    /** Re-parses the deprecated formulae from the last output, e.g. after one was uninstalled. */
    const refreshDeprecated = async () => {
        if (!doctorLog) return;
        try {
            setDeprecatedFormulae((await GetDeprecatedFormulae(doctorLog)) || []);
        } catch (error) {
            console.error("Refreshing deprecated formulae failed:", error);
        }
    };

    return {
        doctorLog,
        deprecatedFormulae,
        runningDoctorCommand,
        clearDoctor,
        runDoctor,
        runDoctorCommand,
        refreshDeprecated,
    };
}
