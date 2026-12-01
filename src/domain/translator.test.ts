import { describe, expect, it } from "vitest";
import {
    createTranslatorPreset,
    getCurrentTranslatorPresetFromState,
    normalizeTranslatorPresetState,
    type TranslatorPresetStateLike,
} from "./translator";

// 원본: reference/src/ts/translator/presets.test.ts:26-94 (파일 입출력 시험은 formats 로 간다)
describe("normalizeTranslatorPresetState", () => {
    it("creates a default preset from legacy translator settings", () => {
        const state: TranslatorPresetStateLike = {
            translatorPrompt: "Translate to {{slot}}.",
            translatorMaxResponse: 321,
        };

        normalizeTranslatorPresetState(state);

        expect(state.translatorPresets).toEqual([
            {
                name: "Default",
                prompt: "Translate to {{slot}}.",
                maxResponse: 321,
            },
        ]);
        expect(state.translatorPresetId).toBe(0);
        expect(state.translatorPrompt).toBe("Translate to {{slot}}.");
        expect(state.translatorMaxResponse).toBe(321);
    });

    it("clamps invalid preset ids and syncs legacy fields from the selected preset", () => {
        const state: TranslatorPresetStateLike = {
            translatorPrompt: "legacy",
            translatorMaxResponse: 1000,
            translatorPresets: [
                createTranslatorPreset("Fast", {
                    prompt: "Fast preset",
                    maxResponse: 128,
                }),
            ],
            translatorPresetId: 99,
        };

        normalizeTranslatorPresetState(state);

        expect(state.translatorPresetId).toBe(0);
        expect(state.translatorPrompt).toBe("Fast preset");
        expect(state.translatorMaxResponse).toBe(128);
    });
});

describe("getCurrentTranslatorPresetFromState", () => {
    it("reuses a valid selected preset without renormalizing the preset array", () => {
        const presets = [
            createTranslatorPreset("Default", {
                prompt: "Default prompt",
                maxResponse: 128,
            }),
            createTranslatorPreset("Detailed", {
                prompt: "Detailed prompt",
                maxResponse: 256,
            }),
        ];
        const state: TranslatorPresetStateLike = {
            translatorPrompt: "legacy prompt",
            translatorMaxResponse: 1000,
            translatorPresets: presets,
            translatorPresetId: 1,
        };

        const preset = getCurrentTranslatorPresetFromState(state);

        expect(preset).toBe(presets[1]);
        expect(state.translatorPresets).toBe(presets);
        expect(state.translatorPrompt).toBe("Detailed prompt");
        expect(state.translatorMaxResponse).toBe(256);
    });
});
