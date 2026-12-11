import { vi } from "vitest";
import * as app from "../../bindings/WailBrew/app";

/**
 * Gives every function of the (auto-mocked) generated bindings a resolved
 * `undefined`, so components that call many bindings on mount don't crash on
 * the `undefined.then(...)` an unconfigured mock returns. Override single
 * bindings afterwards with `vi.mocked(X).mockResolvedValue(...)`.
 *
 * Needs `vi.mock("../../../bindings/WailBrew/app")` in the test file.
 */
export function resolveAllBindings(): void {
    for (const value of Object.values(app)) {
        if (vi.isMockFunction(value)) {
            value.mockReset();
            value.mockResolvedValue(undefined as never);
        }
    }
}
