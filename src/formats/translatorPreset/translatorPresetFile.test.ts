import { createDecipheriv, createHash } from 'node:crypto'
import { decode as decodeMsgpack, encode as encodeMsgpack } from '../../shared/msgpack'
import * as fflate from 'fflate'
import { describe, expect, it } from 'vitest'
import { decodeRPack, encodeRPack } from '../../shared/rpack'
import { encryptBuffer } from '../../shared/crypto'
import { createTranslatorPreset, defaultTranslatorPrompt } from '../../domain/translator'
import {
    decodeTranslatorPresetFile,
    encodeTranslatorPresetFile,
    getTranslatorPresetDownloadName,
    translatorPresetFileExtension,
    translatorPresetImportExtensions,
} from './translatorPresetFile'

// 원본: reference/src/ts/translator/presets.test.ts:96-153 (파일 입출력 시험).
// 원본 시험은 암호화·rpack 을 항등 함수로 바꿔 놓고 돌렸지만, 여기서는 실제 구현으로 돌린다.
const INVALID = 'Invalid translator preset file.'
// gzip 머리에 적히는 시각. 2026-03-04T05:06:07Z = 초 1772600767 = 0x69A7BDBF (fflate gzh: 머리 4~7바이트에 초를 리틀엔디언으로 적는다)
const NOW = Date.UTC(2026, 2, 4, 5, 6, 7)

// 원본 알고리즘을 node:crypto 로 따로 푼다: 키 = SHA-256(키 문자열), IV = 12바이트 0, AES-256-GCM, 끝 16바이트가 태그
function nodeDecrypt(data: Uint8Array, keys: string): Buffer {
    const key = createHash('sha256').update(keys, 'utf8').digest()
    const d = createDecipheriv('aes-256-gcm', key, Buffer.alloc(12))
    d.setAuthTag(Buffer.from(data.subarray(data.length - 16)))
    return Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()])
}

async function makeFile(payload: unknown) {
    return await encodeRPack(fflate.compressSync(encodeMsgpack(payload)))
}

async function makeEncryptedFile(inner: unknown, key = 'risutl', version = 1, type = 'translator-preset') {
    const enc = new Uint8Array(await encryptBuffer(encodeMsgpack(inner), key))
    return await makeFile({ translatorPresetVersion: version, type, preset: enc })
}

describe('파일 형식 상수', () => {
    it('확장자는 risutl 하나만 받는다', () => {
        expect(translatorPresetFileExtension).toBe('risutl')
        expect(translatorPresetImportExtensions).toEqual(['risutl'])
    })
})

describe('encodeTranslatorPresetFile', () => {
    it('rpack -> deflate -> msgpack {translatorPresetVersion: 1, type, preset} 이고 preset 은 AES-GCM(키 risutl)으로 싼 msgpack 이다', async () => {
        const preset = createTranslatorPreset('My Preset', { prompt: 'Translate into {{slot}}.', maxResponse: 256 })
        const encoded = await encodeTranslatorPresetFile(preset, NOW)
        const raw = fflate.decompressSync(await decodeRPack(encoded))
        const c = decodeMsgpack(raw)
        expect(Object.keys(c)).toEqual(['translatorPresetVersion', 'type', 'preset'])
        expect(c.translatorPresetVersion).toBe(1)
        expect(c.type).toBe('translator-preset')
        expect(decodeMsgpack(nodeDecrypt(c.preset, 'risutl'))).toEqual({ name: 'My Preset', prompt: 'Translate into {{slot}}.', maxResponse: 256 })
    })

    it('바이트는 손으로 쌓은 층과 같다(같은 입력이면 항상 같다)', async () => {
        const preset = createTranslatorPreset('A', { prompt: 'p', maxResponse: 5 })
        const enc = new Uint8Array(await encryptBuffer(encodeMsgpack({ name: 'A', prompt: 'p', maxResponse: 5 }), 'risutl'))
        const expected = await encodeRPack(fflate.compressSync(encodeMsgpack({ translatorPresetVersion: 1, type: 'translator-preset', preset: enc }), { mtime: NOW }))
        expect(await encodeTranslatorPresetFile(preset, NOW)).toEqual(expected)
        expect(await encodeTranslatorPresetFile(preset, NOW)).toEqual(await encodeTranslatorPresetFile(preset, NOW))
    })

    it('gzip 머리 4~7바이트에 now 의 초가 리틀엔디언으로 들어간다. now 가 0 이면 0, 1초 다르면 바이트가 다르다', async () => {
        const preset = createTranslatorPreset('A', { prompt: 'p', maxResponse: 5 })
        // 손으로 구한 값: 1772600767 = 0x69A7BDBF -> BF BD A7 69
        const raw = await decodeRPack(await encodeTranslatorPresetFile(preset, NOW))
        expect(Array.from(raw.subarray(4, 8))).toEqual([0xBF, 0xBD, 0xA7, 0x69])
        const zero = await decodeRPack(await encodeTranslatorPresetFile(preset, 0))
        expect(Array.from(zero.subarray(4, 8))).toEqual([0, 0, 0, 0])
        const a = await encodeTranslatorPresetFile(preset, NOW)
        const b = await encodeTranslatorPresetFile(preset, NOW + 1000)
        expect(Array.from(b)).not.toEqual(Array.from(a))
    })

    it('이름이 공백뿐이면 Preset, prompt 가 없으면 빈 문자열, maxResponse 가 유한하지 않으면 1000 으로 쓴다', async () => {
        const encoded = await encodeTranslatorPresetFile({ name: '  ', prompt: undefined as any, maxResponse: NaN }, NOW)
        const c = decodeMsgpack(fflate.decompressSync(await decodeRPack(encoded)))
        expect(decodeMsgpack(nodeDecrypt(c.preset, 'risutl'))).toEqual({ name: 'Preset', prompt: '', maxResponse: 1000 })
    })

    it('JSON 으로는 읽을 수 없는 바이트다', async () => {
        const encoded = await encodeTranslatorPresetFile(createTranslatorPreset('x', { prompt: 'p', maxResponse: 1 }), NOW)
        expect(() => JSON.parse(new TextDecoder().decode(encoded))).toThrow()
    })

    it('기본 번역 프롬프트가 든 번역 프리셋을 .risutl(translatorPresetFileExtension)로 내보냈다 읽으면 같은 값', async () => {
        const preset = createTranslatorPreset('Default', { prompt: defaultTranslatorPrompt, maxResponse: 1000 })
        expect(await decodeTranslatorPresetFile(await encodeTranslatorPresetFile(preset, NOW))).toEqual(preset)
    })
})

describe('decodeTranslatorPresetFile', () => {
    it('만든 뒤 읽으면 같은 데이터가 나온다', async () => {
        const preset = createTranslatorPreset('My Preset', { prompt: 'Translate into {{slot}}.', maxResponse: 256 })
        const decoded = await decodeTranslatorPresetFile(await encodeTranslatorPresetFile(preset, NOW))
        expect(decoded).toEqual(preset)
    })

    it('한글과 대리 쌍 문자도 그대로 돌아온다', async () => {
        const preset = createTranslatorPreset('번역 😀', { prompt: '{{slot}} 로 번역 𠮷', maxResponse: 0 })
        expect(await decodeTranslatorPresetFile(await encodeTranslatorPresetFile(preset, NOW))).toEqual(preset)
    })

    it('이름이 비어 있으면 Imported Preset 이 되고 다른 필드는 그대로다', async () => {
        const file = await makeEncryptedFile({ name: '  ', prompt: 'p', maxResponse: 3 })
        expect(await decodeTranslatorPresetFile(file)).toEqual({ name: 'Imported Preset', prompt: 'p', maxResponse: 3 })
    })

    it('파일에 더 있는 필드는 버리고 name, prompt, maxResponse 만 남긴다', async () => {
        const file = await makeEncryptedFile({ name: 'n', prompt: 'p', maxResponse: 3, extra: 1 })
        expect(await decodeTranslatorPresetFile(file)).toEqual({ name: 'n', prompt: 'p', maxResponse: 3 })
    })

    it('평문 JSON 을 거부한다', async () => {
        const plainJsonPayload = new TextEncoder().encode(JSON.stringify({
            type: 'risu', ver: 1,
            data: { name: 'Plain JSON Preset', prompt: 'Plain JSON prompt', maxResponse: 111 },
        }))
        await expect(decodeTranslatorPresetFile(plainJsonPayload)).rejects.toThrow(INVALID)
    })

    it('번역 프리셋이 아닌 JSON 을 거부한다', async () => {
        const hypaLikePayload = new TextEncoder().encode(JSON.stringify({
            type: 'risu', ver: 1,
            data: { name: 'HypaV3', settings: { summarizationPrompt: 'not a translator preset' } },
        }))
        await expect(decodeTranslatorPresetFile(hypaLikePayload)).rejects.toThrow(INVALID)
    })

    it('빈 파일과 짧은 파일을 거부한다', async () => {
        await expect(decodeTranslatorPresetFile(new Uint8Array(0))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(new Uint8Array([1]))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(new Uint8Array([1, 2, 3, 4, 5]))).rejects.toThrow(INVALID)
    })

    it('잘린 파일을 거부한다', async () => {
        const f = await encodeTranslatorPresetFile(createTranslatorPreset('x', { prompt: 'p', maxResponse: 1 }), NOW)
        await expect(decodeTranslatorPresetFile(f.subarray(0, f.length - 4))).rejects.toThrow(INVALID)
    })

    it('rpack 을 안 쓴 파일(deflate 만)을 거부한다', async () => {
        const enc = new Uint8Array(await encryptBuffer(encodeMsgpack({ name: 'n', prompt: 'p', maxResponse: 1 }), 'risutl'))
        const noRpack = fflate.compressSync(encodeMsgpack({ translatorPresetVersion: 1, type: 'translator-preset', preset: enc }))
        await expect(decodeTranslatorPresetFile(noRpack)).rejects.toThrow(INVALID)
    })

    it('머리가 틀린 상자(버전, 종류, preset 없음)를 거부한다', async () => {
        const enc = new Uint8Array(await encryptBuffer(encodeMsgpack({ name: 'n', prompt: 'p', maxResponse: 1 }), 'risutl'))
        await expect(decodeTranslatorPresetFile(await makeFile({ translatorPresetVersion: 2, type: 'translator-preset', preset: enc }))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(await makeFile({ translatorPresetVersion: 1, type: 'preset', preset: enc }))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(await makeFile({ translatorPresetVersion: 1, type: 'translator-preset' }))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(await makeFile({ translatorPresetVersion: 1, type: 'translator-preset', preset: 'text' }))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(await makeFile(null))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(await makeFile([1, 2]))).rejects.toThrow(INVALID)
    })

    it('다른 키(risupreset)로 암호화된 파일은 복호화에 실패해 거부한다', async () => {
        const f = await makeEncryptedFile({ name: 'n', prompt: 'p', maxResponse: 1 }, 'risupreset')
        await expect(decodeTranslatorPresetFile(f)).rejects.toThrow(INVALID)
    })

    it('복호화한 내용이 번역 프리셋 모양이 아니면 거부한다', async () => {
        await expect(decodeTranslatorPresetFile(await makeEncryptedFile({ name: 'n', prompt: 'p' }))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(await makeEncryptedFile({ name: 1, prompt: 'p', maxResponse: 1 }))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(await makeEncryptedFile({ name: 'n', prompt: 'p', maxResponse: NaN }))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(await makeEncryptedFile({ name: 'n', prompt: 'p', maxResponse: Infinity }))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(await makeEncryptedFile('str'))).rejects.toThrow(INVALID)
        await expect(decodeTranslatorPresetFile(await makeEncryptedFile(null))).rejects.toThrow(INVALID)
    })

    it('복호화는 됐지만 msgpack 으로 읽을 수 없으면 원본처럼 같은 메시지로 감싸지 않고 읽기 오류를 그대로 던진다', async () => {
        const enc = new Uint8Array(await encryptBuffer(new Uint8Array([0x81]), 'risutl'))
        const f = await makeFile({ translatorPresetVersion: 1, type: 'translator-preset', preset: enc })
        const err = await decodeTranslatorPresetFile(f).then(() => null, (e: Error) => e)
        expect(err).toBeInstanceOf(Error)
        expect(err!.message).not.toBe(INVALID)
    })
})

describe('getTranslatorPresetDownloadName', () => {
    it('파일 이름에 못 쓰는 글자를 _ 로 바꾼다', () => {
        expect(getTranslatorPresetDownloadName('My/Translator:Preset')).toBe('translator_preset_My_Translator_Preset.risutl')
        expect(getTranslatorPresetDownloadName('a<b>c"d\\e|f?g*h')).toBe('translator_preset_a_b_c_d_e_f_g_h.risutl')
    })

    it('제어 문자는 _ 로 바꾸고 앞뒤 공백은 지운다', () => {
        expect(getTranslatorPresetDownloadName(' a\u0000b\u001fc ')).toBe('translator_preset_a_b_c.risutl')
    })

    it('비거나 공백뿐이면 preset', () => {
        expect(getTranslatorPresetDownloadName('')).toBe('translator_preset_preset.risutl')
        expect(getTranslatorPresetDownloadName('   ')).toBe('translator_preset_preset.risutl')
    })

    it('한글과 대리 쌍은 그대로 둔다', () => {
        expect(getTranslatorPresetDownloadName('번역😀')).toBe('translator_preset_번역😀.risutl')
    })
})
