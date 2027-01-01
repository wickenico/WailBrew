import { useTranslation } from "react-i18next";
import type { TapTrust } from "../../hooks/useTapTrust";
import ConfirmDialog from "../ConfirmDialog";

interface TrustDialogsProps {
    trust: TapTrust;
}

/** Confirms trusting a tap or revoking its trust. */
export default function TrustDialogs({ trust }: TrustDialogsProps) {
    const { t } = useTranslation();
    const { trustPrompt, untrustPrompt, handleTrustConfirmed, handleUntrustConfirmed, cancelTrust, cancelUntrust } =
        trust;
    return (
        <>
            <ConfirmDialog
                open={trustPrompt !== null}
                message={t("dialogs.confirmTrustTap", { name: trustPrompt?.tap })}
                onConfirm={handleTrustConfirmed}
                onCancel={cancelTrust}
                confirmLabel={t("buttons.yesTrust")}
                commandSpec={{
                    action: "trust",
                    targets: trustPrompt ? [trustPrompt.tap] : [],
                }}
            />
            <ConfirmDialog
                open={untrustPrompt !== null}
                message={t("dialogs.confirmUntrustTap", { name: untrustPrompt })}
                onConfirm={handleUntrustConfirmed}
                onCancel={cancelUntrust}
                confirmLabel={t("buttons.yesRevokeTrust")}
                commandSpec={{
                    action: "untrust",
                    targets: untrustPrompt ? [untrustPrompt] : [],
                }}
            />
        </>
    );
}
