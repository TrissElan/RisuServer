import { describe, expect, it } from 'vitest'
import type { Database } from '../../../../../domain/database'
import { createHypaV3Preset } from '../../../../../domain/memory'
import { BrowserBuffer } from '../../../../../shared/browserBuffer'
import { createCheckedActionRegistry, createFakeDb, createTestSession, flushMicrotasks, yieldTurn } from '../../../../session/session.testkit'
import type { PickedFile } from '../../../../shared/fileTransfer'
import { attachOtherBotSettingsEffects, registerOtherBotSettingsActions } from './index'
import { OTHER_BOT_SETTINGS_ACTION as A, otherBotSettingsLocalState, runHypaV3Effects, snapshotHypaV3EffectInputs, syncWavespeedLoras } from './otherBotSettingsModel'

// 기대값은 원본 reference/src/lib/Setting/Pages/OtherBotSettings.svelte 의 핸들러와 $effect 를 읽어 구했다(동작 파일 머리 주석의 대응표).
// 화면과 같은 모습인지는 parity/viewSettingOther.test.ts 가 원본을 mount 해 견준다.
const language = { removeConfirm: 'Remove: ', successExport: 'EXPORTED', successImport: 'IMPORTED', comfyWorkflowInvalidJson: 'BAD JSON' }

function dbDefaults(extra: Record<string, unknown> = {}) {
    return createFakeDb({
        hypaV3: true, hypav2: false, hanuraiEnable: false, supaModelType: 'none', memoryAlgorithmType: 'hypaMemoryV3',
        hypaV3Presets: [createHypaV3Preset('Default'), createHypaV3Preset('Second')], hypaV3PresetId: 0,
        sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-4-full',
        NAIImgConfig: { width: 1, reference_mode: 'vibe', reference_strength_multiple: [0.5] },
        comfyConfig: { workflow: '' }, sdConfig: { width: 1, enable_hr: false }, hypaCustomSettings: { url: '', key: '', model: '' },
        wavespeedImage: { key: 'k', model: '', loras: [{ path: 'old', scale: 1 }], reference_mode: '', reference_image: '', reference_base64image: '' },
        promptTemplate: [], maxContext: 4000, maxResponse: 300, loreBookToken: 500,
        characters: [{ type: 'character', name: 'Alice', desc: 'abc', personality: '', scenario: '', globalLore: [], chats: [], chatPage: 0 }],
        ...extra,
    } as never)
}

function setup(dbExtra: Record<string, unknown> = {}, http: { ok: boolean, data: unknown } | Error = { ok: true, data: { code: 200, data: [] } }) {
    const t = createTestSession({ db: dbDefaults(dbExtra), client: { screenWidth: 1280, screenHeight: 800, language: 'en-US', timeZone: 'UTC' } })
    // touchesDatabase 깃발이 맞는지(거짓인 동작이 DB 를 고치면 시험이 실패한다)도 함께 본다.
    const registry = createCheckedActionRegistry({ logger: t.logger, db: t.db })
    const files: { picked: PickedFile[], downloaded: { name: string, data: Uint8Array }[] } = { picked: [], downloaded: [] }
    const calls: string[] = []
    const saved: Uint8Array[] = []
    const fetched: { url: string, init: unknown }[] = []
    const handle = registerOtherBotSettingsActions(registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => language as never,
        getFiles: () => ({
            downloadFile: async (file) => { files.downloaded.push(file) },
            pickFiles: async (accept) => { calls.push(`pick:${accept.join(',')}`); return files.picked.splice(0, 1) },
        }),
        assets: { saveAsset: async (data) => { saved.push(data); return `assets/saved-${saved.length}.png` } },
        getHttp: () => ({
            globalFetch: async (url, init) => {
                fetched.push({ url, init })
                if (http instanceof Error) {
                    throw http
                }
                return { ok: http.ok, data: http.data, headers: {}, status: http.ok ? 200 : 500 }
            },
        }),
        getTokenCounters: () => ({
            tokenize: async (text) => text.length,
            tokenizeAccurate: async (text) => text.length,
        }),
    })
    const run = async (name: string, args: unknown = null, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    // 묻는 창이 뜬 뒤 답을 넣는다(실행은 기다리지 않는다)
    const ask = async (name: string, answer: string, args: unknown = null, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status !== 'started') {
            throw new Error('거절됨 ' + result.reason)
        }
        await flushMicrotasks()
        await yieldTurn()
        t.session.stores.alertStore.set({ type: 'none', msg: answer })
        await result.done
    }
    const db = t.db as unknown as Record<string, any>
    const setField = (path: (string | number)[], input: unknown) => run(A.setField, { path }, input)
    const state = () => otherBotSettingsLocalState(t.session.local, t.db)
    return { ...t, registry, handle, run, ask, db, files, calls, saved, fetched, setField, state }
}

describe('runHypaV3Effects (원본 43-75행의 $effect 두 개)', () => {
    const dbOf = (similar: number, recent: number) => createFakeDb({
        hypaV3Presets: [{ name: 'p', settings: { similarMemoryRatio: similar, recentMemoryRatio: recent } }], hypaV3PresetId: 0,
    } as never)
    const ratios = (db: Database) => [db.hypaV3Presets[0].settings.similarMemoryRatio, db.hypaV3Presets[0].settings.recentMemoryRatio]

    it('첫 실행: similar 효과가 먼저 돌아 합이 1 을 넘으면 recent 를 1 - similar 로 줄인다', () => {
        const db = dbOf(0.7, 0.6)
        expect(runHypaV3Effects(db, null)).toBe(true)
        expect(ratios(db)).toEqual([0.7, 1 - 0.7])
    })

    it('첫 실행: 1 을 넘는 값은 1 로 줄이고, 합이 넘으면 다른 쪽이 0 이 된다', () => {
        const db = dbOf(1.5, 0.2)
        runHypaV3Effects(db, null)
        expect(ratios(db)).toEqual([1, 0])
        const second = dbOf(0.2, 1.4)
        runHypaV3Effects(second, null)
        // 첫 효과는 recent 를 보지 않고(similar 0.2 + recent 1.4 > 1 이므로 recent = 0.8), 둘째 효과가 recent 0.8 을 지킨다
        expect(ratios(second)).toEqual([0.2, 1 - 0.2])
    })

    it('0 이나 없는 값이면 효과는 아무것도 하지 않는다', () => {
        const db = dbOf(0, 0.9)
        expect(runHypaV3Effects(db, null)).toBe(false)
        expect(ratios(db)).toEqual([0, 0.9])
        const empty = createFakeDb({ hypaV3Presets: [], hypaV3PresetId: 0 } as never)
        expect(runHypaV3Effects(empty, null)).toBe(false)
    })

    it('바뀐 값을 읽는 효과만 돈다(recent 를 올리면 similar 가 줄고, 첫 효과가 recent 를 되돌리지 않는다)', () => {
        const db = dbOf(0.5, 0.4)
        const before = snapshotHypaV3EffectInputs(db)
        db.hypaV3Presets[0].settings.recentMemoryRatio = 0.9
        expect(runHypaV3Effects(db, before)).toBe(true)
        expect(ratios(db)[1]).toBe(0.9)
        expect(ratios(db)[0]).toBeCloseTo(0.1, 10)
    })

    it('고른 프리셋이 바뀌면 둘 다 돈다', () => {
        const db = createFakeDb({
            hypaV3Presets: [{ name: 'a', settings: { similarMemoryRatio: 0.2, recentMemoryRatio: 0.2 } }, { name: 'b', settings: { similarMemoryRatio: 0.9, recentMemoryRatio: 0.9 } }],
            hypaV3PresetId: 0,
        } as never)
        const before = snapshotHypaV3EffectInputs(db)
        db.hypaV3PresetId = 1
        runHypaV3Effects(db, before)
        expect(db.hypaV3Presets[1].settings.similarMemoryRatio + db.hypaV3Presets[1].settings.recentMemoryRatio).toBeLessThanOrEqual(1)
    })
})

describe('syncWavespeedLoras (원본 227-237행)', () => {
    it('빈 주소와 공백뿐인 주소는 빼고 path, scale 만 옮긴다', () => {
        const db = createFakeDb({ wavespeedImage: { loras: [] } } as never)
        expect(syncWavespeedLoras(db, [{ path: 'a', scale: 1 }, { path: '', scale: 2 }, { path: '  ', scale: 3 }, { path: 'b', scale: 0.5 }])).toBe(true)
        expect(db.wavespeedImage.loras).toEqual([{ path: 'a', scale: 1 }, { path: 'b', scale: 0.5 }])
        expect(syncWavespeedLoras(createFakeDb({} as never), [])).toBe(false)
    })
})

describe('OtherBotSettings 동작: 입력 칸 쓰기(setField)', () => {
    it('목록에 있는 칸에 쓴다(중첩 칸, 배열 칸, 프리셋 설정 칸)', async () => {
        const t = setup()
        expect((await t.setField(['webUiUrl'], 'http://x')).status).toBe('started')
        await t.setField(['sdConfig', 'width'], 640)
        await t.setField(['NAIImgConfig', 'reference_strength_multiple', 0], 0.9)
        await t.setField(['hypaV3Presets', 0, 'settings', 'memoryTokensRatio'], 0.3)
        await t.setField(['hypaV3Presets', 0, 'settings', 'summarizationPrompt'], 'p')
        await t.setField(['hypaCustomSettings', 'url'], 'u')
        expect(t.db.webUiUrl).toBe('http://x')
        expect(t.db.sdConfig.width).toBe(640)
        expect(t.db.NAIImgConfig.reference_strength_multiple).toEqual([0.9])
        expect(t.db.hypaV3Presets[0].settings.memoryTokensRatio).toBe(0.3)
        expect(t.db.hypaV3Presets[0].settings.summarizationPrompt).toBe('p')
    })

    it('목록에 없는 칸, 이상한 경로는 거절한다. 고르지 않은 프리셋의 칸은 쓰지 않는다', async () => {
        const t = setup()
        for (const path of [['secretKey'], ['__proto__', 'x'], ['hypaModel'], ['hypaV3'], ['hypaV3Presets', 0, 'name'], [], ['wavespeedImage', 'loras']]) {
            expect(await t.setField(path as never, 'x')).toEqual({ status: 'rejected', reason: 'invalid_args' })
        }
        await t.setField(['hypaV3Presets', 1, 'settings', 'summarizationPrompt'], 'x')
        expect(t.db.hypaV3Presets[1].settings.summarizationPrompt).toBe('')
        await t.setField(['hypaV3Presets', 5, 'settings', 'summarizationPrompt'], 'x')
        expect(t.db.hypaV3Presets[5]).toBeUndefined()
    })

    it('칸의 종류에 맞지 않는 값은 쓰지 않는다', async () => {
        const t = setup()
        await t.setField(['sdProvider'], 'mars')
        await t.setField(['webUiUrl'], 5)
        await t.setField(['sdConfig', 'enable_hr'], 'yes')
        await t.setField(['hypaV3Presets', 0, 'settings', 'summarizationModel'], 'Qwen3-1.7B-q4f32_1-MLC')
        expect(t.db.sdProvider).toBe('novelai')
        expect(t.db.webUiUrl).toBeUndefined()
        expect(t.db.sdConfig.enable_hr).toBe(false)
        expect(t.db.hypaV3Presets[0].settings.summarizationModel).toBe('subModel')
    })

    it('비율을 쓰면 값이 바뀐 효과가 돈다', async () => {
        const t = setup()
        await t.setField(['hypaV3Presets', 0, 'settings', 'recentMemoryRatio'], 0.9)
        expect(t.db.hypaV3Presets[0].settings.recentMemoryRatio).toBe(0.9)
        expect(t.db.hypaV3Presets[0].settings.similarMemoryRatio).toBeCloseTo(0.1, 10)
        await t.setField(['hypaV3Presets', 0, 'settings', 'similarMemoryRatio'], 1.7)
        expect(t.db.hypaV3Presets[0].settings.similarMemoryRatio).toBe(1)
        expect(t.db.hypaV3Presets[0].settings.recentMemoryRatio).toBe(0)
    })
})

describe('OtherBotSettings 동작: 하위 메뉴와 열기', () => {
    it('하위 메뉴는 0 에서 3 까지이다', async () => {
        const t = setup()
        expect(t.state().submenu.get()).toBe(0)
        await t.run(A.setSubmenu, { index: 3 })
        expect(t.state().submenu.get()).toBe(3)
        expect((await t.run(A.setSubmenu, { index: 4 })).status).toBe('rejected')
        expect((await t.run(A.setSubmenu, { index: -1 })).status).toBe('rejected')
    })

    it('옛 GUI 이면 처음 하위 메뉴는 -1', () => {
        const t = setup({ useLegacyGUI: true })
        expect(t.state().submenu.get()).toBe(-1)
    })

    it('열면 효과의 첫 실행(비율 맞춤, LoRA 비우기)과 최대 비율 세기를 한다', async () => {
        const t = setup()
        t.session.stores.selectedCharID.set(0)
        t.db.hypaV3Presets[0].settings.similarMemoryRatio = 0.8
        t.db.hypaV3Presets[0].settings.recentMemoryRatio = 0.5
        await t.run(A.open)
        expect(t.db.hypaV3Presets[0].settings.recentMemoryRatio).toBeCloseTo(0.2, 10)
        expect(t.db.wavespeedImage.loras).toEqual([])
        // (4000 - (0 + 글자 수(desc 'abc' 3) + min(0, 500) + 300 * 3)) / 4000 = 0.77425 -> 0.77
        expect(t.state().maxMemoryRatio.get()).toEqual({ status: 'done', value: 0.77 })
    })

    it('고른 캐릭터가 없으면 최대 비율 칸은 오류 상태가 된다. HypaV3 가 아니면 세지 않는다', async () => {
        const t = setup()
        t.session.stores.selectedCharID.set(-1)
        await t.run(A.open)
        expect(t.state().maxMemoryRatio.get()).toEqual({ status: 'error' })
        const none = setup({ hypaV3: false })
        await none.run(A.open)
        expect(none.state().maxMemoryRatio.get()).toBeNull()
    })

    it('maxContext 가 0 이면 0', async () => {
        const t = setup({ maxContext: 0 })
        t.session.stores.selectedCharID.set(0)
        await t.run(A.open)
        expect(t.state().maxMemoryRatio.get()).toEqual({ status: 'done', value: 0 })
    })

    it('설정 창에서 이 쪽(2 번)이 열릴 때 open 을 부르고, 고른 캐릭터가 바뀌면 다시 센다', async () => {
        const t = setup()
        t.session.stores.selectedCharID.set(0)
        const off = attachOtherBotSettingsEffects(t.session, t.handle, t.logger)
        t.session.stores.settingsOpen.set(true)
        t.session.stores.SettingsMenuIndex.set(2)
        await flushMicrotasks()
        await yieldTurn()
        expect(t.state().maxMemoryRatio.get()).toEqual({ status: 'done', value: 0.77 })
        t.db.maxResponse = 100
        t.session.stores.selectedCharID.set(-1)
        await yieldTurn()
        expect(t.state().maxMemoryRatio.get()).toEqual({ status: 'error' })
        off()
        t.session.stores.selectedCharID.set(0)
        await yieldTurn()
        expect(t.state().maxMemoryRatio.get()).toEqual({ status: 'error' })
    })
})

describe('OtherBotSettings 동작: 기억 방식과 프리셋', () => {
    it('방식을 HypaV3 로 바꾸면 다른 방식의 깃발을 모두 끈다. 없음으로 바꾸면 모두 끈다', async () => {
        const t = setup({ hypaV3: false, hypav2: true, hanuraiEnable: true, supaModelType: 'distilbart', memoryAlgorithmType: 'hypaMemoryV2' })
        await t.run(A.setHypaType, null, 'hypaV3')
        expect(t.db).toMatchObject({ memoryAlgorithmType: 'hypaMemoryV3', supaModelType: 'none', hanuraiEnable: false, hypav2: false, hypaV3: true })
        await t.run(A.setHypaType, null, 'none')
        expect(t.db).toMatchObject({ memoryAlgorithmType: 'none', supaModelType: 'none', hanuraiEnable: false, hypav2: false, hypaV3: false })
    })

    it('HypaV3 를 뺀 방식은 고를 수 없다(AGENTS.md 제외하는 기능)', async () => {
        const t = setup()
        for (const value of ['supaMemory', 'hypaV2', 'hanuraiMemory', '', 5]) {
            expect((await t.run(A.setHypaType, null, value)).status).toBe('rejected')
        }
        expect(t.db.hypaV3).toBe(true)
    })

    it('프리셋을 고른다(범위 밖은 거절하거나 무시). 고르면 그 프리셋에 효과가 돈다', async () => {
        const t = setup()
        t.db.hypaV3Presets[1].settings.similarMemoryRatio = 0.9
        t.db.hypaV3Presets[1].settings.recentMemoryRatio = 0.9
        await t.run(A.setHypaPresetId, null, '1')
        expect(t.db.hypaV3PresetId).toBe(1)
        expect(t.db.hypaV3Presets[1].settings.recentMemoryRatio).toBeCloseTo(0.1, 10)
        await t.run(A.setHypaPresetId, null, '7')
        expect(t.db.hypaV3PresetId).toBe(1)
        expect((await t.run(A.setHypaPresetId, null, '-1')).status).toBe('rejected')
        expect((await t.run(A.setHypaPresetId, null, 'x')).status).toBe('rejected')
    })

    it('더한다: 기본 프리셋을 맨 뒤에 넣고 고른다', async () => {
        const t = setup()
        await t.run(A.addHypaPreset)
        expect(t.db.hypaV3Presets.length).toBe(3)
        expect(t.db.hypaV3Presets[2]).toEqual(createHypaV3Preset())
        expect(t.db.hypaV3PresetId).toBe(2)
    })

    it('이름을 바꾼다: 입력창의 새 이름. 비었으면 그대로', async () => {
        const t = setup()
        await t.ask(A.renameHypaPreset, 'New <name>')
        expect(t.db.hypaV3Presets[0].name).toBe('New <name>')
        await t.ask(A.renameHypaPreset, '   ')
        expect(t.db.hypaV3Presets[0].name).toBe('New <name>')
    })

    it('지운다: 하나뿐이면 오류, 아니라고 하면 그대로, 예라고 하면 지우고 0 번을 고른다', async () => {
        const t = setup({ hypaV3PresetId: 1 })
        await t.ask(A.removeHypaPreset, 'no')
        expect(t.db.hypaV3Presets.length).toBe(2)
        expect(t.db.hypaV3PresetId).toBe(1)
        await t.ask(A.removeHypaPreset, 'yes')
        expect(t.db.hypaV3Presets.map((p: { name: string }) => p.name)).toEqual(['Default'])
        expect(t.db.hypaV3PresetId).toBe(0)
        await t.run(A.removeHypaPreset)
        expect(t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'There must be least one preset.' })
        expect(t.db.hypaV3Presets.length).toBe(1)
    })

    it('내려받는다: { type: risu, ver: 1, data: 프리셋 } 을 hypaV3_export_<이름>.json 으로', async () => {
        const t = setup()
        await t.run(A.exportHypaPreset)
        expect(t.files.downloaded.length).toBe(1)
        expect(t.files.downloaded[0].name).toBe('hypaV3_export_Default.json')
        expect(JSON.parse(new TextDecoder().decode(t.files.downloaded[0].data))).toEqual({ type: 'risu', ver: 1, data: JSON.parse(JSON.stringify(t.db.hypaV3Presets[0])) })
        expect(t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: 'EXPORTED' })
    })

    it('가져온다: 이름과 설정은 createHypaV3Preset 규칙으로 채운다. 모양이 다른 파일은 무시, 깨진 파일은 오류', async () => {
        const t = setup()
        const file = (value: unknown) => ({ name: 'x.json', data: BrowserBuffer.from(typeof value === 'string' ? value : JSON.stringify(value)) })
        t.files.picked.push(file({ type: 'risu', ver: 1, data: { settings: { memoryTokensRatio: 0.3, maxChatsPerSummary: 'x', unknown: 1 } } }))
        await t.run(A.importHypaPreset)
        expect(t.db.hypaV3Presets.length).toBe(3)
        expect(t.db.hypaV3PresetId).toBe(2)
        expect(t.db.hypaV3Presets[2]).toEqual(createHypaV3Preset('Imported Preset', { memoryTokensRatio: 0.3 }))
        expect(t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: 'IMPORTED' })
        t.session.stores.alertStore.set({ type: 'none', msg: '' })
        t.files.picked.push(file({ type: 'other', data: {} }))
        await t.run(A.importHypaPreset)
        t.files.picked.push(file({ type: 'risu' }))
        await t.run(A.importHypaPreset)
        expect(t.db.hypaV3Presets.length).toBe(3)
        t.files.picked.push(file('{not json'))
        await t.run(A.importHypaPreset)
        expect(t.session.stores.alertStore.get().type).toBe('error')
        expect(t.session.stores.alertStore.get().msg).toMatch(/^SyntaxError/)
        // 파일을 고르지 않으면 아무것도 하지 않는다
        await t.run(A.importHypaPreset)
        expect(t.db.hypaV3Presets.length).toBe(3)
    })
})

describe('OtherBotSettings 동작: 그림 생성', () => {
    it('ComfyUI 워크플로: 올바른 JSON 은 글 그대로 쓴다. 틀린 JSON 은 오류를 알리고 쓰지 않는다', async () => {
        const t = setup()
        t.files.picked.push({ name: 'a.json', data: BrowserBuffer.from('{"1":{"a":[1]}}') })
        await t.run(A.importComfyWorkflow)
        expect(t.db.comfyConfig.workflow).toBe('{"1":{"a":[1]}}')
        expect(t.calls).toEqual(['pick:json'])
        t.files.picked.push({ name: 'b.json', data: BrowserBuffer.from('{nope') })
        await t.run(A.importComfyWorkflow)
        expect(t.db.comfyConfig.workflow).toBe('{"1":{"a":[1]}}')
        expect(t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'BAD JSON' })
    })

    const vibe = (extra: Record<string, unknown> = {}) => ({
        version: 1, identifier: 'novelai-vibe-transfer', thumbnail: 'data:image/png;base64,AAAA',
        encodings: { v4full: { a: { params: { information_extracted: 1 } }, b: { params: { information_extracted: 0.5 } } }, 'v4-5full': { c: { params: { information_extracted: 0.7 } } } },
        ...extra,
    })
    const file = (value: unknown) => ({ name: 'v.naiv4vibe', data: BrowserBuffer.from(typeof value === 'string' ? value : JSON.stringify(value)) })

    it('NovelAI vibe 올리기: 모델에 맞는 선택과 첫 정보 값, 참조 세기 기본값', async () => {
        const t = setup()
        t.files.picked.push(file(vibe()))
        await t.run(A.uploadVibe)
        expect(t.calls).toEqual(['pick:naiv4vibe'])
        expect(t.db.NAIImgConfig.vibe_data).toEqual(vibe())
        expect(t.db.NAIImgConfig.reference_image_multiple).toEqual([])
        expect(t.db.NAIImgConfig.vibe_model_selection).toBe('v4full')
        expect(t.db.NAIImgConfig.InfoExtracted).toBe(1)
        // 모델이 4.5 이면 v4-5full. 'nai-diffusion-4-5-full' 은 'nai-diffusion-4-full' 을 포함하지 않는다.
        const t2 = setup({ NAIImgModel: 'nai-diffusion-4-5-full', NAIImgConfig: { reference_mode: 'vibe' } })
        t2.files.picked.push(file(vibe()))
        await t2.run(A.uploadVibe)
        expect(t2.db.NAIImgConfig.vibe_model_selection).toBe('v4-5full')
        expect(t2.db.NAIImgConfig.InfoExtracted).toBe(0.7)
        expect(t2.db.NAIImgConfig.reference_strength_multiple).toEqual([0.7])
    })

    it('NovelAI vibe 올리기: 썸네일이 없으면 선택은 그대로, 버전이 틀리면 오류, 깨진 파일은 오류(그때까지 쓴 값은 남는다)', async () => {
        const t = setup()
        t.files.picked.push(file(vibe({ thumbnail: '' })))
        await t.run(A.uploadVibe)
        expect(t.db.NAIImgConfig.vibe_data).toBeDefined()
        expect(t.db.NAIImgConfig.vibe_model_selection).toBeUndefined()
        const bad = setup()
        bad.files.picked.push(file(vibe({ version: 2 })))
        await bad.run(A.uploadVibe)
        expect(bad.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'Invalid vibe file. Version must be 1.' })
        expect(bad.db.NAIImgConfig.vibe_data).toBeUndefined()
        const broken = setup()
        broken.files.picked.push(file('{x'))
        await broken.run(A.uploadVibe)
        expect(broken.session.stores.alertStore.get().type).toBe('error')
        expect(broken.session.stores.alertStore.get().msg).toMatch(/^Error parsing vibe file: SyntaxError/)
        // 인코딩이 없는 파일: vibe_data 를 쓴 뒤 오류가 난다
        const noEnc = setup()
        noEnc.files.picked.push(file({ version: 1, identifier: 'novelai-vibe-transfer', thumbnail: 'x' }))
        await noEnc.run(A.uploadVibe)
        expect(noEnc.db.NAIImgConfig.vibe_data).toBeDefined()
        expect(noEnc.session.stores.alertStore.get().type).toBe('error')
    })

    it('vibe 모델과 정보: 파일에 있는 값만 고를 수 있다', async () => {
        const t = setup()
        t.files.picked.push(file(vibe()))
        await t.run(A.uploadVibe)
        await t.run(A.setVibeModel, null, 'v4-5full')
        expect(t.db.NAIImgConfig.vibe_model_selection).toBe('v4-5full')
        expect(t.db.NAIImgConfig.InfoExtracted).toBe(0.7)
        expect((await t.run(A.setVibeModel, null, 'v4curated')).status).toBe('started')
        expect(t.db.NAIImgConfig.vibe_model_selection).toBe('v4-5full')
        expect((await t.run(A.setVibeModel, null, 'v9')).status).toBe('rejected')
        await t.run(A.setVibeModel, null, 'v4full')
        await t.run(A.setVibeInfoExtracted, null, '0.5')
        expect(t.db.NAIImgConfig.InfoExtracted).toBe(0.5)
        await t.run(A.setVibeInfoExtracted, null, 0.3)
        expect(t.db.NAIImgConfig.InfoExtracted).toBe(0.5)
        expect((await t.run(A.setVibeInfoExtracted, null, 'abc')).status).toBe('rejected')
        await t.run(A.deleteVibe)
        expect(t.db.NAIImgConfig.vibe_data).toBeUndefined()
        expect(t.db.NAIImgConfig.vibe_model_selection).toBeUndefined()
    })

    it('그림 올리기: base64 는 DB 에, 파일은 저장소에 두고 id 를 DB 에 쓴다. 지우면 둘 다 비운다', async () => {
        const t = setup()
        const bytes = new Uint8Array([1, 2, 3, 250])
        t.files.picked.push({ name: 'c.png', data: bytes })
        await t.run(A.uploadNaiCharacterImage)
        t.files.picked.push({ name: 'i.png', data: bytes })
        await t.run(A.uploadNaiImage)
        t.files.picked.push({ name: 'w.png', data: bytes })
        await t.run(A.uploadWavespeedReference)
        expect(t.calls).toEqual(['pick:jpg,jpeg,png,webp', 'pick:jpg,jpeg,png,webp', 'pick:jpg,jpeg,png,webp'])
        const b64 = BrowserBuffer.from(bytes).toString('base64')
        expect(t.db.NAIImgConfig).toMatchObject({ character_base64image: b64, character_image: 'assets/saved-1.png', base64image: b64, image: 'assets/saved-2.png' })
        expect(t.db.wavespeedImage).toMatchObject({ reference_base64image: b64, reference_image: 'assets/saved-3.png' })
        await t.run(A.deleteNaiCharacterImage)
        await t.run(A.deleteNaiImage)
        await t.run(A.deleteWavespeedReference)
        expect(t.db.NAIImgConfig.character_image).toBeUndefined()
        expect(t.db.NAIImgConfig.character_base64image).toBeUndefined()
        expect(t.db.NAIImgConfig.image).toBeUndefined()
        expect(t.db.NAIImgConfig.base64image).toBeUndefined()
        expect(t.db.wavespeedImage.reference_image).toBeUndefined()
        expect(t.db.wavespeedImage.reference_base64image).toBeUndefined()
        // 파일을 고르지 않으면 아무것도 하지 않는다
        await t.run(A.uploadNaiImage)
        expect(t.saved.length).toBe(3)
    })
})

describe('OtherBotSettings 동작: WaveSpeed', () => {
    const models = {
        code: 200,
        data: [
            { model_id: 'z/zeta', name: 'Zeta', base_price: 0.5, type: 'text-to-image', api_schema: { api_schemas: [{ request_schema: { properties: { loras: {} } } }] } },
            { model_id: 'a/alpha', name: 'Alpha', base_price: 0.1, type: 'image-to-image' },
            { model_id: 'v/video', name: 'Video', base_price: 2, type: 'text-to-video' },
        ],
    }

    it('키가 없으면 받지 않고 오류를 알린다', async () => {
        const t = setup({ wavespeedImage: { key: '  ', model: '', loras: [] } }, { ok: true, data: models })
        await t.run(A.fetchWavespeedModels)
        expect(t.fetched).toEqual([])
        expect(t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'WaveSpeed API Key not set' })
        expect(t.state().isWavespeedLoading.get()).toBe(false)
    })

    it('받은 목록에서 그림 모델만 남기고 이름 순으로 둔다. 개수를 알린다', async () => {
        const t = setup({}, { ok: true, data: models })
        await t.run(A.fetchWavespeedModels)
        expect(t.fetched).toEqual([{ url: 'https://api.wavespeed.ai/api/v3/models', init: { method: 'GET', headers: { Authorization: 'Bearer k' } } }])
        expect(t.state().wavespeedModels.get().map((m) => m.model_id)).toEqual(['a/alpha', 'z/zeta'])
        expect(t.state().wavespeedModels.get()[1]).toMatchObject({ supportsLoras: true, supportsImageInput: false, base_price: 0.5 })
        expect(t.state().wavespeedModels.get()[0]).toMatchObject({ supportsLoras: false, supportsImageInput: true })
        expect(t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: 'Successfully loaded 2 models' })
        expect(t.state().isWavespeedLoading.get()).toBe(false)
    })

    it('받기가 실패하는 모든 길에서 오류를 알리고 받는 중 표시를 끈다', async () => {
        const cases: [{ ok: boolean, data: unknown } | Error, string][] = [
            [{ ok: false, data: 'x' }, 'Failed to fetch WaveSpeed models'],
            [{ ok: true, data: '' }, 'Failed to fetch WaveSpeed models'],
            [{ ok: true, data: '{x' }, 'Failed to parse WaveSpeed response'],
            [{ ok: true, data: { code: 500, data: [] } }, 'Invalid WaveSpeed API response'],
            [{ ok: true, data: { code: 200, data: 'x' } }, 'Invalid WaveSpeed API response'],
            [new Error('boom'), 'Failed to fetch models: Error: boom'],
            [{ ok: true, data: { code: 200, data: [null] } }, 'Failed to fetch models: TypeError: Cannot read properties of null (reading \'type\')'],
        ]
        for (const [http, message] of cases) {
            const t = setup({}, http)
            await t.run(A.fetchWavespeedModels)
            expect(t.session.stores.alertStore.get(), message).toMatchObject({ type: 'error', msg: message })
            expect(t.state().isWavespeedLoading.get()).toBe(false)
            expect(t.state().wavespeedModels.get()).toEqual([])
        }
        // 글로 온 JSON 도 읽는다
        const text = setup({}, { ok: true, data: JSON.stringify(models) })
        await text.run(A.fetchWavespeedModels)
        expect(text.state().wavespeedModels.get().length).toBe(2)
    })

    it('모델을 고르면 이미지 입력을 받는 모델은 참조를 비우고, LoRA 를 못 받는 모델은 loras 를 비운다', async () => {
        const t = setup({ wavespeedImage: { key: 'k', model: '', loras: [{ path: 'x', scale: 1 }], reference_mode: 'image', reference_image: 'r', reference_base64image: 'b' } }, { ok: true, data: models })
        await t.run(A.fetchWavespeedModels)
        await t.run(A.setWavespeedModel, null, 'z/zeta')
        expect(t.db.wavespeedImage).toMatchObject({ model: 'z/zeta', reference_mode: 'image', reference_image: 'r', loras: [{ path: 'x', scale: 1 }] })
        await t.run(A.setWavespeedModel, null, 'a/alpha')
        expect(t.db.wavespeedImage.model).toBe('a/alpha')
        expect(t.db.wavespeedImage.reference_mode).toBe('')
        expect(t.db.wavespeedImage.reference_image).toBeUndefined()
        expect(t.db.wavespeedImage.reference_base64image).toBeUndefined()
        expect(t.db.wavespeedImage.loras).toBeUndefined()
        // 목록에 없는 모델은 고를 수 없다(지금 DB 의 모델과 빈 값은 된다)
        expect((await t.run(A.setWavespeedModel, null, 'nope')).status).toBe('started')
        expect(t.db.wavespeedImage.model).toBe('a/alpha')
        await t.run(A.setWavespeedModel, null, '')
        expect(t.db.wavespeedImage.model).toBe('')
    })

    it('검색어와 LoRA 칸: LoRA 를 쓰면 빈 주소를 뺀 목록이 DB 에 간다', async () => {
        const t = setup()
        await t.run(A.setWavespeedSearchQuery, null, 'mid')
        expect(t.state().wavespeedSearchQuery.get()).toBe('mid')
        await t.run(A.setWavespeedLoraPath, { index: 1 }, 'owner/model')
        await t.run(A.setWavespeedLoraScale, { index: 1 }, 2.5)
        await t.run(A.setWavespeedLoraPath, { index: 2 }, '  ')
        expect(t.state().wavespeedLoras.get()).toEqual([{ path: '', scale: 1 }, { path: 'owner/model', scale: 2.5 }, { path: '  ', scale: 1 }])
        expect(t.db.wavespeedImage.loras).toEqual([{ path: 'owner/model', scale: 2.5 }])
        expect((await t.run(A.setWavespeedLoraPath, { index: 3 }, 'x')).status).toBe('rejected')
        expect((await t.run(A.setWavespeedLoraScale, { index: 0 }, 'x')).status).toBe('rejected')
    })
})
