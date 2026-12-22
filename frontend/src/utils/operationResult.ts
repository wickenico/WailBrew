export type OperationStatus = "completed" | "failed" | "cancelled";

export interface OperationResult {
    status: OperationStatus;
    message: string;
}

// Never infer success from localized log text, even for an invalid payload.
export function parseOperationResult(payload: string): OperationResult {
    try {
        const { status, message } = JSON.parse(payload);
        if (typeof message === "string" && (status === "completed" || status === "failed" || status === "cancelled")) {
            return { status, message };
        }
    } catch {
        // Keep the original text for diagnostics.
    }
    return { status: "failed", message: payload };
}
