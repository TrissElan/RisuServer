import { describe, expect, it } from 'vitest'
import crc32 from 'crc/crc32'
import * as fflate from 'fflate'
import type { character } from '../../../domain/character'
import { AppendableBuffer } from '../../../shared/png/appendableBuffer'
import { PngChunk } from '../../../shared/png/chunk'
import { parseRisum } from '../../module/moduleFile'
import type { CardProgressData } from '../common/interfaces'
import {
    exportCharacterCard,
    exportCharacterCardToBuffer,
    getCardExportFileName,
    getCardJsonExportFileName,
    readCardExportImage,
} from './exportCharacterCard'
import type { CardExportDeps } from './exportCharacterCard'
import { MemoryByteWriter } from './memoryWriter'

const NOW = 1234567890123

function u32(n: number): number[] {
    return [(n / 0x1000000) % 0x100, (n / 0x10000) % 0x100, (n / 0x100) % 0x100, n % 0x100]
}

function chunk(type: string, data: Uint8Array): Uint8Array {
    const t = new TextEncoder().encode(type)
    const body = Buffer.concat([t, data])
    return Buffer.concat([Buffer.from(u32(data.length)), body, Buffer.from(u32(crc32(body)))])
}

function textChunk(key: string, value: string): Uint8Array {
    return chunk('tEXt', Buffer.concat([Buffer.from(key), Buffer.from([0]), Buffer.from(value)]))
}

// IHDR, (tEXt...), IDAT, IEND 로 된 아주 작은 PNG
function makePng(texts: Array<[string, string]> = []): Uint8Array {
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])),
        ...texts.map(([k, v]) => textChunk(k, v)),
        chunk('IDAT', Buffer.from([1, 2, 3, 4])),
        chunk('IEND', new Uint8Array(0)),
    ])
}

async function readTexts(data: Uint8Array): Promise<Array<{ key: string, value: string }>> {
    const out: Array<{ key: string, value: string }> = []
    for await (const c of PngChunk.readGenerator(data)) {
        if (!c || c instanceof AppendableBuffer) continue
        out.push(c)
    }
    return out
}

function decodeB64Json(value: string): any {
    return JSON.parse(Buffer.from(value, 'base64').toString('utf-8'))
}

function makeChar(over: Partial<character> = {}): character {
    return {
        name: 'Alice', image: 'img/main.png', firstMessage: 'hi', desc: 'D', notes: '',
        chats: [], chatFolders: [], chatPage: 0, viewScreen: 'none', bias: [], emotionImages: [],
        globalLore: [], chaId: 'c1', sdData: [], customscript: [], triggerscript: [], utilityBot: false,
        exampleMessage: '', creatorNotes: '', systemPrompt: '', postHistoryInstructions: '',
        alternateGreetings: [], tags: [], creator: '', characterVersion: '', personality: '', scenario: '',
        firstMsgIndex: -1, replaceGlobalNote: '', additionalText: '',
        ...over,
    } as character
}

function makeDeps(files: Record<string, Uint8Array> = {}, opts: { none?: Uint8Array, jpeg?: Uint8Array | null } = {}) {
    const progress: CardProgressData[] = []
    const sleeps: number[] = []
    const reencoded: Uint8Array[] = []
    const deps: CardExportDeps = {
        readImage: async (p) => files[p],
        loadAsset: async (p) => files[p],
        reencodeImage: async (img) => { reencoded.push(img); return img },
        compressImage: async (d) => d,
        reencodeJpeg: async (img) => opts.jpeg === undefined ? img : opts.jpeg,
        getNoneImage: async () => opts.none ?? makePng([['Comment', 'none']]),
        set: (d) => { progress.push(d) },
        newId: () => 'fixed-id',
        sleep: async (ms) => { sleeps.push(ms) },
        now: () => NOW,
        timeZone: () => 'UTC',
    }
    return { deps, progress, sleeps, reencoded }
}

async function exportPng(char: character, spec: 'v2' | 'v3', deps: CardExportDeps) {
    const writer = new MemoryByteWriter()
    await exportCharacterCard(char, 'png', { writer, spec }, deps)
    return writer.bytes
}

describe('PNG 내보내기 v3', () => {
    it('청크 이름, 순서, 에셋 번호와 본문의 __asset:N 이 원본과 같다', async () => {
        const main = makePng([['Comment', 'keep me'], ['chara', 'stale'], ['ccv3', 'stale']])
        const files = {
            'img/main.png': main,
            'a/bg.mp3': Uint8Array.of(7, 7),
            'a/e1.png': Uint8Array.of(8, 8, 8),
        }
        const { deps, sleeps, progress } = makeDeps(files)
        const char = makeChar({
            additionalAssets: [['bg', 'a/bg.mp3', 'mp3']],
            emotionImages: [['happy', 'a/e1.png']],
            ccAssets: [{ type: 'icon', uri: 'https://x/y.png', name: 'web', ext: 'png' }],
        })
        const out = await exportPng(char, 'v3', deps)

        // 순서: 기존 tEXt(Comment) -> 에셋 1 -> 에셋 2 -> ccv3. 기존 chara, ccv3 는 빠진다.
        const texts = await readTexts(out)
        expect(texts.map(t => t.key)).toEqual(['Comment', 'chara-ext-asset_:1', 'chara-ext-asset_:2', 'ccv3'])
        expect(texts[0].value).toBe('keep me')
        expect(Buffer.from(texts[1].value, 'base64')).toEqual(Buffer.from([7, 7]))
        expect(Buffer.from(texts[2].value, 'base64')).toEqual(Buffer.from([8, 8, 8]))

        const card = decodeB64Json(texts[3].value)
        // 에셋 순서: ccAssets, additionalAssets, emotionImages, icon main
        expect(card.data.assets).toEqual([
            { type: 'icon', uri: 'https://x/y.png', name: 'web', ext: 'png' },
            { type: 'x-risu-asset', uri: '__asset:1', name: 'bg', ext: 'mp3' },
            { type: 'emotion', uri: '__asset:2', name: 'happy', ext: 'png' },
            { type: 'icon', uri: 'ccdefault:', name: 'main', ext: 'png' },
        ])
        expect(sleeps).toEqual([10, 10])
        expect(progress.map(p => [p.type, p.msg, p.submsg])).toEqual([
            ['progress', 'Loading... (Adding Assets)', '0.00'],
            ['progress', 'Loading... (Adding Assets)', '25.00'],
            ['progress', 'Loading... (Adding Assets)', '50.00'],
            ['progress', 'Loading... (Adding Assets)', '75.00'],
            ['wait', 'Loading... (Writing)', undefined],
        ])
    })

    it('기존 PNG 의 tEXt 청크가 바이트 그대로 보존된다', async () => {
        const main = makePng([['Comment', 'keep me'], ['Software', 'abc']])
        const { deps } = makeDeps({ 'img/main.png': main })
        const out = await exportPng(makeChar(), 'v3', deps)
        const keepComment = textChunk('Comment', 'keep me')
        const keepSoftware = textChunk('Software', 'abc')
        const hex = Buffer.from(out).toString('hex')
        expect(hex).toContain(Buffer.from(keepComment).toString('hex'))
        expect(hex).toContain(Buffer.from(keepSoftware).toString('hex'))
        // 끝은 IEND
        expect(Buffer.from(out.slice(-12)).toString('hex')).toBe(Buffer.from(chunk('IEND', new Uint8Array(0))).toString('hex'))
    })

    it('필드와 순서, 값이 없을 때 들어가는 값이 원본과 같다', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() })
        const char = makeChar({ name: 'Alice', desc: 'D', creation_date: undefined })
        const out = await exportPng(char, 'v3', deps)
        const texts = await readTexts(out)
        expect(texts.map(t => t.key)).toEqual(['ccv3'])
        const card = decodeB64Json(texts[0].value)
        expect(Object.keys(card)).toEqual(['spec', 'spec_version', 'data'])
        expect(card.spec).toBe('chara_card_v3')
        expect(card.spec_version).toBe('3.0')
        expect(Object.keys(card.data)).toEqual([
            'name', 'description', 'personality', 'scenario', 'first_mes', 'mes_example', 'creator_notes',
            'system_prompt', 'post_history_instructions', 'alternate_greetings', 'character_book', 'tags',
            'creator', 'character_version', 'extensions', 'group_only_greetings', 'nickname', 'source',
            'creation_date', 'modification_date', 'assets',
        ])
        expect(card.data.description).toBe('D')
        // additionalData 가 없으면 문자열 "undefined" 가 된다
        expect(card.data.character_version).toBe('undefined')
        expect(card.data.creator).toBe('')
        expect(card.data.creation_date).toBe(0)
        expect(card.data.modification_date).toBe(1234567890)
        expect(card.data.nickname).toBe('')
        expect(card.data.source).toEqual([])
        expect(card.data.group_only_greetings).toEqual([])
        // emotionImages 가 배열이면(빈 배열도) 기본 아이콘 항목이 붙는다
        expect(card.data.assets).toEqual([{ type: 'icon', uri: 'ccdefault:', name: 'main', ext: 'png' }])
        expect(card.data.character_book).toEqual({ extensions: { risu_fullWordMatching: false }, entries: [] })
        expect(Object.keys(card.data.extensions.risuai)).toEqual([
            'bias', 'viewScreen', 'customScripts', 'utilityBot', 'sdData', 'triggerscript', 'additionalText',
            'virtualscript', 'vits', 'lowLevelAccess', 'defaultVariables', 'prebuiltAssetCommand',
            'prebuiltAssetExclude', 'prebuiltAssetStyle', 'toggles', 'hideChatIcon',
        ])
        expect(card.data.extensions.risuai.prebuiltAssetCommand).toBe('')
        expect(card.data.extensions.risuai.toggles).toBe('')
        expect(card.data.extensions.risuai.virtualscript).toBe('')
    })

    it('로어북 항목 변환과 extentions 합치기', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() })
        const char = makeChar({
            additionalData: { creator: 'me', character_version: '1.5' },
            loreSettings: { tokenBudget: 100, scanDepth: 3, recursiveScanning: true, fullWordMatching: true },
            extentions: { foo: 1, risuai: { x: 1 }, depth_prompt: { x: 1 }, bar: 'b' },
            depth_prompt: { depth: 4, prompt: 'p' },
            globalLore: [
                {
                    key: ' a , b ', secondkey: 'c, d', insertorder: 5, comment: 'cm', content: 'ct', mode: 'folder',
                    alwaysActive: true, selective: true, extentions: { risu_case_sensitive: true },
                    activationPercent: 50, useRegex: true, folder: 'f1',
                },
                {
                    key: 'k', secondkey: 'zz', insertorder: 1, comment: 'c2', content: 'x', mode: undefined as any,
                    alwaysActive: false, selective: false,
                },
            ],
        })
        const out = await exportPng(char, 'v3', deps)
        const card = decodeB64Json((await readTexts(out)).find(t => t.key === 'ccv3')!.value)
        expect(card.data.creator).toBe('me')
        expect(card.data.character_version).toBe('1.5')
        expect(card.data.character_book.scan_depth).toBe(3)
        expect(card.data.character_book.token_budget).toBe(100)
        expect(card.data.character_book.recursive_scanning).toBe(true)
        expect(card.data.character_book.extensions).toEqual({ risu_fullWordMatching: true })
        const [e1, e2] = card.data.character_book.entries
        expect(Object.keys(e1)).toEqual([
            'keys', 'secondary_keys', 'content', 'extensions', 'enabled', 'insertion_order', 'constant',
            'selective', 'name', 'comment', 'case_sensitive', 'use_regex', 'mode', 'folder',
        ])
        expect(e1.keys).toEqual(['a', 'b'])
        expect(e1.secondary_keys).toEqual(['c', 'd'])
        expect(e1.extensions).toEqual({ risu_case_sensitive: true, risu_activationPercent: 50 })
        expect(e1.use_regex).toBe(true)
        expect(e1.mode).toBe('folder')
        expect(e1.folder).toBe('f1')
        expect(e1.case_sensitive).toBe(true)
        // 두 번째: selective 가 거짓이면 secondary_keys 가 없다. mode 기본값 normal. use_regex 기본값 false.
        expect('secondary_keys' in e2).toBe(false)
        expect(e2.mode).toBe('normal')
        expect(e2.use_regex).toBe(false)
        expect(e2.case_sensitive).toBe(false)
        expect(e2.extensions).toEqual({})
        // extentions: risuai, depth_prompt 는 건너뛰고 나머지만 들어간다
        expect(card.data.extensions.foo).toBe(1)
        expect(card.data.extensions.bar).toBe('b')
        expect(card.data.extensions.risuai.x).toBeUndefined()
        expect(card.data.extensions.depth_prompt).toEqual({ depth: 4, prompt: 'p' })
    })

    it('없는 에셋은 오류가 된다', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() })
        const char = makeChar({ additionalAssets: [['bg', 'missing', 'png']] })
        await expect(exportPng(char, 'v3', deps)).rejects.toThrow('Asset not found: missing')
    })

    it('writer 가 없으면 json 이 아닌 형식은 오류', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() })
        await expect(exportCharacterCard(makeChar(), 'png', { spec: 'v3' }, deps)).rejects.toThrow('writer is required')
    })

    it('대표 이미지는 png 일 때만 reencodeImage 를 거치고, 호출 뒤 char.image 가 비워진다', async () => {
        const { deps, reencoded } = makeDeps({ 'img/main.png': makePng() })
        const char = makeChar()
        await exportPng(char, 'v3', deps)
        expect(reencoded.length).toBe(1)
        expect(char.image).toBe('')
    })
})

describe('PNG 내보내기 v2', () => {
    it('chara 청크 하나에 v2 카드가 들어가고 에셋 청크는 없다', async () => {
        const { deps, sleeps, progress } = makeDeps({ 'img/main.png': makePng() })
        const char = makeChar({
            emotionImages: [['happy', 'a/e1.png']],
            additionalAssets: [['bg', 'a/bg.png', 'png']],
            additionalData: { creator: 'me' },
            globalLore: [{
                key: 'a', secondkey: 'b', insertorder: 2, comment: 'c', content: 'x', mode: 'normal',
                alwaysActive: false, selective: true,
            }],
            extentions: { foo: 1, risuai: 2 },
        })
        const out = await exportPng(char, 'v2', deps)
        const texts = await readTexts(out)
        expect(texts.map(t => t.key)).toEqual(['chara'])
        const card = decodeB64Json(texts[0].value)
        expect(Object.keys(card)).toEqual(['spec', 'spec_version', 'data'])
        expect(card.spec).toBe('chara_card_v2')
        expect(card.spec_version).toBe('2.0')
        expect(Object.keys(card.data)).toEqual([
            'name', 'description', 'personality', 'scenario', 'first_mes', 'mes_example', 'creator_notes',
            'system_prompt', 'post_history_instructions', 'alternate_greetings', 'character_book', 'tags',
            'creator', 'character_version', 'extensions',
        ])
        expect(card.data.character_version).toBe('undefined')
        expect(card.data.creator).toBe('me')
        // v2 의 risuai 에는 v3 전용 필드와 에셋 목록이 없다
        expect(Object.keys(card.data.extensions.risuai)).toEqual([
            'bias', 'viewScreen', 'customScripts', 'utilityBot', 'sdData', 'triggerscript', 'additionalText',
            'virtualscript', 'vits',
        ])
        expect(card.data.extensions.foo).toBe(1)
        expect(card.data.extensions.risuai.vits).toEqual({})
        const e = card.data.character_book.entries[0]
        expect(Object.keys(e)).toEqual([
            'keys', 'secondary_keys', 'content', 'extensions', 'enabled', 'insertion_order', 'constant',
            'selective', 'name', 'comment', 'case_sensitive', 'mode',
        ])
        expect(e.secondary_keys).toEqual(['b'])
        expect(sleeps).toEqual([10, 10])
        expect(progress.map(p => p.type)).toEqual(['wait'])
    })

    it('spec 을 주지 않으면 v2', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() })
        const writer = new MemoryByteWriter()
        await exportCharacterCard(makeChar(), 'png', { writer }, deps)
        expect((await readTexts(writer.bytes)).map(t => t.key)).toEqual(['chara'])
    })

    it('vits 파일은 chara-ext-asset 청크로 들어가고 vits 항목에 __asset:N 이 적힌다', async () => {
        const { deps, progress } = makeDeps({ 'img/main.png': makePng(), 'v/1': Uint8Array.of(5), 'v/2': Uint8Array.of(6, 6) })
        const char = makeChar({ vits: { id: 'x', files: { m1: 'v/1', m2: 'v/2' } }, ttsMode: 'vits' })
        const out = await exportPng(char, 'v2', deps)
        const texts = await readTexts(out)
        expect(texts.map(t => t.key)).toEqual(['chara-ext-asset_:1', 'chara-ext-asset_:2', 'chara'])
        expect(Buffer.from(texts[1].value, 'base64')).toEqual(Buffer.from([6, 6]))
        expect(decodeB64Json(texts[2].value).data.extensions.risuai.vits).toEqual({ m1: '__asset:1', m2: '__asset:2' })
        expect(progress[0]).toEqual({ type: 'progress', msg: 'Loading... (Adding VITS)', submsg: '0.00' })
        expect(progress[1].submsg).toBe('50.00')
    })

    it('ttsMode 가 vits 가 아니면 vits 파일을 넣지 않는다', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() })
        const char = makeChar({ vits: { id: 'x', files: { m1: 'v/1' } }, ttsMode: 'other' })
        const out = await exportPng(char, 'v2', deps)
        expect((await readTexts(out)).map(t => t.key)).toEqual(['chara'])
    })
})

describe('JSON 내보내기', () => {
    it('v3: 들여쓰기 4칸, 에셋은 data 주소, ccdefault 는 대표 이미지', async () => {
        const main = makePng()
        const { deps, sleeps, reencoded } = makeDeps({ 'img/main.png': main, 'a/e1.png': Uint8Array.of(1, 2, 3) })
        const char = makeChar({ name: 'A.l,i:ce', emotionImages: [['happy', 'a/e1.png']] })
        const res = await exportCharacterCard(char, 'json', { spec: 'v3' }, deps)
        expect(res!.fileName).toBe('Alice_export.json')
        const text = Buffer.from(res!.data).toString('utf-8')
        expect(text.startsWith('{\n    "spec": "chara_card_v3",\n    "spec_version": "3.0",\n    "data": {\n        "name": "A.l,i:ce",')).toBe(true)
        const card = JSON.parse(text)
        expect(card.data.assets).toEqual([
            { type: 'emotion', uri: 'data:application/octet-stream;base64,' + Buffer.from([1, 2, 3]).toString('base64'), name: 'happy', ext: 'png' },
            { type: 'icon', uri: 'data:application/octet-stream;base64,' + Buffer.from(main).toString('base64'), name: 'main', ext: 'png' },
        ])
        // json 은 reencodeImage 를 거치지 않고 대기도 하지 않는다
        expect(reencoded.length).toBe(0)
        expect(sleeps).toEqual([])
        expect(text).toBe(JSON.stringify(card, null, 4))
    })

    it('v2: 들여쓰기 4칸이고, 에셋 파일은 내용에 들어가지 않는다', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() })
        const res = await exportCharacterCard(makeChar(), 'json', { spec: 'v2' }, deps)
        const text = Buffer.from(res!.data).toString('utf-8')
        expect(text.startsWith('{\n    "spec": "chara_card_v2",\n    "spec_version": "2.0",\n    "data": {\n')).toBe(true)
        expect(res!.fileName).toBe('Alice_export.json')
    })

    it('json 은 writer 없이도 내보낼 수 있다', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() })
        await expect(exportCharacterCard(makeChar(), 'json', { spec: 'v3' }, deps)).resolves.toBeDefined()
    })
})

describe('charx 내보내기', () => {
    it('압축 파일 안의 경로, 순서, x_meta, module.risum, card.json', async () => {
        const main = makePng()
        const emo = makePng([['Comment', 'hi']])
        const files = {
            'img/main.png': main,
            'a/e1.png': emo,
            'a/bg.mp3': Uint8Array.of(9, 9),
        }
        const { deps, sleeps } = makeDeps(files)
        const char = makeChar({
            emotionImages: [['happy', 'a/e1.png']],
            additionalAssets: [['bg', 'a/bg.mp3', 'mp3']],
            triggerscript: [{ comment: 't' } as any],
            customscript: [{ comment: 'c', in: 'i', out: 'o', type: 'editinput' } as any],
            globalLore: [{
                key: 'k', secondkey: '', insertorder: 1, comment: 'L', content: 'x', mode: 'normal',
                alwaysActive: false, selective: false,
            }],
        })
        const writer = new MemoryByteWriter()
        await exportCharacterCard(char, 'charx', { writer, spec: 'v3' }, deps)
        const files2 = fflate.unzipSync(writer.bytes)
        expect(Object.keys(files2)).toEqual([
            'x_meta/bg.json', 'assets/other/audio/bg.mp3',
            'x_meta/happy.json', 'assets/emotion/image/happy.png',
            'x_meta/main.json', 'assets/icon/image/main.png',
            'module.risum', 'card.json',
        ])
        const dec = (k: string) => Buffer.from(files2[k]).toString('utf-8')
        expect(dec('x_meta/bg.json')).toBe('{"type":"Unknown"}')
        // PNG 이고 tEXt 가 있으면 그 내용(들여쓰기 4칸), 없으면 type
        expect(dec('x_meta/happy.json')).toBe(JSON.stringify({ Comment: 'hi' }, null, 4))
        expect(dec('x_meta/main.json')).toBe('{"type":"PNG"}')
        expect(Array.from(files2['assets/other/audio/bg.mp3'])).toEqual([9, 9])
        expect(Buffer.from(files2['assets/emotion/image/happy.png'])).toEqual(Buffer.from(emo))
        // ccdefault: 는 charx 에서는 대표 이미지가 파일로 들어간다
        expect(Buffer.from(files2['assets/icon/image/main.png'])).toEqual(Buffer.from(main))

        const card = JSON.parse(dec('card.json'))
        expect(dec('card.json')).toBe(JSON.stringify(card, null, 4))
        expect(card.data.assets).toEqual([
            { type: 'x-risu-asset', uri: 'embeded://assets/other/audio/bg.mp3', name: 'bg', ext: 'mp3' },
            { type: 'emotion', uri: 'embeded://assets/emotion/image/happy.png', name: 'happy', ext: 'png' },
            { type: 'icon', uri: 'embeded://assets/icon/image/main.png', name: 'main', ext: 'png' },
        ])
        expect('triggerscript' in card.data.extensions.risuai).toBe(false)
        expect('customScripts' in card.data.extensions.risuai).toBe(false)
        expect(sleeps).toEqual([10, 10])

        const parsed = await parseRisum(files2['module.risum'])
        expect(parsed!.module.name).toBe('Alice Module')
        expect(parsed!.module.description).toBe('Module for Alice')
        expect(parsed!.module.id).toBe('fixed-id')
        expect(parsed!.module.trigger).toEqual([{ comment: 't' }])
        expect(parsed!.module.regex).toEqual([{ comment: 'c', in: 'i', out: 'o', type: 'editinput' }])
        expect(parsed!.module.lorebook?.length).toBe(1)
        expect(parsed!.module.lorebook?.[0].comment).toBe('L')
    })

    it('이름 100자 제한, 겹침 번호, 이름 없음, unknown 확장자, 이미 알려진 주소 건너뛰기', async () => {
        const data = Uint8Array.of(1)
        const files = { 'img/main.png': makePng(), p1: data, p2: data, p3: data, p4: data, p5: data }
        const { deps } = makeDeps(files)
        const long = 'x'.repeat(150)
        const char = makeChar({
            ccAssets: [
                { type: 'icon', uri: 'embeded://already', name: 'skip', ext: 'png' },
                { type: 'background', uri: 'p1', name: '', ext: 'png' },
                { type: 'background', uri: 'p2', name: '', ext: 'unknown' },
            ],
            additionalAssets: [
                ['dup', 'p3', 'png'],
                ['dup', 'p4', 'png'],
                [long, 'p5', 'woff2'],
            ],
        })
        const writer = new MemoryByteWriter()
        await exportCharacterCard(char, 'charx', { writer, spec: 'v3' }, deps)
        const zipFiles = fflate.unzipSync(writer.bytes)
        const names = Object.keys(zipFiles)
        // 건너뛴 항목은 번호를 쓰지 않는다: 첫 번째로 처리된 에셋이 asset_1
        expect(names).toEqual([
            'x_meta/asset_1.json', 'assets/background/image/asset_1.png',
            'x_meta/asset_2.json', 'assets/background/image/asset_2.png',
            'x_meta/dup.json', 'assets/other/image/dup.png',
            'x_meta/dup_1.json', 'assets/other/image/dup_1.png',
            'x_meta/' + 'x'.repeat(100) + '.json', 'assets/other/fonts/' + 'x'.repeat(100) + '.woff2',
            'x_meta/main.json', 'assets/icon/image/main.png',
            'module.risum', 'card.json',
        ])
        const card = JSON.parse(Buffer.from(zipFiles['card.json']).toString('utf-8'))
        expect(card.data.assets[0].uri).toBe('embeded://already')
        expect(card.data.assets[2].ext).toBe('unknown')
    })

    it('종류 폴더가 다르면 에셋 경로는 겹치지 않고, x_meta 이름만 압축 파일 쪽에서 번호가 붙는다', async () => {
        const data = Uint8Array.of(1)
        const { deps } = makeDeps({ 'img/main.png': makePng(), p1: data, p2: data })
        const char = makeChar({
            ccAssets: [
                { type: 'emotion', uri: 'p1', name: 'same', ext: 'png' },
                { type: 'background', uri: 'p2', name: 'same', ext: 'png' },
            ],
        })
        const writer = new MemoryByteWriter()
        await exportCharacterCard(char, 'charx', { writer, spec: 'v3' }, deps)
        const names = Object.keys(fflate.unzipSync(writer.bytes))
        // 경로는 겹치지 않아 uniqueName 은 그대로 same 이고, x_meta/same.json 은 압축 파일 쪽 이름 바꾸기로 same_1 이 된다
        expect(names).toEqual([
            'x_meta/same.json', 'assets/emotion/image/same.png',
            'x_meta/same_1.json', 'assets/background/image/same.png',
            'x_meta/main.json', 'assets/icon/image/main.png',
            'module.risum', 'card.json',
        ])
    })

    it('v2 + charx 조합은 항목 하나만 넣고, 확장자 없는 이름은 원본 sanitize 규칙대로 빈 이름이 된다', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() })
        const writer = new MemoryByteWriter()
        await exportCharacterCard(makeChar(), 'charx', { writer, spec: 'v2' }, deps)
        const zipFiles = fflate.unzipSync(writer.bytes)
        // 원본 CharXWriter 의 sanitize 는 '.' 이 없는 이름의 baseName 을 빈 문자열로 만든다(processzip.ts:85-89)
        expect(Object.keys(zipFiles)).toEqual([''])
        const card = decodeB64Json(Buffer.from(zipFiles['']).toString('utf-8'))
        expect(card.spec).toBe('chara_card_v2')
    })
})

describe('charxJpeg 내보내기', () => {
    it('앞부분이 JPEG 이고 뒤가 압축 파일이다', async () => {
        const jpeg = Uint8Array.of(0xff, 0xd8, 1, 2, 3, 0xff, 0xd9)
        const { deps } = makeDeps({ 'img/main.png': jpeg })
        const writer = new MemoryByteWriter()
        await exportCharacterCard(makeChar(), 'charxJpeg', { writer, spec: 'v3' }, deps)
        const out = writer.bytes
        expect(Array.from(out.slice(0, jpeg.length))).toEqual(Array.from(jpeg))
        const zipFiles = fflate.unzipSync(out.slice(jpeg.length))
        expect(Object.keys(zipFiles)).toEqual(['x_meta/main.json', 'assets/icon/image/main.png', 'module.risum', 'card.json'])
    })

    it('JPEG 재인코딩 결과가 null 이면 압축 파일만 나온다', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() }, { jpeg: null })
        const writer = new MemoryByteWriter()
        await exportCharacterCard(makeChar(), 'charxJpeg', { writer, spec: 'v3' }, deps)
        expect(writer.bytes[0]).toBe(0x50)
        expect(writer.bytes[1]).toBe(0x4b)
    })

    it('ccdefault: 에셋은 대표 이미지(JPEG)가 파일로 들어간다', async () => {
        const jpeg = Uint8Array.of(0xff, 0xd8, 1, 0xff, 0xd9)
        const { deps } = makeDeps({ 'img/main.png': jpeg })
        const writer = new MemoryByteWriter()
        await exportCharacterCard(makeChar({ emotionImages: [] }), 'charxJpeg', { writer, spec: 'v3' }, deps)
        const zipFiles = fflate.unzipSync(writer.bytes.slice(jpeg.length))
        expect(Object.keys(zipFiles)).toEqual(['x_meta/main.json', 'assets/icon/image/main.png', 'module.risum', 'card.json'])
        expect(Buffer.from(zipFiles['x_meta/main.json']).toString('utf-8')).toBe('{"type":"JPEG"}')
    })
})

describe('대표 이미지 읽기', () => {
    it('image 가 비었으면 대체 이미지를 쓴다', async () => {
        const none = makePng([['Comment', 'none']])
        const { deps } = makeDeps({}, { none })
        expect(await readCardExportImage(undefined, deps)).toBe(none)
    })

    it('읽기가 실패하거나 빈 값이면 대체 이미지를 쓴다', async () => {
        const none = Uint8Array.of(1, 2)
        const base = { getNoneImage: async () => none }
        expect(await readCardExportImage('x', { ...base, readImage: async () => { throw new Error('fail') } })).toBe(none)
        expect(await readCardExportImage('x', { ...base, readImage: async () => new Uint8Array(0) })).toBe(none)
        expect(await readCardExportImage('x', { ...base, readImage: async () => undefined })).toBe(none)
        const img = Uint8Array.of(9)
        expect(await readCardExportImage('x', { ...base, readImage: async () => img })).toBe(img)
    })

    it('대체 이미지가 비어 있으면 오류', async () => {
        await expect(readCardExportImage(undefined, {
            readImage: async () => undefined, getNoneImage: async () => new Uint8Array(0),
        })).rejects.toThrow('Failed to load fallback character image: empty response')
    })

    it('image 가 없는 캐릭터도 대체 이미지로 내보낸다', async () => {
        const { deps } = makeDeps({}, { none: makePng([['Comment', 'none']]) })
        const out = await exportPng(makeChar({ image: undefined }), 'v3', deps)
        expect((await readTexts(out)).map(t => t.key)).toEqual(['Comment', 'ccv3'])
    })
})

describe('파일 이름과 메모리 내보내기', () => {
    it('내려받을 때의 이름', () => {
        expect(getCardExportFileName('png')).toBe('Image File.png')
        expect(getCardExportFileName('json')).toBe('JSON File.json')
        expect(getCardExportFileName('charx')).toBe('CharX File.charx')
        expect(getCardExportFileName('charxJpeg')).toBe('CharX Embeded Jpeg.jpeg')
        expect(getCardJsonExportFileName('a<b>c:"d/e\\f|g?h*i.j,k l')).toBe('abcdefghijk l_export.json')
    })

    it('exportCharacterCardToBuffer 는 종류별로 이름과 바이트를 돌려준다', async () => {
        const { deps } = makeDeps({ 'img/main.png': makePng() })
        const a = await exportCharacterCardToBuffer(makeChar(), 'charx', { spec: 'v3' }, deps)
        expect(a.fileName).toBe('CharX File.charx')
        expect(Object.keys(fflate.unzipSync(a.data))).toEqual(['x_meta/main.json', 'assets/icon/image/main.png', 'module.risum', 'card.json'])
        const b = await exportCharacterCardToBuffer(makeChar({ image: 'img/main.png' }), 'json', { spec: 'v3' }, deps)
        expect(b.fileName).toBe('Alice_export.json')
    })
})
