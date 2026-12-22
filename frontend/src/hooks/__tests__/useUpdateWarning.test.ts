import { describe, expect, it } from "vitest";
import { parseUpdateWarning } from "../useUpdateWarning";

describe("parseUpdateWarning", () => {
    it("is empty after a successful update", () => {
        expect(parseUpdateWarning("")).toBeNull();
        expect(parseUpdateWarning(undefined)).toBeUndefined();
    });

    it("reads the broken taps of a failed update", () => {
        const payload = JSON.stringify({ message: "fatal: not found", brokenTaps: ["abue-ammar/tinycast"] });
        expect(parseUpdateWarning(payload)).toEqual({
            message: "fatal: not found",
            brokenTaps: ["abue-ammar/tinycast"],
        });
    });

    it("tolerates a payload without taps and ignores garbage", () => {
        expect(parseUpdateWarning('{"message":"x"}')).toEqual({ message: "x", brokenTaps: [] });
        expect(parseUpdateWarning("not json")).toBeUndefined();
    });
});
