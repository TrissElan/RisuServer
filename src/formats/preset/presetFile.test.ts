import { createDecipheriv, createHash } from 'node:crypto'
import { decode as decodeMsgpack, encode as encodeMsgpack } from '../../shared/msgpack'
import * as fflate from 'fflate'
import { describe, expect, it } from 'vitest'
import { decodeRPack, encodeRPack } from '../../shared/rpack'
import { encryptBuffer } from '../../shared/crypto'
import { createPresetTemplate } from '../../domain/preset'
import { prebuiltPresets } from '../../domain/presetTemplates'
import type { botPreset } from '../../domain/botpreset'
import {
    convertImportedPreset,
    exportPresetJson,
    exportPresetRisup,
    importPresetFile,
    parsePresetFile,
    sanitizePresetForExport,
} from './presetFile'

// 원본에는 프리셋 파일 시험이 없다. 기대값은 원본 코드(database.svelte.ts)를 따라 손으로 구했다.
const bytes = (s: string) => new TextEncoder().encode(s)
const jsonFile = (name: string, v: unknown) => ({ name, data: bytes(JSON.stringify(v)) })
// gzip 머리에 적히는 시각. 2026-03-04T05:06:07Z = 초 1772600767 = 0x69A7BDBF (fflate gzh: 머리 4~7바이트에 초를 리틀엔디언으로 적는다)
const NOW = Date.UTC(2026, 2, 4, 5, 6, 7)

// 원본 알고리즘을 node:crypto 로 따로 푼다: 키 = SHA-256(키 문자열), IV = 12바이트 0, AES-256-GCM, 끝 16바이트가 태그
function nodeDecrypt(data: Uint8Array, keys: string): Buffer {
    const key = createHash('sha256').update(keys, 'utf8').digest()
    const d = createDecipheriv('aes-256-gcm', key, Buffer.alloc(12))
    d.setAuthTag(Buffer.from(data.subarray(data.length - 16)))
    return Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()])
}

// 시험용 프리셋은 긴 문자열(기본 프롬프트, ooba 머리말)을 짧게 바꿔 쓴다.

function shortTemplate(): botPreset {
    const p = createPresetTemplate()
    p.mainPrompt = 'main'
    p.jailbreak = 'jb'
    p.ooba.formating.header = 'h'
    return p
}

function secretPreset(): botPreset {
    const p = shortTemplate()
    p.name = '내 프리셋 😀'
    p.openAIKey = 'sk-secret'
    p.forceReplaceUrl = 'http://a'
    p.forceReplaceUrl2 = 'http://b'
    p.proxyKey = 'pk'
    p.textgenWebUIStreamURL = 'ws://s'
    p.textgenWebUIBlockingURL = 'http://blk'
    p.temperature = 42
    return p
}

describe('내보내기', () => {
    it('sanitizePresetForExport: 키·주소 6개를 비우고 원본 객체는 바꾸지 않는다', () => {
        const p = secretPreset()
        const s = sanitizePresetForExport(p)
        expect(s.openAIKey).toBe('')
        expect(s.forceReplaceUrl).toBe('')
        expect(s.forceReplaceUrl2).toBe('')
        expect(s.proxyKey).toBe('')
        expect(s.textgenWebUIStreamURL).toBe('')
        expect(s.textgenWebUIBlockingURL).toBe('')
        expect(s.temperature).toBe(42)
        expect(p.openAIKey).toBe('sk-secret')
        expect(s).not.toBe(p)
        expect(s.ooba).not.toBe(p.ooba)
    })

    it('JSON: 들여쓰기 2칸 JSON, 이름 + _preset.json', () => {
        const p: botPreset = { ...shortTemplate(), name: 'x', openAIKey: 'k' }
        const r = exportPresetJson(p)
        expect(r.fileName).toBe('x_preset.json')
        const text = Buffer.from(r.buf).toString('utf-8')
        expect(text).toBe(JSON.stringify(r.data, null, 2))
        expect(text.startsWith('{\n  "name": "x",\n  "apiType": "gemini-3-flash-preview",\n  "openAIKey": "",\n')).toBe(true)
        expect(JSON.parse(text).openAIKey).toBe('')
    })

    it('risup: rpack -> deflate -> msgpack {presetVersion: 2, type: preset, preset} 이고 preset 은 AES-GCM(키 risupreset)으로 싼 msgpack 이다', async () => {
        const r = await exportPresetRisup(secretPreset(), NOW)
        expect(r.fileName).toBe('내 프리셋 😀_preset.risup')
        const raw = fflate.decompressSync(await decodeRPack(r.buf))
        expect([...raw.subarray(0, 3)]).toEqual([0xde, 0x00, 0x03]) // msgpack 인코더는 객체를 map16(원소 3개)으로 쓴다
        const container = decodeMsgpack(raw)
        expect(Object.keys(container)).toEqual(['presetVersion', 'type', 'preset'])
        expect(container.presetVersion).toBe(2)
        expect(container.type).toBe('preset')
        const inner = decodeMsgpack(nodeDecrypt(container.preset, 'risupreset'))
        expect(inner).toEqual(JSON.parse(JSON.stringify(r.data)))
        expect(inner.openAIKey).toBe('')
        expect(inner.name).toBe('내 프리셋 😀')
    })

    it('risup: 같은 입력이면 같은 바이트이고, 암호화 층을 직접 손으로 다시 쌓은 바이트와 일치한다', async () => {
        const p = secretPreset()
        const a = await exportPresetRisup(p, NOW)
        const b = await exportPresetRisup(p, NOW)
        expect(a.buf).toEqual(b.buf)
        const sanitized = sanitizePresetForExport(p)
        const enc = await encryptBuffer(encodeMsgpack(sanitized), 'risupreset')
        const expected = await encodeRPack(fflate.compressSync(encodeMsgpack({ presetVersion: 2, type: 'preset', preset: enc }), { mtime: NOW }))
        expect(a.buf).toEqual(expected)
    })

    it('risup: gzip 머리 4~7바이트에 now 의 초가 리틀엔디언으로 들어간다. now 가 0 이면 0, 1초 다르면 바이트가 다르다', async () => {
        const p = secretPreset()
        // 손으로 구한 값: 1772600767 = 0x69A7BDBF -> BF BD A7 69
        const raw = await decodeRPack((await exportPresetRisup(p, NOW)).buf)
        expect(Array.from(raw.subarray(4, 8))).toEqual([0xBF, 0xBD, 0xA7, 0x69])
        const zero = await decodeRPack((await exportPresetRisup(p, 0)).buf)
        expect(Array.from(zero.subarray(4, 8))).toEqual([0, 0, 0, 0])
        const a = await exportPresetRisup(p, NOW)
        const b = await exportPresetRisup(p, NOW + 1000)
        expect(Array.from(b.buf)).not.toEqual(Array.from(a.buf))
    })
})

describe('긴 문자열(기본 프리셋 전체)', () => {
    it('기본 프리셋 틀(createPresetTemplate 결과) 전체를 .risup 으로 내보냈다 읽으면 같은 값', async () => {
        const template = createPresetTemplate()
        const r = await exportPresetRisup({ ...template, name: 'full' }, NOW)
        const got = await importPresetFile({ name: 'a.risup', data: r.buf }, template)
        expect(got).toEqual({ ...template, ...JSON.parse(JSON.stringify(r.data)) })
        expect(got.mainPrompt).toBe(template.mainPrompt)
        expect(got.ooba.formating.header).toBe(template.ooba.formating.header)
        // 가져오기는 틀 값과 합치므로, 내보낸 바이트를 직접 풀어 긴 문자열이 파일에 그대로 들어 있는지 본다.
        const raw = fflate.decompressSync(await decodeRPack(r.buf))
        const container = decodeMsgpack(raw)
        const inner = decodeMsgpack(nodeDecrypt(container.preset, 'risupreset'))
        expect(inner).toEqual(JSON.parse(JSON.stringify(r.data)))
        expect(inner.mainPrompt).toBe(template.mainPrompt)
        expect(inner.jailbreak).toBe(template.jailbreak)
        expect(inner.ooba.formating.header).toBe(template.ooba.formating.header)
        expect(inner.name).toBe('full')
    })

})

describe('가져오기: 파일 읽기', () => {
    it('risup 으로 내보낸 것을 다시 읽으면 {...틀, ...프리셋} 이다', async () => {
        const template = createPresetTemplate()
        const p = secretPreset()
        const r = await exportPresetRisup(p, NOW)
        const got = await importPresetFile({ name: 'a.risup', data: r.buf }, template)
        expect(got).toEqual({ ...template, ...JSON.parse(JSON.stringify(r.data)) })
        expect(got.name).toBe('내 프리셋 😀')
        expect(got.openAIKey).toBe('')
    })

    it('.risupreset 은 rpack 을 풀지 않고 deflate 부터 읽는다. presetVersion 0 과 pres 필드도 받는다', async () => {
        const template = createPresetTemplate()
        const inner = { name: 'old', temperature: 7 }
        const enc = await encryptBuffer(encodeMsgpack(inner), 'risupreset')
        const file = fflate.compressSync(encodeMsgpack({ presetVersion: 0, type: 'preset', pres: enc }))
        const got = await importPresetFile({ name: 'x.risupreset', data: file }, template)
        expect(got.name).toBe('old')
        expect(got.temperature).toBe(7)
        expect(got.maxContext).toBe(4000)
        // preset 과 pres 가 둘 다 있으면 preset 을 쓴다
        const enc2 = await encryptBuffer(encodeMsgpack({ name: 'new' }), 'risupreset')
        const file2 = fflate.compressSync(encodeMsgpack({ presetVersion: 2, type: 'preset', preset: enc2, pres: enc }))
        expect((await importPresetFile({ name: 'x.risupreset', data: file2 }, template)).name).toBe('new')
    })

    it('깨진 UTF-8 JSON 은 npm buffer 규칙대로 U+FFFD 두 개가 된다 (원본 database.svelte.ts:2408)', async () => {
        const data = Uint8Array.from([...bytes('{"name":"P'), 0xe3, 0x81, ...bytes('Q"}')])
        const r = await parsePresetFile({ name: 'in.json', data }, createPresetTemplate())
        expect(r.name).toBe('P\uFFFD\uFFFDQ')
    })

    it('presetVersion 이 0, 2 가 아니거나 type 이 preset 이 아니면 읽은 값이 없어 TypeError', async () => {
        const template = createPresetTemplate()
        const enc = await encryptBuffer(encodeMsgpack({ name: 'n' }), 'risupreset')
        for (const c of [
            { presetVersion: 1, type: 'preset', preset: enc },
            { presetVersion: 2, type: 'other', preset: enc },
        ]) {
            const data = await encodeRPack(fflate.compressSync(encodeMsgpack(c)))
            expect(await parsePresetFile({ name: 'a.risup', data }, template)).toBeUndefined()
            await expect(importPresetFile({ name: 'a.risup', data }, template)).rejects.toThrow(TypeError)
        }
    })

    it('틀린 키로 암호화된 risup 은 복호화 오류로 던진다', async () => {
        const enc = await encryptBuffer(encodeMsgpack({ name: 'n' }), 'wrong')
        const data = await encodeRPack(fflate.compressSync(encodeMsgpack({ presetVersion: 2, type: 'preset', preset: enc })))
        await expect(importPresetFile({ name: 'a.risup', data }, createPresetTemplate())).rejects.toThrow()
    })

    it('짧은 파일·빈 파일·rpack 없이 받은 .risup 은 던진다', async () => {
        const template = createPresetTemplate()
        await expect(importPresetFile({ name: 'a.risup', data: new Uint8Array(0) }, template)).rejects.toThrow()
        await expect(importPresetFile({ name: 'a.risup', data: new Uint8Array([1, 2, 3]) }, template)).rejects.toThrow()
        await expect(importPresetFile({ name: 'a.risupreset', data: new Uint8Array(0) }, template)).rejects.toThrow()
        // rpack 으로 싼 파일을 .risupreset 로 읽으면(rpack 을 안 풀므로) 깨진다
        const r = await exportPresetRisup(shortTemplate(), NOW)
        await expect(importPresetFile({ name: 'a.risupreset', data: r.buf }, template)).rejects.toThrow()
    })

    it('JSON 이 깨졌거나 빈 파일이면 SyntaxError', async () => {
        const template = createPresetTemplate()
        await expect(importPresetFile({ name: 'a.json', data: bytes('{x') }, template)).rejects.toThrow(SyntaxError)
        await expect(importPresetFile({ name: 'a.json', data: new Uint8Array(0) }, template)).rejects.toThrow(SyntaxError)
    })

    it('확장자가 .risup/.risupreset 이 아니면 JSON 으로 읽는다(대소문자 구분)', async () => {
        const template = createPresetTemplate()
        const got = await importPresetFile(jsonFile('a.RISUP', { name: 'j' }), template)
        expect(got.name).toBe('j')
        const got2 = await importPresetFile(jsonFile('a.preset', { name: 'k' }), template)
        expect(got2.name).toBe('k')
    })
})

describe('가져오기: 프리셋 틀 합치기와 공유 관계', () => {
    it('얕은 펼침이라 JSON 에 없는 중첩 필드는 틀의 같은 객체를 가리키고, 있는 필드는 JSON 값이다', async () => {
        const template = createPresetTemplate()
        const got = await importPresetFile(jsonFile('a.json', { name: 'x', temperature: 5, ooba: { top_k: 1 } }), template)
        expect(got.name).toBe('x')
        expect(got.temperature).toBe(5)
        expect(got.ooba).toEqual({ top_k: 1 })
        expect(got.ooba).not.toBe(template.ooba)
        expect(got.ainconfig).toBe(template.ainconfig)
        expect(got.bias).toBe(template.bias)
        expect(got.formatingOrder).toBe(template.formatingOrder)
        expect(got.reverseProxyOobaArgs).toBe(template.reverseProxyOobaArgs)
        // 틀 자체는 바뀌지 않는다
        expect(template.name).toBe('New Preset')
        expect(template.temperature).toBe(80)
    })

    it('이름이 없으면 틀의 이름(New Preset)이 들어와 있어 Imported 가 되지 않는다. 이름이 null 이면 Imported', async () => {
        const template = createPresetTemplate()
        expect((await importPresetFile(jsonFile('a.json', {}), template)).name).toBe('New Preset')
        expect((await importPresetFile(jsonFile('a.json', { name: null }), template)).name).toBe('Imported')
        const noName = { ...template }
        delete noName.name
        expect((await importPresetFile(jsonFile('a.json', {}), noName)).name).toBe('Imported')
    })

    it('promptTemplate 이 있으면 복제해서 역할을 바로잡고, 배열이 아니면 null 이 된다', async () => {
        const template = createPresetTemplate()
        const src = [{ type: 'plain', text: 't', role: 'assistant', type2: 'normal' }, { type: 'cache', role: 'bot', depth: 1 }, { type: 'persona', role2: 'char' }, 'x']
        const file = jsonFile('a.json', { promptTemplate: src })
        const got = await importPresetFile(file, template)
        expect(got.promptTemplate).toEqual([
            { type: 'plain', text: 't', role: 'bot', type2: 'normal' },
            { type: 'cache', role: 'assistant', depth: 1 },
            { type: 'persona', role2: 'bot' },
            'x',
        ])
        expect((await importPresetFile(jsonFile('a.json', { promptTemplate: 'zz' }), template)).promptTemplate).toBeNull()
        // 정의되지 않은 경우(틀에도 없음)는 건드리지 않는다
        expect('promptTemplate' in (await importPresetFile(jsonFile('a.json', {}), template))).toBe(false)
    })
})

describe('가져오기: NovelAI 프리셋(presetVersion 3 이상)', () => {
    const nai = (extra: any = {}) => ({
        presetVersion: 3,
        name: 'NAI 프리셋',
        parameters: {
            temperature: 0.5, max_length: 40, top_k: 3, top_p: 0.25, top_a: 0.125, typical_p: 0.75,
            tail_free_sampling: 0.5, repetition_penalty: 1.5, repetition_penalty_range: 100, repetition_penalty_slope: 0.5,
            repetition_penalty_frequency: 0.25, repetition_penalty_presence: 0.5, cfg_scale: 2, mirostat_lr: 0.5, mirostat_tau: 4,
        },
        ...extra,
    })

    it('매개변수를 NAI 기본 프리셋 위에 옮긴다', async () => {
        const template = createPresetTemplate()
        const got: any = await importPresetFile(jsonFile('a.json', nai()), template)
        expect(got.name).toBe('NAI 프리셋')
        expect(got.temperature).toBe(50)
        expect(got.maxResponse).toBe(40)
        expect(got.PresensePenalty).toBe(50)
        expect(got.NAISettings).toEqual({
            topK: 3, topP: 0.25, topA: 0.125, tailFreeSampling: 0.5, repetitionPenalty: 1.5, repetitionPenaltyRange: 100,
            repetitionPenaltySlope: 0.5, repostitionPenaltyPresence: 0.5, seperator: '', frequencyPenalty: 0.25,
            presencePenalty: 0, typicalp: 0.75, starter: '', cfg_scale: 2, mirostat_tau: 4, mirostat_lr: 0.5,
        })
        // 나머지는 NAI 기본 프리셋 그대로(틀이 아니다)
        expect(got.aiModel).toBe('novelai_kayra')
        expect(got.mainPrompt).toBe('')
        expect(got.maxContext).toBe(4000)
        expect(got.promptTemplate).toEqual(prebuiltPresets.NAI.promptTemplate)
        // 복제이므로 기본 프리셋 상수는 바뀌지 않는다
        expect(prebuiltPresets.NAI.NAISettings.topK).toBe(15)
        expect(got.ooba).not.toBe(prebuiltPresets.NAI.ooba)
    })

    it('이름이 없으면 Imported. presetVersion 이 3 미만이면 NAI 가 아니다', async () => {
        const template = createPresetTemplate()
        const noName = nai(); delete (noName as any).name
        // 틀의 이름(New Preset)이 먼저 들어와 있어 ?? 는 쓰이지 않는다
        expect((await importPresetFile(jsonFile('a.json', noName), template) as any).name).toBe('New Preset')
        const t2 = { ...template }; delete t2.name
        expect((await importPresetFile(jsonFile('a.json', noName), t2)).name).toBe('Imported')
        const v2 = await importPresetFile(jsonFile('a.json', nai({ presetVersion: 2 })), template)
        expect(v2.aiModel).toBe(template.aiModel)
    })

    it('parameters 가 없으면 TypeError', async () => {
        await expect(importPresetFile(jsonFile('a.json', { presetVersion: 3 }), createPresetTemplate())).rejects.toThrow(TypeError)
    })
})

describe('가져오기: SillyTavern 프리셋', () => {
    const st = (over: any = {}) => ({
        temperature: 0.5,
        frequency_penalty: 0.5,
        presence_penalty: 1,
        top_p: 0.9,
        prompts: [
            { identifier: 'main', content: 'M', role: 'assistant' },
            { identifier: 'nsfw', content: 'N' },
            { identifier: 'jailbreak', content: 'J', role: 'user' },
            { identifier: 'dialogueExamples', content: 'x' },
            { identifier: 'charPersonality', content: 'x' },
            { identifier: 'scenario', content: 'x' },
            { identifier: 'chatHistory' },
            { identifier: 'worldInfoBefore' },
            { identifier: 'worldInfoAfter' },
            { identifier: 'charDescription' },
            { identifier: 'personaDescription' },
            { identifier: 'custom1', content: 'C', role: 'user' },
            { identifier: 'custom2' },
            { identifier: 'off', content: 'no' },
        ],
        prompt_order: [{
            order: [
                { identifier: 'main', enabled: true },
                { identifier: 'nsfw', enabled: true },
                { identifier: 'jailbreak', enabled: true },
                { identifier: 'dialogueExamples', enabled: true },
                { identifier: 'charPersonality', enabled: true },
                { identifier: 'scenario', enabled: true },
                { identifier: 'chatHistory', enabled: true },
                { identifier: 'worldInfoBefore', enabled: true },
                { identifier: 'worldInfoAfter', enabled: true },
                { identifier: 'charDescription', enabled: true },
                { identifier: 'personaDescription', enabled: true },
                { identifier: 'custom1', enabled: true },
                { identifier: 'custom2', enabled: true },
                { identifier: 'off', enabled: false },
                { identifier: 'ghost', enabled: true },
                null,
                { enabled: true },
            ],
        }],
        ...over,
    })

    it('프롬프트 순서를 프리셋 틀 복제 위에 promptTemplate 로 바꾼다', async () => {
        const template = createPresetTemplate()
        const got: any = await importPresetFile(jsonFile('a.json', st()), template)
        expect(got.name).toBe('Imported ST Preset')
        expect(got.temperature).toBe(50)
        expect(got.frequencyPenalty).toBe(50)
        expect(got.PresensePenalty).toBe(70)
        expect(got.top_p).toBe(0.9)
        expect(got.promptTemplate).toEqual([
            { type: 'plain', type2: 'main', text: 'M', role: 'bot' },
            { type: 'jailbreak', type2: 'normal', text: 'N', role: 'system' },
            { type: 'jailbreak', type2: 'normal', text: 'J', role: 'user' },
            { type: 'chat', rangeEnd: 'end', rangeStart: 0 },
            { type: 'lorebook' },
            { type: 'description' },
            { type: 'persona' },
            { type: 'plain', type2: 'normal', text: 'C', role: 'user' },
            { type: 'plain', type2: 'normal', text: '', role: 'system' },
        ])
        // 틀의 복제이므로 중첩 객체를 공유하지 않는다
        expect(got.ooba).toEqual(template.ooba)
        expect(got.ooba).not.toBe(template.ooba)
        expect(got.bias).not.toBe(template.bias)
        expect(got.maxContext).toBe(4000)
    })

    it('JSON 에 없는 값은 틀의 값이 먼저 들어와 있다: temperature 는 틀의 80 이라 8000, frequency_penalty 는 틀에 없는 이름이라 기본 0.7 → 70, top_p 는 틀의 1, presence_penalty 가 없으면 NaN', async () => {
        const got: any = await importPresetFile(jsonFile('a.json', st({ temperature: undefined, frequency_penalty: undefined, presence_penalty: undefined, top_p: undefined })), createPresetTemplate())
        expect(got.temperature).toBe(8000)
        expect(got.frequencyPenalty).toBe(70)
        expect(Number.isNaN(got.PresensePenalty)).toBe(true)
        expect(got.top_p).toBe(1)
    })

    it('assistant_prefill 이 있으면 끝에 postEverything 과 prefill 안내가 붙는다', async () => {
        const got: any = await importPresetFile(jsonFile('a.json', st({ assistant_prefill: 'PF', prompt_order: [{ order: [] }] })), createPresetTemplate())
        expect(got.promptTemplate).toEqual([
            { type: 'postEverything' },
            { type: 'plain', type2: 'main', text: '{{#if {{prefill_supported}}}}PF{{/if}}', role: 'bot' },
        ])
        const got2: any = await importPresetFile(jsonFile('a.json', st({ assistant_prefill: '', prompt_order: [{ order: [] }] })), createPresetTemplate())
        expect(got2.promptTemplate).toEqual([])
    })

    it('prompt_order[0].order 나 prompts 가 배열이 아니면 ST 프리셋이 아니라 그대로 가져온다', async () => {
        const template = createPresetTemplate()
        const a: any = await importPresetFile(jsonFile('a.json', { name: 'q', prompts: [], prompt_order: [{ order: 'x' }] }), template)
        expect(a.name).toBe('q')
        expect(a.prompt_order).toEqual([{ order: 'x' }])
        const b: any = await importPresetFile(jsonFile('a.json', { name: 'q', prompt_order: [{ order: [] }] }), template)
        expect(b.name).toBe('q')
        const c: any = await importPresetFile(jsonFile('a.json', { name: 'q', prompts: [], prompt_order: [] }), template)
        expect(c.prompt_order).toEqual([])
    })

    it('convertImportedPreset 는 pre 가 undefined 이면 TypeError', () => {
        expect(() => convertImportedPreset(undefined, createPresetTemplate())).toThrow(TypeError)
    })
})
