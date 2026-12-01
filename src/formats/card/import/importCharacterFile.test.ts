import { describe, expect, it } from 'vitest'
import * as fflate from 'fflate'
import { classifyCardFileName, importCharacterFile } from './importCharacterFile'
import { CharxModuleUnreadableError } from './types'
import type { CardFileImportDeps } from './types'
import type { CardProgressData } from '../common/interfaces'
import { encryptBuffer, hasher } from '../../../shared/crypto'
import { encodeRPack } from '../../../shared/rpack'
import { encodeRisum } from '../../module/moduleFile'

const enc = (s: string) => new TextEncoder().encode(s)
const b64 = (s: string) => Buffer.from(s).toString('base64')
const text = (u: Uint8Array) => Buffer.from(u).toString()

function makeDeps(opts: { confirm?: boolean, password?: string, contentIds?: boolean } = {}) {
    const saved: Uint8Array[] = []
    const progress: CardProgressData[] = []
    const sleeps: number[] = []
    const confirms: number[] = []
    const passwordPrompts: number[] = []
    let imports = 0
    let idCount = 0
    const deps: CardFileImportDeps = {
        assets: {
            async saveAsset(data) {
                saved.push(data)
                return opts.contentIds ? `asset:${text(data)}` : `asset-${saved.length}`
            },
        },
        progress: { set: (d) => { progress.push(d) } },
        prompts: {
            async confirmLowLevelAccess() { confirms.push(1); return opts.confirm ?? true },
            async inputCardPassword() { passwordPrompts.push(1); return opts.password ?? '' },
        },
        ids: { newId: () => `id-${++idCount}-x` },
        sleeper: { async sleep(ms) { sleeps.push(ms) } },
        countImport: () => { imports++ },
    }
    return { deps, saved, progress, sleeps, confirms, passwordPrompts, imports: () => imports }
}

// PNG 바이트를 직접 만든다. 신호 8바이트 + IDAT(1,2,3) + tEXt 들 + IEND. CRC 는 읽는 쪽이 검사하지 않으므로 0 으로 둔다.
function chunkBytes(type: string, data: Uint8Array) {
    const out = new Uint8Array(12 + data.length)
    const dv = new DataView(out.buffer)
    dv.setUint32(0, data.length)
    out.set(enc(type), 4)
    out.set(data, 8)
    return out
}
function textChunk(key: string, value: string) {
    return chunkBytes('tEXt', Buffer.concat([enc(key), Uint8Array.of(0), enc(value)]))
}
const SIG = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)
const IDAT = chunkBytes('IDAT', Uint8Array.of(1, 2, 3))
const IEND = Uint8Array.of(0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130)
function makePng(texts: [string, string][]) {
    return new Uint8Array(Buffer.concat([SIG, IDAT, ...texts.map(([k, v]) => textChunk(k, v)), IEND]))
}
// 읽은 뒤 tEXt 가 빠진 그림: 신호 + IDAT + IEND
const TRIMMED = new Uint8Array(Buffer.concat([SIG, IDAT, IEND]))

function v2Json(over: Record<string, any> = {}, ext: Record<string, any> = {}) {
    return {
        spec: 'chara_card_v2', spec_version: '2.0',
        data: {
            name: 'Alice', description: 'D', personality: 'P', scenario: 'S', first_mes: 'Hi', mes_example: 'EX',
            creator_notes: 'CN', system_prompt: 'SP', post_history_instructions: 'PH',
            alternate_greetings: [], tags: [], creator: 'me', character_version: '1.0',
            extensions: ext,
            ...over,
        },
    }
}
function v3Json(over: Record<string, any> = {}) {
    return {
        spec: 'chara_card_v3', spec_version: '3.0',
        data: {
            name: 'Bob', description: 'D3', tags: [], creator: 'cr', character_version: '3.0', mes_example: '',
            extensions: {}, system_prompt: '', post_history_instructions: '', first_mes: 'F3',
            alternate_greetings: [], personality: '', scenario: '', creator_notes: '', group_only_greetings: [],
            ...over,
        },
    }
}
const jsonBytes = (o: unknown) => enc(JSON.stringify(o))
const cardB64 = (o: unknown) => b64(JSON.stringify(o))

function expectImported(r: Awaited<ReturnType<typeof importCharacterFile>>) {
    if (r.status !== 'imported') throw new Error('expected imported, got ' + JSON.stringify(r))
    return r
}

describe('classifyCardFileName / 형식 구별', () => {
    it('.risup 과 .risum 은 소문자로 바꿔 구별한다', () => {
        expect(classifyCardFileName('a.risup')).toBe('preset')
        expect(classifyCardFileName('A.RISUP')).toBe('preset')
        expect(classifyCardFileName('m.risum')).toBe('module')
        expect(classifyCardFileName('M.RiSuM')).toBe('module')
        expect(classifyCardFileName('c.png')).toBe('character')
        expect(classifyCardFileName('x.risupreset')).toBe('character')
    })

    it('.risup, .risum 이름도 character 경로를 탄다: 가져오기 횟수를 센 뒤 noData 다(원본 characterCards.ts:87-88, 177-180)', async () => {
        for (const name of ['p.risup', 'm.risum', 'M.RISUM']) {
            const { deps, saved, progress, imports } = makeDeps()
            expect(await importCharacterFile({ name, data: Uint8Array.of(1) }, deps)).toEqual({ status: 'error', error: 'noData' })
            expect(imports()).toBe(1)
            expect(saved.length).toBe(0)
            expect(progress.length).toBe(0)
        }
    })

    it('json, charx, jpg, jpeg, png 가 아닌 이름은 noData 다(대소문자를 구별한다)', async () => {
        for (const name of ['a.txt', 'a.webp', 'a.PNG', 'a.CHARX', 'x.risupreset']) {
            const { deps, imports } = makeDeps()
            expect(await importCharacterFile({ name, data: Uint8Array.of(1) }, deps)).toEqual({ status: 'error', error: 'noData' })
            // 이름이 json 으로 끝나지 않으면 형식 판별 전에 가져오기 횟수를 한 번 센다(원본 characterCards.ts:87-88)
            expect(imports()).toBe(1)
        }
    })
})

describe('importCharacterFile .json', () => {
    it('V2 카드를 읽고, 가져오기 횟수는 세지 않는다', async () => {
        const { deps, imports } = makeDeps()
        const r = expectImported(await importCharacterFile({ name: 'card.json', data: jsonBytes(v2Json()) }, deps))
        expect(r.notice).toBe('importedCharacter')
        expect(r.character.name).toBe('Alice')
        expect(r.character.firstMessage).toBe('Hi')
        expect(r.character.image).toBeUndefined()
        expect(r.character.chaId).toBe('id-1-x')
        expect(imports()).toBe(0)
    })

    it('깨진 UTF-8 이름은 npm buffer 규칙대로 U+FFFD 두 개가 된다 (원본 characterCards.ts:72)', async () => {
        const { deps } = makeDeps()
        const json = JSON.stringify(v2Json({ name: 'A@@B' }))
        const [head, tail] = json.split('@@')
        const data = Uint8Array.from([...enc(head), 0xe3, 0x81, ...enc(tail)])
        // 'A', E3, 81, 'B': E3 은 셋째 바이트가 B 라 U+FFFD 하나, 81 은 홀로 있어 U+FFFD 하나
        const r = expectImported(await importCharacterFile({ name: 'card.json', data }, deps))
        expect(r.character.name).toBe('A\uFFFD\uFFFDB')
    })

    it('V3 카드를 읽는다', async () => {
        const { deps } = makeDeps()
        const r = expectImported(await importCharacterFile({ name: 'x.json', data: jsonBytes(v3Json({ nickname: 'bb' })) }, deps))
        expect(r.character.name).toBe('Bob')
        expect(r.character.nickname).toBe('bb')
        expect(r.character.creation_date).toBe(0)
    })

    it('이름이 json 으로 끝나기만 하면 된다(점이 없어도)', async () => {
        const { deps } = makeDeps()
        const r = expectImported(await importCharacterFile({ name: 'cardjson', data: jsonBytes(v2Json()) }, deps))
        expect(r.character.name).toBe('Alice')
    })

    it('옛 Tavern 형식: name, description, first_mes 가 있으면 변환한다', async () => {
        const { deps } = makeDeps()
        const r = expectImported(await importCharacterFile({
            name: 'old.json',
            data: jsonBytes({ name: 'Old', description: 'OD', first_mes: 'OF', mes_example: 'OE', personality: 'OP', scenario: 'OS' }),
        }, deps))
        expect(r.character.name).toBe('Old')
        expect(r.character.desc).toBe('OD')
        expect(r.character.firstMessage).toBe('OF')
        expect(r.character.exampleMessage).toBe('OE')
        expect(r.character.personality).toBe('OP')
        expect(r.character.scenario).toBe('OS')
        expect(r.character.image).toBeUndefined()
        expect(r.notice).toBe('importedCharacter')
    })

    it('옛 Tavern 형식: char_name, char_persona, char_greeting 만 있어도 통과하지만 이름은 기본 문구가 된다', async () => {
        const { deps } = makeDeps()
        const r = expectImported(await importCharacterFile({
            name: 'old.json', data: jsonBytes({ char_name: 'CN', char_persona: 'CP', char_greeting: 'CG' }),
        }, deps))
        expect(r.character.name).toBe('unknown name')
        expect(r.character.firstMessage).toBe('unknown first message')
    })

    it('세 조건 중 하나라도 빠지면 noData 다', async () => {
        const { deps } = makeDeps()
        expect(await importCharacterFile({ name: 'a.json', data: jsonBytes({ name: 'x', description: 'y' }) }, deps)).toEqual({ status: 'error', error: 'noData' })
        expect(await importCharacterFile({ name: 'a.json', data: jsonBytes({}) }, deps)).toEqual({ status: 'error', error: 'noData' })
        expect(await importCharacterFile({ name: 'a.json', data: jsonBytes([1, 2]) }, deps)).toEqual({ status: 'error', error: 'noData' })
    })

    it('깨진 JSON 은 오류를 던진다', async () => {
        const { deps } = makeDeps()
        await expect(importCharacterFile({ name: 'a.json', data: enc('{not json') }, deps)).rejects.toThrow(SyntaxError)
    })

    it('스트림으로 들어온 json 은 아무것도 하지 않는다', async () => {
        const { deps, saved } = makeDeps()
        async function* gen() { yield jsonBytes(v2Json()) }
        expect(await importCharacterFile({ name: 'a.json', data: gen() }, deps)).toEqual({ status: 'ignored' })
        expect(saved.length).toBe(0)
    })

    it('lowLevelAccess 확인을 거부한 V3 json 은 옛 형식 검사로 넘어가 noData 가 된다(원본 흐름)', async () => {
        const { deps, confirms } = makeDeps({ confirm: false })
        const card = v3Json({ extensions: { risuai: { lowLevelAccess: true } } })
        expect(await importCharacterFile({ name: 'a.json', data: jsonBytes(card) }, deps)).toEqual({ status: 'error', error: 'noData' })
        expect(confirms.length).toBe(1)
    })

    it('lowLevelAccess 확인을 승인하면 가져온다', async () => {
        const { deps, confirms } = makeDeps({ confirm: true })
        const card = v3Json({ extensions: { risuai: { lowLevelAccess: true } } })
        const r = expectImported(await importCharacterFile({ name: 'a.json', data: jsonBytes(card) }, deps))
        expect(confirms.length).toBe(1)
        expect(r.character.lowLevelAccess).toBe(true)
    })

    it('로어북 변환', async () => {
        const { deps } = makeDeps()
        const card = v2Json({
            character_book: {
                scan_depth: 3, token_budget: 50, recursive_scanning: false, extensions: {},
                entries: [{ keys: ['w'], content: 'wc', extensions: { delay: 2 }, enabled: true, insertion_order: 0, comment: 'cm' }],
            },
        })
        const r = expectImported(await importCharacterFile({ name: 'lb.json', data: jsonBytes(card) }, deps))
        expect(r.character.loreSettings).toEqual({ tokenBudget: 50, scanDepth: 3, recursiveScanning: false, fullWordMatching: false })
        expect(r.character.globalLore.length).toBe(1)
        expect(r.character.globalLore[0].content).toBe('@@activate_only_after 2\nwc')
        expect(r.character.globalLore[0].comment).toBe('cm')
    })
})

describe('importCharacterFile .png', () => {
    it('chara 청크(V2)를 읽고 그림을 저장해 image 로 쓴다', async () => {
        const { deps, saved, progress, sleeps, imports } = makeDeps()
        const png = makePng([['chara', cardB64(v2Json())]])
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: png }, deps))
        expect(r.character.name).toBe('Alice')
        expect(r.character.image).toBe('asset-1')
        // 저장된 그림은 tEXt 가 빠진 그림이다
        expect(Array.from(saved[0])).toEqual(Array.from(TRIMMED))
        expect(progress[0]).toEqual({ type: 'wait', msg: 'Loading... (Reading)' })
        expect(sleeps).toEqual([10])
        expect(imports()).toBe(1)
        expect(r.notice).toBe('importedCharacter')
    })

    it('ccv3 가 chara 보다 우선한다(순서와 상관없이)', async () => {
        for (const order of [['chara', 'ccv3'], ['ccv3', 'chara']]) {
            const { deps } = makeDeps()
            const texts = order.map((k): [string, string] => [k, k === 'ccv3' ? cardB64(v3Json({ name: 'FromV3' })) : cardB64(v2Json({ name: 'FromV2' }))])
            const r = expectImported(await importCharacterFile({ name: 'c.png', data: makePng(texts) }, deps))
            expect(r.character.name).toBe('FromV3')
        }
    })

    it('같은 이름의 청크가 둘이면 뒤의 것이 이긴다', async () => {
        const { deps } = makeDeps()
        const png = makePng([['chara', cardB64(v2Json({ name: 'First' }))], ['chara', cardB64(v2Json({ name: 'Second' }))]])
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: png }, deps))
        expect(r.character.name).toBe('Second')
    })

    it('chara 값이 이미 5MB 이상이면 뒤에 오는 chara 는 버린다', async () => {
        const { deps } = makeDeps()
        // base64 길이가 5*1024*1024 이상이 되도록 설명을 길게 한다
        const big = v2Json({ name: 'Big', description: 'x'.repeat(4 * 1024 * 1024) })
        const bigB64 = cardB64(big)
        expect(bigB64.length).toBeGreaterThanOrEqual(5 * 1024 * 1024)
        const png = makePng([['chara', bigB64], ['chara', cardB64(v2Json({ name: 'Later' }))]])
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: png }, deps))
        expect(r.character.name).toBe('Big')
    }, 20000)

    it('chara 도 ccv3 도 없으면 noData 다', async () => {
        const { deps } = makeDeps()
        expect(await importCharacterFile({ name: 'c.png', data: makePng([['other', 'x']]) }, deps)).toEqual({ status: 'error', error: 'noData' })
        expect(await importCharacterFile({ name: 'c.png', data: makePng([]) }, deps)).toEqual({ status: 'error', error: 'noData' })
    })

    it('chara 값이 비어 있으면(빈 문자열) 없는 것과 같다', async () => {
        const { deps } = makeDeps()
        expect(await importCharacterFile({ name: 'c.png', data: makePng([['chara', '']]) }, deps)).toEqual({ status: 'error', error: 'noData' })
    })

    it('에셋 청크(chara-ext-asset_:N, chara-ext-asset_N)를 저장하고 __asset:N 으로 이어 쓴다', async () => {
        const { deps, saved, progress } = makeDeps()
        const card = v2Json({}, { risuai: { emotions: [['happy', '__asset:0']], additionalAssets: [['bgm', '__asset:1', 'bgm.mp3']] } })
        const png = makePng([
            ['chara', cardB64(card)],
            ['chara-ext-asset_:0', b64('EMOTION')],
            ['chara-ext-asset_1', b64('BGM')],
        ])
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: png }, deps))
        // 에셋이 먼저 저장되고(asset-1, asset-2), 그림은 그 다음(asset-3)
        expect(text(saved[0])).toBe('EMOTION')
        expect(text(saved[1])).toBe('BGM')
        expect(Array.from(saved[2])).toEqual(Array.from(TRIMMED))
        expect(r.character.emotionImages).toEqual([['happy', 'asset-1']])
        expect(r.character.additionalAssets).toEqual([['bgm', 'asset-2', 'bgm.mp3']])
        expect(r.character.image).toBe('asset-3')
        const assetProgress = progress.filter(p => p.msg === 'Loading... (Loading Assets)' && p.type === 'progress')
        // 앞의 둘은 PNG 청크 읽기(0/2, 1/2), 마지막은 V2 additionalAssets 처리(0/1)가 같은 문구를 쓴다
        expect(assetProgress.map(p => p.submsg)).toEqual(['0.00', '50.00', '0.00'])
    })

    it('에셋 청크가 가리키는 번호가 없으면 오류를 던진다', async () => {
        const { deps } = makeDeps()
        const card = v2Json({}, { risuai: { emotions: [['happy', '__asset:7']] } })
        const png = makePng([['chara', cardB64(card)], ['chara-ext-asset_:0', b64('A')]])
        await expect(importCharacterFile({ name: 'c.png', data: png }, deps)).rejects.toThrow('asset 7 not found')
    })

    it('V3 카드는 embeded:// 와 __asset: 를 에셋 청크로 찾는다', async () => {
        const { deps } = makeDeps()
        const card = v3Json({ assets: [
            { type: 'icon', uri: 'embeded://3', name: 'main', ext: 'png' },
            { type: 'emotion', uri: '__asset:4', name: 'sad', ext: 'png' },
        ] })
        const png = makePng([['ccv3', cardB64(card)], ['chara-ext-asset_:3', b64('ICON')], ['chara-ext-asset_:4', b64('SAD')]])
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: png }, deps))
        expect(r.character.image).toBe('asset-1')
        expect(r.character.emotionImages).toEqual([['sad', 'asset-2']])
    })

    it('character_version 이 숫자이면 문자열로 바꾼다', async () => {
        const { deps } = makeDeps()
        const png = makePng([['chara', cardB64(v2Json({ character_version: 2 }))]])
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: png }, deps))
        expect(r.character.characterVersion).toBe('2')
        expect(r.character.additionalData!.character_version).toBe('2')
    })

    it('spec 이 없는 옛 형식은 그림을 저장하고 옛 형식 변환을 쓴다', async () => {
        const { deps, saved } = makeDeps()
        const png = makePng([['chara', cardB64({ name: 'OldPng', description: 'D', first_mes: 'F', mes_example: 'E' })]])
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: png }, deps))
        expect(r.character.name).toBe('OldPng')
        expect(r.character.image).toBe('asset-1')
        expect(Array.from(saved[0])).toEqual(Array.from(TRIMMED))
        expect(r.character.exampleMessage).toBe('E')
        expect(r.notice).toBe('importedCharacter')
    })

    it('chara 가 깨진 base64/JSON 이면 오류를 던진다', async () => {
        const { deps } = makeDeps()
        await expect(importCharacterFile({ name: 'c.png', data: makePng([['chara', 'not-base64-json']]) }, deps)).rejects.toThrow()
    })

    it('lowLevelAccess 확인을 거부하면 취소다', async () => {
        const { deps, confirms } = makeDeps({ confirm: false })
        const card = v2Json({}, { risuai: { lowLevelAccess: true } })
        expect(await importCharacterFile({ name: 'c.png', data: makePng([['chara', cardB64(card)]]) }, deps)).toEqual({ status: 'cancelled', reason: 'lowLevelAccess' })
        expect(confirms.length).toBe(1)
    })

    it('lowLevelAccess 확인을 승인하면 가져온다', async () => {
        const { deps } = makeDeps({ confirm: true })
        const card = v2Json({}, { risuai: { lowLevelAccess: true } })
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: makePng([['chara', cardB64(card)]]) }, deps))
        expect(r.character.lowLevelAccess).toBe(true)
    })

    it('바이트 조각의 비동기 반복(스트림)으로 들어와도 같은 결과다', async () => {
        const { deps } = makeDeps()
        const png = makePng([['chara', cardB64(v2Json({ name: 'Streamed' }))], ['chara-ext-asset_:0', b64('S')]])
        async function* gen() {
            for (let i = 0; i < png.length; i += 7) yield png.subarray(i, Math.min(i + 7, png.length))
        }
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: gen() }, deps))
        expect(r.character.name).toBe('Streamed')
        expect(r.character.image).toBe('asset-2')
    })
})

async function makeRcc(card: unknown, password: string | null, metaOverride?: Record<string, unknown>) {
    const cipher = new Uint8Array(await encryptBuffer(enc(JSON.stringify(card)), password ?? 'RISU_NONE'))
    const hash = await hasher(cipher)
    const meta = metaOverride ?? { usePassword: password !== null }
    return `rcc||rccv1||${Buffer.from(cipher).toString('base64')}||${hash}||${b64(JSON.stringify(meta))}`
}

describe('importCharacterFile 암호화 카드(rcc)', () => {
    it('비밀번호가 있는 카드: 맞는 비밀번호로 가져온다', async () => {
        const { deps, passwordPrompts, saved } = makeDeps({ password: 'secret' })
        const rcc = await makeRcc(v2Json({ name: 'Secret' }), 'secret')
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: makePng([['chara', rcc]]) }, deps))
        expect(r.character.name).toBe('Secret')
        expect(passwordPrompts.length).toBe(1)
        expect(Array.from(saved[saved.length - 1])).toEqual(Array.from(TRIMMED))
        expect(r.character.image).toBe('asset-1')
    })

    it('ccv3 에 들어 있는 rcc 도 같이 처리한다', async () => {
        const { deps } = makeDeps({ password: 'pw' })
        const rcc = await makeRcc(v2Json({ name: 'ViaV3Chunk' }), 'pw')
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: makePng([['ccv3', rcc]]) }, deps))
        expect(r.character.name).toBe('ViaV3Chunk')
    })

    it('비밀번호가 틀리면 wrongPassword 다', async () => {
        const { deps } = makeDeps({ password: 'wrong' })
        const rcc = await makeRcc(v2Json(), 'secret')
        expect(await importCharacterFile({ name: 'c.png', data: makePng([['chara', rcc]]) }, deps)).toEqual({ status: 'error', error: 'wrongPassword' })
    })

    it('비밀번호 입력이 비어 있으면 취소다', async () => {
        const { deps, passwordPrompts } = makeDeps({ password: '' })
        const rcc = await makeRcc(v2Json(), 'secret')
        expect(await importCharacterFile({ name: 'c.png', data: makePng([['chara', rcc]]) }, deps)).toEqual({ status: 'cancelled', reason: 'password' })
        expect(passwordPrompts.length).toBe(1)
    })

    it('비밀번호를 쓰지 않는 카드는 묻지 않고 RISU_NONE 키로 푼다', async () => {
        const { deps, passwordPrompts } = makeDeps({ password: 'should-not-be-asked' })
        const rcc = await makeRcc(v2Json({ name: 'NoPw' }), null)
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: makePng([['chara', rcc]]) }, deps))
        expect(r.character.name).toBe('NoPw')
        expect(passwordPrompts.length).toBe(0)
    })

    it('비밀번호를 쓰지 않는다고 했지만 다른 키로 암호화된 카드는 복호화 오류를 던진다', async () => {
        const { deps } = makeDeps()
        const rcc = await makeRcc(v2Json(), 'some-password', { usePassword: false })
        await expect(importCharacterFile({ name: 'c.png', data: makePng([['chara', rcc]]) }, deps)).rejects.toThrow()
    })

    it('해시가 맞지 않으면 noData 다', async () => {
        const { deps, passwordPrompts } = makeDeps({ password: 'secret' })
        const rcc = (await makeRcc(v2Json(), 'secret')).replace(/\|\|[0-9a-f]{64}\|\|/, '||' + '0'.repeat(64) + '||')
        expect(await importCharacterFile({ name: 'c.png', data: makePng([['chara', rcc]]) }, deps)).toEqual({ status: 'error', error: 'noData' })
        expect(passwordPrompts.length).toBe(0)
    })

    it('부분이 5개가 아니면 noData 다', async () => {
        const { deps } = makeDeps()
        expect(await importCharacterFile({ name: 'c.png', data: makePng([['chara', 'rcc||rccv1||aaaa||bbbb']]) }, deps)).toEqual({ status: 'error', error: 'noData' })
    })

    it('rccv1 이 아닌 종류는 일반 카드로 읽으려다 오류를 던진다', async () => {
        const { deps } = makeDeps()
        await expect(importCharacterFile({ name: 'c.png', data: makePng([['chara', 'rcc||rccv9||a||b||c']]) }, deps)).rejects.toThrow()
    })

    it('비밀번호 카드의 lowLevelAccess 확인을 거부하면 원본처럼 wrongPassword 다', async () => {
        const { deps, confirms } = makeDeps({ password: 'secret', confirm: false })
        const rcc = await makeRcc(v2Json({}, { risuai: { lowLevelAccess: true } }), 'secret')
        expect(await importCharacterFile({ name: 'c.png', data: makePng([['chara', rcc]]) }, deps)).toEqual({ status: 'error', error: 'wrongPassword' })
        expect(confirms.length).toBe(1)
    })

    it('비밀번호 없는 카드의 lowLevelAccess 확인을 거부하면 일반 카드 읽기로 넘어가 오류를 던진다(원본 흐름)', async () => {
        const { deps } = makeDeps({ confirm: false })
        const rcc = await makeRcc(v2Json({}, { risuai: { lowLevelAccess: true } }), null)
        await expect(importCharacterFile({ name: 'c.png', data: makePng([['chara', rcc]]) }, deps)).rejects.toThrow()
    })

    it('암호화 카드의 에셋 청크도 이어 쓴다', async () => {
        const { deps } = makeDeps({ password: 'pw' })
        const rcc = await makeRcc(v2Json({}, { risuai: { emotions: [['e', '__asset:0']] } }), 'pw')
        const r = expectImported(await importCharacterFile({ name: 'c.png', data: makePng([['chara', rcc], ['chara-ext-asset_:0', b64('EE')]]) }, deps))
        expect(r.character.emotionImages).toEqual([['e', 'asset-1']])
    })
})

function makeZip(files: Record<string, Uint8Array>) {
    const input: Record<string, [Uint8Array, fflate.ZipOptions]> = {}
    for (const [k, v] of Object.entries(files)) input[k] = [v, { level: 6 }]
    return fflate.zipSync(input)
}

async function makeRisum(module: Record<string, unknown>) {
    return await encodeRisum({ name: 'mod', description: '', id: 'orig-id', ...module } as any, {
        readImage: async () => null,
        compressImage: async (d) => d,
    })
}

describe('importCharacterFile .charx', () => {
    const iconUri = 'embeded://assets/icon/image/main.png'
    const emoUri = 'embeded://assets/emotion/image/happy.png'
    const cardWithAssets = () => v3Json({
        assets: [
            { type: 'icon', uri: iconUri, name: 'main', ext: 'png' },
            { type: 'emotion', uri: emoUri, name: 'happy', ext: 'png' },
        ],
    })

    it('card.json 과 에셋을 읽어 캐릭터를 만든다', async () => {
        const { deps, progress, imports } = makeDeps({ contentIds: true })
        const zip = makeZip({
            'card.json': jsonBytes(cardWithAssets()),
            'assets/icon/image/main.png': enc('ICON'),
            'assets/emotion/image/happy.png': enc('HAPPY'),
        })
        const r = expectImported(await importCharacterFile({ name: 'c.charx', data: zip }, deps))
        expect(r.character.name).toBe('Bob')
        expect(r.character.image).toBe('asset:ICON')
        expect(r.character.emotionImages).toEqual([['happy', 'asset:HAPPY']])
        expect(r.notice).toBe('importedCharacter')
        expect(imports()).toBe(1)
        expect(progress[0]).toEqual({ type: 'wait', msg: 'Loading... (Reading)' })
        expect(progress.some(p => p.type === 'wait' && /^Loading\.\.\. \(Saving Assets \d+\/2\)$/.test(p.msg))).toBe(true)
    })

    it('returnCharacter 이면 성공 알림이 없다', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const zip = makeZip({ 'card.json': jsonBytes(v3Json()) })
        const r = expectImported(await importCharacterFile({ name: 'c.charx', data: zip, returnCharacter: true }, deps))
        expect(r.notice).toBeNull()
    })

    it('.jpg 와 .jpeg 이름도 같은 읽기 경로를 쓴다', async () => {
        for (const name of ['c.jpg', 'c.jpeg']) {
            const { deps } = makeDeps({ contentIds: true })
            const zip = makeZip({ 'card.json': jsonBytes(v3Json({ name: 'FromJpg' })) })
            const r = expectImported(await importCharacterFile({ name, data: zip }, deps))
            expect(r.character.name).toBe('FromJpg')
        }
    })

    it('스트림 입력도 읽는다', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const zip = makeZip({ 'card.json': jsonBytes(v3Json({ name: 'Chunked' })) })
        async function* gen() { for (let i = 0; i < zip.length; i += 13) yield zip.subarray(i, Math.min(i + 13, zip.length)) }
        const r = expectImported(await importCharacterFile({ name: 'c.charx', data: gen() }, deps))
        expect(r.character.name).toBe('Chunked')
    })

    it('card.json 이 없으면 noData', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const zip = makeZip({ 'other.txt': enc('x') })
        expect(await importCharacterFile({ name: 'c.charx', data: zip }, deps)).toEqual({ status: 'error', error: 'noData' })
    })

    it('spec 이 chara_card_v3 가 아니면 noData', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const zip = makeZip({ 'card.json': jsonBytes(v2Json()) })
        expect(await importCharacterFile({ name: 'c.charx', data: zip }, deps)).toEqual({ status: 'error', error: 'noData' })
    })

    it('card.json 이 깨졌으면 오류를 던진다', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const zip = makeZip({ 'card.json': enc('{oops') })
        await expect(importCharacterFile({ name: 'c.charx', data: zip }, deps)).rejects.toThrow(SyntaxError)
    })

    it('module.risum 의 트리거, 정규식, 로어북을 카드에 넣고 로어북은 카드의 character_book 을 대신한다', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const risum = await makeRisum({
            trigger: [{ comment: 'trig', type: 'manual', conditions: [], effect: [] }],
            regex: [{ comment: 'rx', in: 'a', out: 'b', type: 'editinput' }],
            lorebook: [{ key: 'mk', secondkey: '', comment: 'ml', content: 'MC', mode: 'normal', insertorder: 1, alwaysActive: false, selective: false }],
        })
        const card = v3Json({
            extensions: { risuai: { triggerscript: [{ comment: 'old' }], customScripts: [{ comment: 'old' }] } },
            character_book: { extensions: {}, entries: [{ keys: ['ck'], content: 'CC', extensions: {}, enabled: true, insertion_order: 0 }] },
        })
        const zip = makeZip({ 'card.json': jsonBytes(card), 'module.risum': risum })
        const r = expectImported(await importCharacterFile({ name: 'c.charx', data: zip }, deps))
        expect(r.character.triggerscript).toEqual([{ comment: 'trig', type: 'manual', conditions: [], effect: [] }])
        expect(r.character.customscript).toEqual([{ comment: 'rx', in: 'a', out: 'b', type: 'editinput' }])
        expect(r.character.globalLore).toEqual([{ key: 'mk', secondkey: '', comment: 'ml', content: 'MC', mode: 'normal', insertorder: 1, alwaysActive: false, selective: false }])
    })

    it('모듈에 로어북이 없으면 카드의 character_book 을 쓰고, 트리거와 정규식은 빈 배열로 덮는다', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const risum = await makeRisum({})
        const card = v3Json({
            extensions: { risuai: { triggerscript: [{ comment: 'old' }], customScripts: [{ comment: 'old' }] } },
            character_book: { extensions: {}, entries: [{ keys: ['ck'], content: 'CC', extensions: {}, enabled: true, insertion_order: 0 }] },
        })
        const zip = makeZip({ 'card.json': jsonBytes(card), 'module.risum': risum })
        const r = expectImported(await importCharacterFile({ name: 'c.charx', data: zip }, deps))
        expect(r.character.triggerscript).toEqual([])
        expect(r.character.customscript).toEqual([])
        expect(r.character.globalLore.map(l => l.key)).toEqual(['ck'])
    })

    it('모듈의 lorebook 이 빈 배열이어도 카드의 character_book 을 대신한다(원본은 배열이 있으면 쓴다)', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const risum = await makeRisum({ lorebook: [] })
        const card = v3Json({
            character_book: { extensions: {}, entries: [{ keys: ['ck'], content: 'CC', extensions: {}, enabled: true, insertion_order: 0 }] },
        })
        const zip = makeZip({ 'card.json': jsonBytes(card), 'module.risum': risum })
        const r = expectImported(await importCharacterFile({ name: 'c.charx', data: zip }, deps))
        expect(r.character.globalLore).toEqual([])
    })

    it('모듈이 lowLevelAccess 를 켜 두면 확인을 묻고, 진행 표시는 마지막에 none 이 된다', async () => {
        const { deps, confirms, progress } = makeDeps({ contentIds: true })
        const risum = await makeRisum({ lowLevelAccess: true })
        const zip = makeZip({ 'card.json': jsonBytes(v3Json()), 'module.risum': risum })
        const r = expectImported(await importCharacterFile({ name: 'c.charx', data: zip }, deps))
        expect(confirms.length).toBe(1)
        expect(r.character.lowLevelAccess).toBe(false)
        expect(progress.some(p => p.type === 'none' && p.msg === '')).toBe(true)
    })

    it('카드의 lowLevelAccess 확인을 거부하면 취소다', async () => {
        const { deps } = makeDeps({ contentIds: true, confirm: false })
        const card = v3Json({ extensions: { risuai: { lowLevelAccess: true } } })
        const zip = makeZip({ 'card.json': jsonBytes(card) })
        expect(await importCharacterFile({ name: 'c.charx', data: zip }, deps)).toEqual({ status: 'cancelled', reason: 'lowLevelAccess' })
    })

    it('module.risum 이 잘못된 파일이면 원본처럼 TypeError 를 던진다', async () => {
        const { deps, imports } = makeDeps({ contentIds: true })
        const zip = makeZip({ 'card.json': jsonBytes(v3Json()), 'module.risum': Uint8Array.of(1, 2, 3, 4) })
        let err: unknown
        try {
            await importCharacterFile({ name: 'c.charx', data: zip }, deps)
        } catch (e) {
            err = e
        }
        expect(err).toBeInstanceOf(CharxModuleUnreadableError)
        expect(err).toBeInstanceOf(TypeError)
        const e = err as CharxModuleUnreadableError
        expect(e.message).toBe("Cannot read properties of undefined (reading 'trigger')")
        expect(e.name).toBe('TypeError')
        expect(e.precedingNotice).toBe('noData')
        expect(imports()).toBe(1)
    })

    it('module.risum 의 버전 바이트가 틀리면 같은 오류다(modules.ts:149-153)', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const zip = makeZip({ 'card.json': jsonBytes(v3Json()), 'module.risum': Uint8Array.of(111, 1, 0, 0, 0, 0, 0) })
        await expect(importCharacterFile({ name: 'c.charx', data: zip }, deps)).rejects.toBeInstanceOf(CharxModuleUnreadableError)
    })

    it('module.risum 의 에셋 표시 바이트가 0, 1 이 아니면 같은 오류다(modules.ts:224-227)', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const risum = new Uint8Array(await makeRisum({}))
        risum[risum.length - 1] = 2
        const zip = makeZip({ 'card.json': jsonBytes(v3Json()), 'module.risum': risum })
        await expect(importCharacterFile({ name: 'c.charx', data: zip }, deps)).rejects.toBeInstanceOf(CharxModuleUnreadableError)
    })

    it('module.risum 의 type 이 risuModule 이 아니면 같은 오류다(modules.ts:162-166)', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const packed = await encodeRPack(enc(JSON.stringify({ type: 'other', module: {} })))
        const head = new Uint8Array(6)
        head[0] = 111
        head[1] = 0
        new DataView(head.buffer).setUint32(2, packed.length, true)
        const risum = new Uint8Array(Buffer.concat([head, packed, Uint8Array.of(0)]))
        const zip = makeZip({ 'card.json': jsonBytes(v3Json()), 'module.risum': risum })
        await expect(importCharacterFile({ name: 'c.charx', data: zip }, deps)).rejects.toBeInstanceOf(CharxModuleUnreadableError)
    })

    it('module.risum 에서 길이를 읽다 버퍼를 넘으면 다른 오류를 던진다(modules.ts:128-132, 155)', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const zip = makeZip({ 'card.json': jsonBytes(v3Json()), 'module.risum': Uint8Array.of(111, 0) })
        let err: unknown
        try {
            await importCharacterFile({ name: 'c.charx', data: zip }, deps)
        } catch (e) {
            err = e
        }
        expect(err).toBeDefined()
        expect(err).not.toBeInstanceOf(CharxModuleUnreadableError)
    })

    it('에셋 저장이 실패하면 오류를 던진다', async () => {
        const { deps } = makeDeps({ contentIds: true })
        deps.assets = { async saveAsset() { throw new Error('disk full') } }
        const zip = makeZip({ 'card.json': jsonBytes(cardWithAssets()), 'assets/icon/image/main.png': enc('ICON') })
        await expect(importCharacterFile({ name: 'c.charx', data: zip }, deps)).rejects.toThrow('disk full')
    })

    it('card.json 이 가리키는 에셋이 압축 파일에 없으면 오류를 던진다', async () => {
        const { deps } = makeDeps({ contentIds: true })
        const zip = makeZip({ 'card.json': jsonBytes(cardWithAssets()) })
        await expect(importCharacterFile({ name: 'c.charx', data: zip }, deps)).rejects.toThrow('not found')
    })
})
