import { describe, expect, it } from 'vitest'
import { importCharacterCardSpec } from './importCardSpec'
import type { CardSpecImportDeps } from './types'
import type { CardProgressData } from '../common/interfaces'

function makeDeps(opts: { confirm?: boolean, hub?: Record<string, string> } = {}) {
    const saved: { data: Uint8Array, customId?: string, fileName?: string }[] = []
    const progress: CardProgressData[] = []
    const sleeps: number[] = []
    const confirms: number[] = []
    const hubCalls: string[] = []
    let idCount = 0
    const deps: CardSpecImportDeps = {
        assets: {
            async saveAsset(data, customId, fileName) {
                saved.push({ data, customId, fileName })
                return `asset-${saved.length}`
            },
        },
        progress: { set: (d) => { progress.push(d) } },
        prompts: { async confirmLowLevelAccess() { confirms.push(1); return opts.confirm ?? true } },
        ids: { newId: () => `id-${++idCount}-x` },
        sleeper: { async sleep(ms) { sleeps.push(ms) } },
        hub: opts.hub ? {
            async getHubResources(id) {
                hubCalls.push(id)
                return new TextEncoder().encode(opts.hub![id])
            },
        } : undefined,
    }
    return { deps, saved, progress, sleeps, confirms, hubCalls }
}

const b64 = (s: string) => Buffer.from(s).toString('base64')
const text = (u: Uint8Array) => Buffer.from(u).toString()

function v2Data(extra: Record<string, any> = {}) {
    return {
        name: 'Alice', description: 'D', personality: 'P', scenario: 'S', first_mes: 'Hi', mes_example: 'EX',
        creator_notes: 'CN', system_prompt: 'SP', post_history_instructions: 'PH',
        alternate_greetings: ['a', 'b'], tags: ['t1'], creator: 'me', character_version: '1.2',
        extensions: {},
        ...extra,
    }
}

describe('importCharacterCardSpec 사양 판별', () => {
    it('사양이 아닌 값은 false 다', async () => {
        const { deps } = makeDeps()
        expect(await importCharacterCardSpec(null as any, {}, deps)).toBe(false)
        expect(await importCharacterCardSpec({ spec: 'chara_card_v1' } as any, {}, deps)).toBe(false)
        expect(await importCharacterCardSpec({ name: 'x' } as any, {}, deps)).toBe(false)
    })

    it('data.extensions 가 없으면 원본처럼 TypeError 가 난다', async () => {
        const { deps } = makeDeps()
        const card: any = { spec: 'chara_card_v2', spec_version: '2.0', data: { name: 'x' } }
        await expect(importCharacterCardSpec(card, {}, deps)).rejects.toThrow(TypeError)
    })
})

describe('importCharacterCardSpec V2 필드 대응', () => {
    it('risuai 확장이 있는 카드의 모든 필드를 원본 규칙대로 옮긴다', async () => {
        const { deps } = makeDeps()
        const card: any = {
            spec: 'chara_card_v2', spec_version: '2.0',
            data: v2Data({
                extensions: {
                    foo: 1,
                    depth_prompt: { depth: 4, prompt: 'dp' },
                    risuai: {
                        bias: [['x', 1]], viewScreen: 'emotion', utilityBot: true,
                        customScripts: [{ comment: 'c', in: 'a', out: 'b', type: 'editinput' }],
                        sdData: [['k', 'v']],
                        triggerscript: [{ comment: 't' }],
                        additionalText: 'AT', backgroundHTML: 'BG', license: 'L', private: true,
                        largePortrait: false, lorePlus: true, inlayViewScreen: true,
                        newGenData: { prompt: 'p' }, defaultVariables: 'dv', source: ['s'],
                        prebuiltAssetCommand: 'cmd', prebuiltAssetExclude: ['e'], prebuiltAssetStyle: 'st',
                        toggles: { a: 1 }, moduleNamespace: 'ns', hideChatIcon: true,
                    },
                },
            }),
        }
        const out = await importCharacterCardSpec(card, {}, deps)
        expect(out).not.toBe(false)
        if (!out) return
        expect(out.warnings).toEqual([])
        expect(out.character).toEqual({
            name: 'Alice', firstMessage: 'Hi', desc: 'D', notes: '',
            chats: [{ message: [], note: '', name: 'Chat 1', localLore: [] }],
            chatPage: 0, image: undefined, emotionImages: [],
            bias: [['x', 1]], globalLore: [], viewScreen: 'emotion', chaId: 'id-1-x',
            sdData: [['k', 'v']], utilityBot: true,
            customscript: [{ comment: 'c', in: 'a', out: 'b', type: 'editinput' }],
            exampleMessage: 'EX', creatorNotes: 'CN', systemPrompt: 'SP', postHistoryInstructions: '',
            alternateGreetings: ['a', 'b'], tags: ['t1'], creator: 'me', characterVersion: '1.2',
            personality: 'P', scenario: 'S', firstMsgIndex: -1, removedQuotes: false,
            loreSettings: undefined, loreExt: undefined,
            additionalData: { tag: ['t1'], creator: 'me', character_version: '1.2' },
            additionalAssets: [], replaceGlobalNote: 'PH', backgroundHTML: 'BG', license: 'L',
            triggerscript: [{ comment: 't' }], private: true, additionalText: 'AT', virtualscript: '',
            // risuai 와 depth_prompt 는 지워진다
            extentions: { foo: 1 },
            largePortrait: false, lorePlus: true, inlayViewScreen: true, newGenData: { prompt: 'p' },
            vits: null, ttsMode: 'normal', imported: true, source: ['s'], ccAssets: [], lowLevelAccess: false,
            defaultVariables: 'dv', chatFolders: [],
            prebuiltAssetCommand: 'cmd', prebuiltAssetExclude: ['e'], prebuiltAssetStyle: 'st',
            customModuleToggle: { a: 1 }, moduleNamespace: 'ns', hideChatIcon: true,
            onboarding: undefined,
        })
        // V2 에는 V3 전용 필드를 넣지 않는다
        expect('group_only_greetings' in out.character).toBe(false)
        expect('nickname' in out.character).toBe(false)
        expect('creation_date' in out.character).toBe(false)
        expect('modification_date' in out.character).toBe(false)
    })

    it('risuai 확장이 없으면 기본값을 쓰고 largePortrait 는 true 다', async () => {
        const { deps } = makeDeps()
        const card: any = { spec: 'chara_card_v2', spec_version: '2.0', data: v2Data({ extensions: { x: 'y' } }) }
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        const c = out.character
        expect(c.bias).toEqual([])
        expect(c.viewScreen).toBe('none')
        expect(c.utilityBot).toBe(false)
        expect(c.customscript).toEqual([])
        expect(c.largePortrait).toBe(true)
        expect(c.lorePlus).toBe(false)
        expect(c.inlayViewScreen).toBe(false)
        expect(c.private).toBe(false)
        expect(c.additionalText).toBe('')
        expect(c.triggerscript).toEqual([])
        expect(c.defaultVariables).toBe('')
        expect(c.prebuiltAssetCommand).toBe('')
        expect(c.prebuiltAssetExclude).toEqual([])
        expect(c.prebuiltAssetStyle).toBe('')
        expect(c.customModuleToggle).toEqual({})
        expect(c.hideChatIcon).toBe(false)
        expect(c.source).toEqual([])
        expect(c.lowLevelAccess).toBe(false)
        expect(c.extentions).toEqual({ x: 'y' })
        // 기본 sdData 는 빈 배열이 아니다(원본 defaultSdData 의 복사본)
        expect(Array.isArray(c.sdData)).toBe(true)
        expect(c.sdData.length).toBeGreaterThan(0)
    })

    it('필드가 비어 있으면 ?? 기본값을 쓰고, 버전이 없으면 문자열 "undefined" 가 된다', async () => {
        const { deps } = makeDeps()
        const card: any = { spec: 'chara_card_v2', spec_version: '2.0', data: { extensions: {} } }
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        const c = out.character
        expect(c.name).toBe('')
        expect(c.firstMessage).toBe('')
        expect(c.desc).toBe('')
        expect(c.exampleMessage).toBe('')
        expect(c.creatorNotes).toBe('')
        expect(c.systemPrompt).toBe('')
        expect(c.alternateGreetings).toEqual([])
        expect(c.tags).toEqual([])
        expect(c.creator).toBe('')
        expect(c.personality).toBe('')
        expect(c.scenario).toBe('')
        expect(c.replaceGlobalNote).toBe('')
        // 원본: `${undefined}` || '' 는 "undefined" 다
        expect(c.characterVersion).toBe('undefined')
        expect(c.additionalData).toEqual({ tag: [], creator: undefined, character_version: undefined })
    })

    it('img 를 주면 저장하고 그 경로를 image 로 쓴다', async () => {
        const { deps, saved } = makeDeps()
        const card: any = { spec: 'chara_card_v2', spec_version: '2.0', data: v2Data() }
        const out = await importCharacterCardSpec(card, { img: Uint8Array.of(7, 8) }, deps)
        if (!out) throw new Error('false')
        expect(out.character.image).toBe('asset-1')
        expect(Array.from(saved[0].data)).toEqual([7, 8])
    })

    it('온보딩은 정규화해서 넣고 질문 id 가 비면 새 식별자를 쓴다', async () => {
        const { deps } = makeDeps()
        const card: any = {
            spec: 'chara_card_v2', spec_version: '2.0',
            data: v2Data({ extensions: { risuai: { onboarding: { enabled: true, mode: 'weird', questions: [{ id: '' }] } } } }),
        }
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        const ob = out.character.onboarding!
        expect(ob.enabled).toBe(true)
        // mode 가 'html' 이 아니면 'form'
        expect(ob.mode).toBe('form')
        // chaId 가 먼저 id-1-x 를 쓰고, 질문 id 가 그 다음 식별자를 쓴다
        expect(out.character.chaId).toBe('id-1-x')
        expect(ob.questions[0].id).toBe('id-2-x')
    })
})

describe('importCharacterCardSpec V2 에셋', () => {
    it('emotions: __asset: 는 assetDict, 그 밖은 base64 로 저장하고 진행 표시와 대기를 한다', async () => {
        const { deps, saved, progress, sleeps } = makeDeps()
        const card: any = {
            spec: 'chara_card_v2', spec_version: '2.0',
            data: v2Data({ extensions: { risuai: { emotions: [['happy', '__asset:3'], ['sad', b64('SADIMG')]] } } }),
        }
        const out = await importCharacterCardSpec(card, { assetDict: { '3': 'assets/three' } }, deps)
        if (!out) throw new Error('false')
        expect(out.character.emotionImages).toEqual([['happy', 'assets/three'], ['sad', 'asset-1']])
        expect(saved.length).toBe(1)
        expect(text(saved[0].data)).toBe('SADIMG')
        expect(progress).toEqual([
            { type: 'progress', msg: 'Loading... (Loading Emotions)', submsg: '0.00' },
            { type: 'progress', msg: 'Loading... (Loading Emotions)', submsg: '50.00' },
        ])
        expect(sleeps).toEqual([10, 10])
    })

    it('assetDict 에 없는 __asset: 는 오류를 던진다', async () => {
        const { deps } = makeDeps()
        const card: any = {
            spec: 'chara_card_v2', spec_version: '2.0',
            data: v2Data({ extensions: { risuai: { emotions: [['happy', '__asset:9']] } } }),
        }
        await expect(importCharacterCardSpec(card, {}, deps)).rejects.toThrow('Error while importing, asset 9 not found')
    })

    it('additionalAssets: 이름(세 번째 값)을 파일 이름으로 쓰고, 100번째마다 쉰다', async () => {
        const { deps, saved, sleeps } = makeDeps()
        const items: any[] = [['a0', b64('A0'), 'x.mp3'], ['a1', '__asset:k'], ['a2', b64('A2')]]
        const card: any = {
            spec: 'chara_card_v2', spec_version: '2.0',
            data: v2Data({ extensions: { risuai: { additionalAssets: items } } }),
        }
        const out = await importCharacterCardSpec(card, { assetDict: { k: 'assets/k' } }, deps)
        if (!out) throw new Error('false')
        // 이름이 없는 항목은 fileName 이 ''
        expect(out.character.additionalAssets).toEqual([['a0', 'asset-1', 'x.mp3'], ['a1', 'assets/k', ''], ['a2', 'asset-2', '']])
        expect(saved.map(s => [s.customId, s.fileName])).toEqual([['', 'x.mp3'], ['', '']])
        // i=0 에서만 쉰다(i % 100 === 0)
        expect(sleeps).toEqual([10])
    })

    it('additionalAssets 가 101개이면 0번째와 100번째에서 쉰다', async () => {
        const { deps, sleeps } = makeDeps()
        const items: any[] = []
        for (let i = 0; i < 101; i++) items.push([`n${i}`, '__asset:k'])
        const card: any = {
            spec: 'chara_card_v2', spec_version: '2.0',
            data: v2Data({ extensions: { risuai: { additionalAssets: items } } }),
        }
        await importCharacterCardSpec(card, { assetDict: { k: 'p' } }, deps)
        expect(sleeps).toEqual([10, 10])
    })

    it('vits: 파일마다 저장하고, 식별자의 하이픈을 지워 VITS 모델을 만든다', async () => {
        const { deps } = makeDeps()
        const card: any = {
            spec: 'chara_card_v2', spec_version: '2.0',
            data: v2Data({ extensions: { risuai: { vits: { 'a.onnx': '__asset:0', 'b.json': b64('B') } } } }),
        }
        const out = await importCharacterCardSpec(card, { assetDict: { '0': 'assets/zero' } }, deps)
        if (!out) throw new Error('false')
        expect(out.character.vits).toEqual({
            name: 'Imported VITS',
            files: { 'a.onnx': 'assets/zero', 'b.json': 'asset-1' },
            id: 'id1x',
        })
        expect(out.character.ttsMode).toBe('vits')
        // 식별자는 vits 가 먼저(id-1), 캐릭터 chaId 가 그 다음(id-2)
        expect(out.character.chaId).toBe('id-2-x')
    })

    it('빈 vits 객체는 모델을 만들지 않는다', async () => {
        const { deps } = makeDeps()
        const card: any = {
            spec: 'chara_card_v2', spec_version: '2.0',
            data: v2Data({ extensions: { risuai: { vits: {} } } }),
        }
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        expect(out.character.vits).toBe(null)
        expect(out.character.ttsMode).toBe('normal')
    })

    it('hub 모드는 값을 허브 리소스 id 로 보고 받아 온다', async () => {
        const { deps, saved, hubCalls } = makeDeps({ hub: { e1: 'EMO', a1: 'ASSET', v1: 'VITS' } })
        const card: any = {
            spec: 'chara_card_v2', spec_version: '2.0',
            data: v2Data({ extensions: { risuai: {
                emotions: [['e', 'e1']], additionalAssets: [['n', 'a1', 'f.png']], vits: { m: 'v1' },
            } } }),
        }
        const out = await importCharacterCardSpec(card, { mode: 'hub' }, deps)
        if (!out) throw new Error('false')
        expect(hubCalls).toEqual(['e1', 'a1', 'v1'])
        expect(saved.map(s => text(s.data))).toEqual(['EMO', 'ASSET', 'VITS'])
        expect(out.character.emotionImages).toEqual([['e', 'asset-1']])
        expect(out.character.additionalAssets).toEqual([['n', 'asset-2', 'f.png']])
        expect(out.character.vits!.files).toEqual({ m: 'asset-3' })
    })

    it('hub 모드인데 허브 공급자가 없으면 오류를 던진다', async () => {
        const { deps } = makeDeps()
        const card: any = {
            spec: 'chara_card_v2', spec_version: '2.0',
            data: v2Data({ extensions: { risuai: { emotions: [['e', 'e1']] } } }),
        }
        await expect(importCharacterCardSpec(card, { mode: 'hub' }, deps)).rejects.toThrow()
    })
})

function v3Card(data: Record<string, any> = {}) {
    return {
        spec: 'chara_card_v3', spec_version: '3.0',
        data: {
            name: 'Bob', description: 'D3', tags: ['x'], creator: 'cr', character_version: '3.1', mes_example: 'M',
            extensions: {}, system_prompt: 'S3', post_history_instructions: 'PH3', first_mes: 'F3',
            alternate_greetings: ['g'], personality: 'PE', scenario: 'SC', creator_notes: 'CN3',
            group_only_greetings: ['go'],
            ...data,
        },
    } as any
}

describe('importCharacterCardSpec V3', () => {
    it('V3 전용 필드를 옮긴다(source 는 data.source 가 risuai.source 보다 앞선다)', async () => {
        const { deps } = makeDeps()
        const card = v3Card({
            nickname: 'Bobby', source: ['top'], creation_date: 100, modification_date: 200,
            extensions: { risuai: { source: ['ext'] } },
        })
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        const c = out.character
        expect(c.group_only_greetings).toEqual(['go'])
        expect(c.nickname).toBe('Bobby')
        expect(c.source).toEqual(['top'])
        expect(c.creation_date).toBe(100)
        expect(c.modification_date).toBe(200)
    })

    it('V3 전용 필드가 없으면 기본값이고, source 는 risuai.source 로 돌아간다', async () => {
        const { deps } = makeDeps()
        const card = v3Card({ group_only_greetings: undefined, extensions: { risuai: { source: ['ext'] } } })
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        const c = out.character
        expect(c.group_only_greetings).toEqual([])
        expect(c.nickname).toBe('')
        expect(c.source).toEqual(['ext'])
        expect(c.creation_date).toBe(0)
        expect(c.modification_date).toBe(0)
        // risuai 가 있으면(빈 객체가 아니어도) largePortrait 기본값은 false
        expect(c.largePortrait).toBe(false)
    })

    it('V3 에서도 risuai 의 bias, viewScreen, customScripts, utilityBot, sdData 를 쓴다', async () => {
        const { deps } = makeDeps()
        const card = v3Card({ extensions: { risuai: { bias: [['b', 2]], viewScreen: 'imggen', utilityBot: true, sdData: [['s', 't']], customScripts: [{ comment: 'q' }] } } })
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        expect(out.character.bias).toEqual([['b', 2]])
        expect(out.character.viewScreen).toBe('imggen')
        expect(out.character.utilityBot).toBe(true)
        expect(out.character.sdData).toEqual([['s', 't']])
        expect(out.character.customscript).toEqual([{ comment: 'q' }])
    })

    it('V3 에서는 risuai.emotions, additionalAssets, vits 를 읽지 않는다', async () => {
        const { deps, saved } = makeDeps()
        const card = v3Card({ extensions: { risuai: { emotions: [['e', b64('E')]], additionalAssets: [['a', b64('A')]], vits: { m: b64('V') } } } })
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        expect(saved.length).toBe(0)
        expect(out.character.emotionImages).toEqual([])
        expect(out.character.additionalAssets).toEqual([])
        expect(out.character.vits).toBe(null)
    })

    it('assets 의 uri 종류별 처리와 type 별 분류', async () => {
        const { deps, saved } = makeDeps()
        const dataUri = (s: string) => 'data:image/png;base64,' + b64(s)
        const card = v3Card({
            assets: [
                { type: 'icon', uri: 'ccdefault:', name: 'main', ext: 'png' },            // 0: im 이 아직 없어 imgp = undefined, 아이콘 main 이므로 im = undefined
                { type: 'emotion', uri: dataUri('EMO'), name: 'happy', ext: 'png' },       // 1: emotions
                { type: 'x-risu-asset', uri: '__asset:a', name: 'bgm', ext: 'mp3' },       // 2: extAssets (ext 사용)
                { type: 'x-risu-asset', uri: 'embeded://assets/other/x.bin', name: 'xx' }, // 3: extAssets (ext 없음 -> unknown)
                { type: 'background', uri: dataUri('BG'), name: 'bg', ext: 'jpg' },        // 4: ccAssets
                { uri: dataUri('NOTYPE') },                                                // 5: type 없음 -> ccAssets type 'asset'
                { type: 'emotion', uri: 'https://example.com/a.png', name: 'skipped' },    // 6: 버린다
                { type: 'icon', uri: dataUri('ICON'), name: 'main', ext: 'png' },          // 7: 대표 이미지
                { type: 'icon', uri: 'ccdefault:', name: 'other', ext: 'png' },            // 8: imgp = im(= 방금 정한 대표 이미지), 이름이 main 이 아니므로 ccAssets
            ],
        })
        const out2 = await importCharacterCardSpec(card, { assetDict: { a: 'assets/A', 'assets/other/x.bin': 'assets/X' } }, deps)
        if (!out2) throw new Error('false')
        const c = out2.character
        expect(saved.map(s => text(s.data))).toEqual(['EMO', 'BG', 'NOTYPE', 'ICON'])
        expect(c.emotionImages).toEqual([['happy', 'asset-1']])
        expect(c.additionalAssets).toEqual([['bgm', 'assets/A', 'mp3'], ['xx', 'assets/X', 'unknown']])
        expect(c.image).toBe('asset-4')
        expect(c.ccAssets).toEqual([
            { type: 'background', uri: 'asset-2', name: 'bg', ext: 'jpg' },
            { type: 'asset', uri: 'asset-3', name: '', ext: 'unknown' },
            { type: 'icon', uri: 'asset-4', name: 'other', ext: 'png' },
        ])
    })
})

describe('importCharacterCardSpec V3 에셋 상세', () => {
    it('assetDict 의 값을 쓰고 없으면 오류를 던진다', async () => {
        const { deps } = makeDeps()
        const dict = { 'a': 'assets/A', 'assets/other/x.bin': 'assets/X' }
        const card = v3Card({
            assets: [
                { type: 'x-risu-asset', uri: '__asset:a', name: 'bgm', ext: 'mp3' },
                { type: 'x-risu-asset', uri: 'embeded://assets/other/x.bin', name: 'xx' },
            ],
        })
        const out = await importCharacterCardSpec(card, { assetDict: dict }, deps)
        if (!out) throw new Error('false')
        expect(out.character.additionalAssets).toEqual([['bgm', 'assets/A', 'mp3'], ['xx', 'assets/X', 'unknown']])

        const bad = v3Card({ assets: [{ type: 'emotion', uri: 'embeded://nope', name: 'n' }] })
        await expect(importCharacterCardSpec(bad, { assetDict: dict }, deps)).rejects.toThrow('Error while importing, asset nope not found')
        const bad2 = v3Card({ assets: [{ type: 'emotion', uri: '__asset:zzz', name: 'n' }] })
        await expect(importCharacterCardSpec(bad2, { assetDict: dict }, deps)).rejects.toThrow('asset zzz not found')
    })

    it('ccdefault: 는 카드 그림(img)을 저장한 경로를 쓴다', async () => {
        const { deps, saved } = makeDeps()
        const card = v3Card({ assets: [{ type: 'emotion', uri: 'ccdefault:', name: 'dflt' }] })
        const out = await importCharacterCardSpec(card, { img: Uint8Array.of(1) }, deps)
        if (!out) throw new Error('false')
        expect(saved.length).toBe(1)
        expect(out.character.image).toBe('asset-1')
        expect(out.character.emotionImages).toEqual([['dflt', 'asset-1']])
    })

    it('50MB 이상인 데이터 주소는 버리고 경고만 남긴다', async () => {
        const { deps, saved } = makeDeps()
        const huge = 'data:image/png;base64,' + 'A'.repeat(50 * 1024 * 1024)
        const card = v3Card({ assets: [
            { type: 'emotion', uri: huge, name: 'big' },
            { type: 'emotion', uri: 'data:image/png;base64,' + b64('OK'), name: 'ok' },
        ] })
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        expect(out.warnings).toEqual([{ kind: 'dataUriTooLarge' }])
        expect(out.character.emotionImages).toEqual([['ok', 'asset-1']])
        expect(saved.length).toBe(1)
    })

    it('50MB 바로 아래(길이 50MB-1)인 데이터 주소는 저장한다', async () => {
        const { deps, saved } = makeDeps()
        const edge = 'data:image/png;base64,' + 'A'.repeat(50 * 1024 * 1024 - 1)
        const card = v3Card({ assets: [{ type: 'emotion', uri: edge, name: 'edge' }] })
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        expect(out.warnings).toEqual([])
        expect(saved.length).toBe(1)
    }, 20000)

    it('진행 표시와 대기: 0번째에서 쉬고 퍼센트 문자열을 낸다', async () => {
        const { deps, progress, sleeps } = makeDeps()
        const card = v3Card({ assets: [
            { type: 'emotion', uri: 'http://x/a', name: 'a' },
            { type: 'emotion', uri: 'http://x/b', name: 'b' },
            { type: 'emotion', uri: 'http://x/c', name: 'c' },
            { type: 'emotion', uri: 'http://x/d', name: 'd' },
        ] })
        await importCharacterCardSpec(card, {}, deps)
        expect(progress.map(p => p.submsg)).toEqual(['0.00', '25.00', '50.00', '75.00'])
        expect(progress.every(p => p.type === 'progress' && p.msg === 'Loading... (Assets)')).toBe(true)
        expect(sleeps).toEqual([10])
    })
})

describe('importCharacterCardSpec lowLevelAccess', () => {
    it('승인하면 가져오고 lowLevelAccess 가 true 다', async () => {
        const { deps, confirms } = makeDeps({ confirm: true })
        const card = v3Card({ extensions: { risuai: { lowLevelAccess: true } } })
        const out = await importCharacterCardSpec(card, {}, deps)
        if (!out) throw new Error('false')
        expect(confirms.length).toBe(1)
        expect(out.character.lowLevelAccess).toBe(true)
    })

    it('거부하면 false 를 돌려주고 캐릭터를 만들지 않는다(식별자도 쓰지 않는다)', async () => {
        const { deps, confirms } = makeDeps({ confirm: false })
        const card = v3Card({ extensions: { risuai: { lowLevelAccess: true } } })
        const out = await importCharacterCardSpec(card, {}, deps)
        expect(out).toBe(false)
        expect(confirms.length).toBe(1)
    })

    it('lowLevelAccess 가 아니면 묻지 않는다', async () => {
        const { deps, confirms } = makeDeps()
        await importCharacterCardSpec(v3Card({ extensions: { risuai: { lowLevelAccess: false } } }), {}, deps)
        expect(confirms.length).toBe(0)
    })

    it('에셋은 확인보다 먼저 저장된다(원본 순서)', async () => {
        const { deps, saved } = makeDeps({ confirm: false })
        const card = v3Card({
            extensions: { risuai: { lowLevelAccess: true } },
            assets: [{ type: 'emotion', uri: 'data:image/png;base64,' + b64('E'), name: 'e' }],
        })
        expect(await importCharacterCardSpec(card, {}, deps)).toBe(false)
        expect(saved.length).toBe(1)
    })
})

describe('importCharacterCardSpec 로어북', () => {
    const book = (over: any = {}) => ({
        name: 'bk', scan_depth: 5, token_budget: 100, recursive_scanning: true,
        extensions: { risu_fullWordMatching: true, other: 1 },
        entries: [
            { keys: ['k1', 'k2'], secondary_keys: ['s1'], content: 'C', extensions: {}, enabled: true, insertion_order: 3, name: 'N', constant: true, selective: true, case_sensitive: true, use_regex: false },
        ],
        ...over,
    })

    it('character_book 을 로어북, 설정, 확장 정보로 바꾼다', async () => {
        const { deps } = makeDeps()
        const out = await importCharacterCardSpec(v3Card({ character_book: book() }), {}, deps)
        if (!out) throw new Error('false')
        const c = out.character
        expect(c.loreSettings).toEqual({ tokenBudget: 100, scanDepth: 5, recursiveScanning: true, fullWordMatching: true })
        expect(c.loreExt).toEqual({ risu_fullWordMatching: true, other: 1 })
        expect(c.globalLore.length).toBe(1)
        expect(c.globalLore[0]).toMatchObject({
            key: 'k1, k2', secondkey: 's1', insertorder: 3, comment: 'N', content: 'C', mode: 'normal',
            alwaysActive: true, selective: true, useRegex: false, loreCache: null,
        })
        expect(c.globalLore[0].extentions).toEqual({ risu_case_sensitive: true })
    })

    it('설정 값이 하나라도 없으면 loreSettings 는 undefined 다', async () => {
        const { deps } = makeDeps()
        const out = await importCharacterCardSpec(v3Card({ character_book: book({ scan_depth: undefined }) }), {}, deps)
        if (!out) throw new Error('false')
        expect(out.character.loreSettings).toBeUndefined()
        expect(out.character.globalLore.length).toBe(1)
    })

    it('overrideLorebook 이 있으면 그것을 쓰고 카드의 항목은 버린다(빈 배열도 그렇다)', async () => {
        const { deps } = makeDeps()
        const override: any[] = [{ key: 'ov', content: 'x' }]
        const out = await importCharacterCardSpec(v3Card({ character_book: book() }), { overrideLorebook: override }, deps)
        if (!out) throw new Error('false')
        expect(out.character.globalLore).toBe(override)
        // 설정과 확장 정보는 카드의 것을 쓴다
        expect(out.character.loreSettings).toEqual({ tokenBudget: 100, scanDepth: 5, recursiveScanning: true, fullWordMatching: true })

        const empty: any[] = []
        const out2 = await importCharacterCardSpec(v3Card({ character_book: book() }), { overrideLorebook: empty }, deps)
        if (!out2) throw new Error('false')
        expect(out2.character.globalLore).toBe(empty)
        expect(out2.character.globalLore.length).toBe(0)
    })

    it('character_book 이 없으면 overrideLorebook 이 그대로 들어간다', async () => {
        const { deps } = makeDeps()
        const override: any[] = [{ key: 'ov' }]
        const out = await importCharacterCardSpec(v3Card(), { overrideLorebook: override }, deps)
        if (!out) throw new Error('false')
        expect(out.character.globalLore).toBe(override)
        expect(out.character.loreSettings).toBeUndefined()
    })
})
