/**
 * Readable text for a rejected binding call or thrown value. Wails rejects
 * with an Error-like object whose message carries the Go error, while plain
 * String(error) would show "Error: ..." or "[object Object]".
 */
export function errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (typeof error === "object" && error !== null && "message" in error) {
        return String((error as { message: unknown }).message);
    }
    return String(error);
}
