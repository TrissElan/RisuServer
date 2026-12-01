// 번역 프리셋 파일 형식(.risutl). 바이트와 TranslatorPreset 사이의 변환만 한다.
import { decode as decodeMsgpack, encode as encodeMsgpack } from '../../shared/msgpack'
import * as fflate from 'fflate'
import { decryptBuffer, encryptBuffer } from '../../shared/crypto'
import { decodeRPack, encodeRPack } from '../../shared/rpack'
import { createTranslatorPreset, type TranslatorPreset } from '../../domain/translator'

interface EncryptedTranslatorPresetFile {
    translatorPresetVersion: 1
    type: 'translator-preset'
    preset: Uint8Array | ArrayBuffer
}

// 원본: reference/src/ts/translator/presets.ts:27
export const translatorPresetFileExtension = 'risutl'
// 원본: reference/src/ts/translator/presets.ts:28
export const translatorPresetImportExtensions = [translatorPresetFileExtension]
// 원본: reference/src/ts/translator/presets.ts:29 (비공개 상수)
const translatorPresetEncryptionKey = 'risutl'

// 원본: reference/src/ts/translator/presets.ts:31-33 (비공개 보조 함수)
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

// 원본: reference/src/ts/translator/presets.ts:35-43 (비공개 보조 함수. domain/translator 에서는 내보내지 않아 같은 것을 둔다)
function isTranslatorPresetValue(value: unknown): value is TranslatorPreset {
    return (
        isRecord(value) &&
        typeof value.name === 'string' &&
        typeof value.prompt === 'string' &&
        typeof value.maxResponse === 'number' &&
        Number.isFinite(value.maxResponse)
    )
}

// 원본: reference/src/ts/translator/presets.ts:45-59 (비공개 보조 함수)
function getBytes(value: unknown): Uint8Array | null {
    if (value instanceof Uint8Array) {
        return value
    }

    if (value instanceof ArrayBuffer) {
        return new Uint8Array(value)
    }

    if (ArrayBuffer.isView(value)) {
        return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    }

    return null
}

// 원본: reference/src/ts/translator/presets.ts:61-68 (비공개 보조 함수)
function isEncryptedTranslatorPresetFile(value: unknown): value is EncryptedTranslatorPresetFile {
    return (
        isRecord(value) &&
        value.translatorPresetVersion === 1 &&
        value.type === 'translator-preset' &&
        getBytes(value.preset) !== null
    )
}

// 원본: reference/src/ts/translator/presets.ts:85-88 (비공개 보조 함수)
function sanitizeFileNamePart(value: string): string {
    const sanitized = value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
    return sanitized.length > 0 ? sanitized : 'preset'
}

// 원본: reference/src/ts/translator/presets.ts:171-215 (비공개 함수)
async function decodeEncryptedTranslatorPresetFile(data: Uint8Array): Promise<TranslatorPreset> {
    let encodedPreset: Uint8Array
    try {
        encodedPreset = await decodeRPack(data)
    } catch {
        throw new Error('Invalid translator preset file.')
    }

    let decodedContainer: unknown

    try {
        decodedContainer = decodeMsgpack(fflate.decompressSync(encodedPreset))
    } catch {
        throw new Error('Invalid translator preset file.')
    }

    if (!isEncryptedTranslatorPresetFile(decodedContainer)) {
        throw new Error('Invalid translator preset file.')
    }

    const encryptedPreset = getBytes(decodedContainer.preset)

    if (!encryptedPreset) {
        throw new Error('Invalid translator preset file.')
    }

    let decryptedPreset: ArrayBuffer

    try {
        decryptedPreset = await decryptBuffer(encryptedPreset, translatorPresetEncryptionKey)
    } catch {
        throw new Error('Invalid translator preset file.')
    }

    const parsedPreset: unknown = decodeMsgpack(new Uint8Array(decryptedPreset))

    if (!isTranslatorPresetValue(parsedPreset)) {
        throw new Error('Invalid translator preset file.')
    }

    return createTranslatorPreset(
        parsedPreset.name.trim().length > 0 ? parsedPreset.name : 'Imported Preset',
        parsedPreset
    )
}

// 원본: reference/src/ts/translator/presets.ts:217-232
// now: 원본에서 fflate 가 gzip 머리에 적던 Date.now()(밀리초). 근거: reference/src/ts/translator/presets.ts:231
export async function encodeTranslatorPresetFile(preset: TranslatorPreset, now: number): Promise<Uint8Array> {
    const normalizedPreset = createTranslatorPreset(
        preset.name.trim().length > 0 ? preset.name : 'Preset',
        preset
    )
    const encryptedPreset = new Uint8Array(
        await encryptBuffer(encodeMsgpack(normalizedPreset), translatorPresetEncryptionKey)
    )
    const payload: EncryptedTranslatorPresetFile = {
        translatorPresetVersion: 1,
        type: 'translator-preset',
        preset: encryptedPreset,
    }

    return await encodeRPack(fflate.compressSync(encodeMsgpack(payload), { mtime: now }))
}

// 원본: reference/src/ts/translator/presets.ts:234-236
export async function decodeTranslatorPresetFile(data: Uint8Array): Promise<TranslatorPreset> {
    return await decodeEncryptedTranslatorPresetFile(data)
}

// 원본: reference/src/ts/translator/presets.ts:238-240
export function getTranslatorPresetDownloadName(name: string): string {
    return `translator_preset_${sanitizeFileNamePart(name)}.${translatorPresetFileExtension}`
}
