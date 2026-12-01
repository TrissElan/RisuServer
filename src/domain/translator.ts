// 번역 프리셋의 저장 형식과 상태 정규화. 파일 입출력(.risutl)은 가져오지 않았다.

// 원본: reference/src/ts/translator/presets.ts:6-10
export interface TranslatorPreset {
    name: string;
    prompt: string;
    maxResponse: number;
}

// 원본: reference/src/ts/translator/presets.ts:12-17
export interface TranslatorPresetStateLike {
    translatorPrompt?: string;
    translatorMaxResponse?: number;
    translatorPresets?: unknown[];
    translatorPresetId?: number;
}

// 원본: reference/src/ts/translator/presets.ts:25-26
export const defaultTranslatorPrompt =
    "You are a translator. translate the following html or text into {{slot}}. do not output anything other than the translation.";

// 원본: reference/src/ts/translator/presets.ts:31-33 (비공개 보조 함수)
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

// 원본: reference/src/ts/translator/presets.ts:35-43 (비공개 보조 함수)
function isTranslatorPresetValue(value: unknown): value is TranslatorPreset {
    return (
        isRecord(value) &&
        typeof value.name === "string" &&
        typeof value.prompt === "string" &&
        typeof value.maxResponse === "number" &&
        Number.isFinite(value.maxResponse)
    );
}

// 원본: reference/src/ts/translator/presets.ts:70-75 (비공개 보조 함수)
function getDefaultTranslatorPreset(state: TranslatorPresetStateLike): TranslatorPreset {
    return createTranslatorPreset("Default", {
        prompt: state.translatorPrompt ?? "",
        maxResponse: state.translatorMaxResponse ?? 1000,
    });
}

// 원본: reference/src/ts/translator/presets.ts:77-83 (비공개 보조 함수)
function getNormalizedTranslatorPresetName(name: unknown, index: number): string {
    if (typeof name === "string" && name.trim().length > 0) {
        return name;
    }

    return `Preset ${index + 1}`;
}

// 원본: reference/src/ts/translator/presets.ts:90-102
export function createTranslatorPreset(
    name = "New Preset",
    existing: Partial<TranslatorPreset> = {}
): TranslatorPreset {
    return {
        name,
        prompt: typeof existing.prompt === "string" ? existing.prompt : "",
        maxResponse:
            typeof existing.maxResponse === "number" && Number.isFinite(existing.maxResponse)
                ? existing.maxResponse
                : 1000,
    };
}

// 원본: reference/src/ts/translator/presets.ts:104-130
export function normalizeTranslatorPresetState<T extends TranslatorPresetStateLike>(state: T): T {
    const defaultPreset = getDefaultTranslatorPreset(state);
    const sourcePresets =
        Array.isArray(state.translatorPresets) && state.translatorPresets.length > 0
            ? state.translatorPresets
            : [defaultPreset];

    state.translatorPresets = sourcePresets.map((preset, index) => {
        const normalizedPreset = isRecord(preset) ? preset : {};
        return createTranslatorPreset(
            getNormalizedTranslatorPresetName(normalizedPreset.name, index),
            normalizedPreset
        );
    });

    const requestedId =
        typeof state.translatorPresetId === "number" && Number.isInteger(state.translatorPresetId)
            ? state.translatorPresetId
            : 0;

    state.translatorPresetId = Math.min(
        Math.max(requestedId, 0),
        Math.max(state.translatorPresets.length - 1, 0)
    );

    return syncCurrentTranslatorPresetToLegacyFields(state);
}

// 원본: reference/src/ts/translator/presets.ts:132-145
export function syncCurrentTranslatorPresetToLegacyFields<T extends TranslatorPresetStateLike>(
    state: T
): T {
    const preset = state.translatorPresets?.[state.translatorPresetId ?? 0];

    if (!isTranslatorPresetValue(preset)) {
        return normalizeTranslatorPresetState(state);
    }

    state.translatorPrompt = preset.prompt;
    state.translatorMaxResponse = preset.maxResponse;

    return state;
}

// 원본: reference/src/ts/translator/presets.ts:147-169
export function getCurrentTranslatorPresetFromState<T extends TranslatorPresetStateLike>(
    state: T
): TranslatorPreset {
    const presetId =
        typeof state.translatorPresetId === "number" && Number.isInteger(state.translatorPresetId)
            ? state.translatorPresetId
            : -1;
    const preset = Array.isArray(state.translatorPresets) ? state.translatorPresets[presetId] : undefined;

    if (!isTranslatorPresetValue(preset)) {
        const normalizedState = normalizeTranslatorPresetState(state);
        const normalizedPreset =
            normalizedState.translatorPresets?.[normalizedState.translatorPresetId ?? 0];
        return isTranslatorPresetValue(normalizedPreset)
            ? normalizedPreset
            : getDefaultTranslatorPreset(normalizedState);
    }

    state.translatorPrompt = preset.prompt;
    state.translatorMaxResponse = preset.maxResponse;

    return preset;
}
