import { describe, expect, it } from 'vitest'
import { CHAR_CONFIG_ACTION, registerCharConfigActions } from '../../app/actions/SideBars/CharConfig'
import type { CharConfigActionDeps } from '../../app/actions/SideBars/CharConfig'
import { CHAR_CONFIG_TAB_ACTION } from '../../app/actions/SideBars/CharConfig/tabBarActions'
import { CHAR_CONFIG_DISPLAY_ACTION } from '../../app/actions/SideBars/CharConfig/characterDisplayActions'
import { CHAR_CONFIG_TTS_ACTION } from '../../app/actions/SideBars/CharConfig/ttsActions'
import { CHAR_CONFIG_ADVANCED_ACTION } from '../../app/actions/SideBars/CharConfig/advancedActions'
import { CHAR_CONFIG_SHARE_ACTION } from '../../app/actions/SideBars/CharConfig/shareActions'
import { CHECK_INPUT_ACTION, registerCheckInputActions } from '../../app/actions/UI/GUI/CheckInputActions'
import { createActionRegistry } from '../../app/session/actions'
import { createCheckedActionRegistry, createFakeDb, createTestSession } from '../../app/session/session.testkit'
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import { languageFor } from '../../shared/lang'
import { createTestView } from '../core/view.testkit'
import { CharConfig } from './CharConfig'

// 기대 HTML 은 원본 reference/src/lib/SideBars/CharConfig.svelte 를 읽어 구했다.

function makeCharacter(overrides: Record<string, unknown> = {}): character {
    return {
        type: 'character',
        name: 'Alice',
        firstMessage: 'Hello',
        desc: 'A test character',
        chats: [{ message: [], note: 'note text', name: 'Chat 1', localLore: [] }],
        chatPage: 0,
        chaId: 'char-1',
        image: '',
        emotionImages: [],
        bias: [],
        alternateGreetings: [],
        customscript: [],
        triggerscript: [],
        globalLore: [],
        additionalData: { creator: '', character_version: '' },
        depth_prompt: { depth: 0, prompt: '' },
        personality: '',
        scenario: '',
        exampleMessage: '',
        creatorNotes: '',
        systemPrompt: '',
        replaceGlobalNote: '',
        additionalText: '',
        defaultVariables: '',
        translatorNote: '',
        customModuleToggle: '',
        nickname: '',
        ...overrides,
    } as unknown as character
}

function makeGroup(overrides: Record<string, unknown> = {}): groupChat {
    return {
        type: 'group',
        name: 'Group',
        firstMessage: '',
        chats: [{ message: [], note: 'group note', name: 'Chat 1', localLore: [] }],
        chatFolders: [],
        chatPage: 0,
        viewScreen: 'single',
        characters: [],
        characterTalks: [],
        characterActive: [],
        globalLore: [],
        autoMode: false,
        useCharacterLore: false,
        emotionImages: [],
        customscript: [],
        chaId: 'group-1',
        realmId: '',
        ...overrides,
    } as unknown as groupChat
}

function makeDb(characters: (character | groupChat)[], overrides: Record<string, unknown> = {}): Database {
    return createFakeDb({
        characters,
        personas: [],
        selectedPersona: 0,
        username: 'User',
        customSidebarItems: [],
        aiModel: '',
        botPresets: [],
        botPresetsId: 0,
        lastLoadedLoadoutName: '',
        customPromptTemplateToggle: '',
        globalChatVariables: {},
        jailbreak: '',
        jailbreakToggle: false,
        hypaV3: false,
        hypaV3Presets: [],
        hypaV3PresetId: 0,
        promptTemplate: undefined,
        modules: [],
        enabledModules: [],
        moduleIntergration: '',
        showUnrecommended: false,
        useAdditionalAssetsPreview: false,
        newImageHandlingBeta: false,
        hideApiKey: false,
        ...overrides,
    })
}

async function render(db: Database, submenu: number, mobile = false, viewSubMenu = 0): Promise<string> {
    const t = createTestView({
        db,
        services: {
            getCharImage: async (loc) => (loc === '' ? '' : `background: url("${loc}");background-size: cover;`),
            getFileSrc: async (loc) => loc,
        },
    })
    t.session.stores.selectedCharID.set(0)
    t.session.stores.MobileGUI.set(mobile)
    t.session.stores.CharConfigSubMenu.set(submenu)
    t.session.local.store('lib/SideBars/CharConfig.svelte', 'viewSubMenu', () => 0).set(viewSubMenu)
    return (await CharConfig({}, t.ctx)).html
}

function makeDeps(t: ReturnType<typeof createTestSession>, overrides: Partial<CharConfigActionDeps> = {}): CharConfigActionDeps {
    return {
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        ids: { uuid: () => 'new-id' },
        addGroupChar: async () => {},
        rmCharFromGroup: () => {},
        logger: t.logger,
        clock: t.clock,
        assets: {
            saveAsset: async () => 'asset-id',
            readImage: async () => new Uint8Array([1, 2, 3]),
        },
        image: { gridPng: async () => new Uint8Array([1]) },
        noneImage: { getNoneImage: async () => new Uint8Array([1]) },
        cardExport: () => ({
            readImage: async () => new Uint8Array([1]),
            loadAsset: async () => new Uint8Array([1]),
            reencodeImage: async (img) => img,
            compressImage: async (img) => img,
            reencodeJpeg: async (img) => img,
            getNoneImage: async () => new Uint8Array([1]),
            set: () => {},
            newId: () => 'new-id',
            sleep: async () => {},
            now: () => 1_700_000_000_000,
            timeZone: () => 'Asia/Seoul',
        }),
        getFiles: () => ({
            downloadFile: async () => {},
            pickFiles: async () => [],
        }),
        getWebSpeechTTSVoices: async () => ['Voice A'],
        getElevenTTSVoices: async () => [{ voice_id: 'v1', name: 'Voice 1' }],
        getVOICEVOXVoices: async () => [{ name: 'None', list: null }, { name: 'Speaker', list: JSON.stringify([{ name: 'Style', id: '1' }]) }],
        getFishSpeechModels: async () => [],
        requestFullEncoderReload: () => {},
        ...overrides,
    }
}

function setup(characters: (character | groupChat)[] = [makeCharacter()], overrides: Partial<CharConfigActionDeps> = {}) {
    const db = makeDb(characters)
    const t = createTestSession({ db })
    t.session.stores.selectedCharID.set(0)
    const registry = createActionRegistry({ logger: t.logger })
    registerCharConfigActions(registry, makeDeps(t, overrides))
    const run = async (name: string, args: unknown = null, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { t, db, registry, run }
}

describe('CharConfig 탭 바', () => {
    it('캐릭터는 탭 일곱을 그린다(원본 249-277행)', async () => {
        const got = await render(makeDb([makeCharacter()]), 0)
        expect(got).toContain(`data-act="${CHAR_CONFIG_TAB_ACTION.setSubmenu}" data-args="{&quot;index&quot;:0}"`)
        expect(got).toContain('lucide-user')
        expect(got).toContain('lucide-smile')
        expect(got).toContain('lucide-book')
        expect(got).toContain('lucide-volume-2')
        expect(got).toContain('lucide-braces')
        expect(got).toContain('lucide-activity')
        expect(got).toContain('lucide-share-2')
    })

    it('그룹은 캐릭터 전용 탭 셋을 그리지 않는다(원본 260-275행)', async () => {
        const got = await render(makeDb([makeGroup()]), 0)
        expect(got).not.toContain('lucide-volume-2')
        expect(got).not.toContain('lucide-braces')
        expect(got).not.toContain('lucide-share-2')
        expect(got).toContain('lucide-user')
    })

    it('private 이면 탭 바를 그리지 않는다(원본 249행)', async () => {
        const got = await render(makeDb([makeCharacter({ license: 'private' })]), 0)
        expect(got).not.toContain(CHAR_CONFIG_TAB_ACTION.setSubmenu)
    })

    it('MobileGUI 이면 탭 바를 그리지 않는다(원본 249행)', async () => {
        const got = await render(makeDb([makeCharacter()]), 0, true)
        expect(got).not.toContain(CHAR_CONFIG_TAB_ACTION.setSubmenu)
    })
})

describe('CharConfig SubMenu 1 (캐릭터 표시)', () => {
    it('캐릭터 아이콘 칸: 그림 더하기·휴지통을 그린다(원본 388-468행)', async () => {
        const got = await render(makeDb([makeCharacter()]), 1)
        expect(got).toContain('Character Display')
        expect(got).toContain(CHAR_CONFIG_DISPLAY_ACTION.addCharacterImage)
        expect(got).toContain(CHAR_CONFIG_DISPLAY_ACTION.toggleIconRemoveMode)
        expect(got).toContain(CHAR_CONFIG_DISPLAY_ACTION.setViewSubMenu)
    })

    it('그룹 아이콘 칸: 그룹 그림 만들기 단추를 그린다(원본 477-481행)', async () => {
        const got = await render(makeDb([makeGroup()]), 1)
        expect(got).toContain(CHAR_CONFIG_DISPLAY_ACTION.selectGroupImage)
        expect(got).toContain(CHAR_CONFIG_DISPLAY_ACTION.makeGroupImage)
        expect(got).toContain('Generate group icon')
    })

    it('viewScreen emotion: 감정 표와 더하기를 그린다(원본 507-575행)', async () => {
        const got = await render(makeDb([makeCharacter({ viewScreen: 'emotion', emotionImages: [['happy', 'img1']] })]), 1, false, 1)
        expect(got).toContain('tabler svelte-e3uo6t')
        expect(got).toContain(CHAR_CONFIG_DISPLAY_ACTION.removeEmotion)
        expect(got).toContain(CHAR_CONFIG_DISPLAY_ACTION.addEmotion)
        expect(got).toContain(CHAR_CONFIG_DISPLAY_ACTION.afterInlayViewScreenChange)
    })

    it('viewScreen imggen: 생성 글칸 셋을 그린다(원본 576-592행)', async () => {
        const got = await render(makeDb([makeCharacter({ viewScreen: 'imggen', newGenData: { prompt: 'p', negative: 'n', instructions: 'i', emotionInstructions: '' } })]), 1, false, 1)
        expect(got).toContain('Image Generation Prompt')
        expect(got).toContain('Image Generation Negative Prompt')
        expect(got).toContain('Image Generation Instructions')
    })

    it('추가 에셋: 표와 더하기를 그린다(원본 593-687행)', async () => {
        const got = await render(makeDb([makeCharacter({ additionalAssets: [['a.png', 'asset1', 'png']] })]), 1, false, 2)
        expect(got).toContain(CHAR_CONFIG_DISPLAY_ACTION.addAdditionalAssets)
        expect(got).toContain(CHAR_CONFIG_DISPLAY_ACTION.removeAdditionalAsset)
        expect(got).toContain('tabler mt-2 svelte-e3uo6t')
    })

    it('CheckInput.change: bind 뒤 afterInlayViewScreenChange 가 돈다 — additionalAssets 초기화(원본 564-574행)', async () => {
        const db = makeDb([makeCharacter({ viewScreen: 'emotion', inlayViewScreen: false })])
        const t = createTestSession({ db })
        t.session.stores.selectedCharID.set(0)
        const registry = createActionRegistry({ logger: t.logger })
        registerCharConfigActions(registry, makeDeps(t))
        registerCheckInputActions(registry, { logger: t.logger })
        const result = registry.start(t.session, CHECK_INPUT_ACTION.change, {
            bind: { name: CHAR_CONFIG_DISPLAY_ACTION.setField, args: { path: ['inlayViewScreen'] } },
            onChange: { name: CHAR_CONFIG_DISPLAY_ACTION.afterInlayViewScreenChange, args: { mode: 'emotion' } },
        }, true)
        expect(result.status).toBe('started')
        if (result.status === 'started') {
            await result.done
        }
        const c = db.characters[0] as character
        expect(c.inlayViewScreen).toBe(true)
        expect(c.additionalAssets).toEqual([])
        expect(c.newGenData).toBeDefined()
    })

    it('CheckInput.change: bind 뒤 afterInlayViewScreenChange 가 돈다 — additionalAssets 정리(원본 564-574행)', async () => {
        const db = makeDb([makeCharacter({ viewScreen: 'emotion', inlayViewScreen: true, additionalAssets: [] })])
        const t = createTestSession({ db })
        t.session.stores.selectedCharID.set(0)
        const registry = createActionRegistry({ logger: t.logger })
        registerCharConfigActions(registry, makeDeps(t))
        registerCheckInputActions(registry, { logger: t.logger })
        const result = registry.start(t.session, CHECK_INPUT_ACTION.change, {
            bind: { name: CHAR_CONFIG_DISPLAY_ACTION.setField, args: { path: ['inlayViewScreen'] } },
            onChange: { name: CHAR_CONFIG_DISPLAY_ACTION.afterInlayViewScreenChange, args: { mode: 'emotion' } },
        }, false)
        expect(result.status).toBe('started')
        if (result.status === 'started') {
            await result.done
        }
        const c = db.characters[0] as character
        expect(c.inlayViewScreen).toBe(false)
        expect(c.additionalAssets).toBeUndefined()
        expect(c.newGenData).toBeDefined()
    })
})

describe('CharConfig SubMenu 2 (고급 설정)', () => {
    it('캐릭터: Bias·altGreet·모듈 단추를 그린다(원본 1074-1289행)', async () => {
        const got = await render(makeDb([makeCharacter()]), 2)
        expect(got).toContain('Advanced Settings')
        expect(got).toContain(CHAR_CONFIG_ADVANCED_ACTION.addBias)
        expect(got).toContain(CHAR_CONFIG_ADVANCED_ACTION.addAlternateGreeting)
        expect(got).toContain(CHAR_CONFIG_ADVANCED_ACTION.applyModule)
        expect(got).toContain(CHAR_CONFIG_ADVANCED_ACTION.convertToModule)
        expect(got).toContain('tabler mt-2 svelte-e3uo6t')
    })

    it('그룹: lowLevelAccess 만 그린다(원본 1290-1300행)', async () => {
        const got = await render(makeDb([makeGroup()]), 2)
        expect(got).toContain(CHAR_CONFIG_ADVANCED_ACTION.setField)
        expect(got).not.toContain(CHAR_CONFIG_ADVANCED_ACTION.addBias)
        expect(got).not.toContain(CHAR_CONFIG_ADVANCED_ACTION.applyModule)
    })

    it('HypaV2·SupaMemory 는 그리지 않고 HypaV3 만 그린다(AGENTS.md 제외하는 기능)', async () => {
        const got = await render(makeDb([makeCharacter()], { hypaV3: true, hypav2: true, supaModelType: 'model' }), 2)
        expect(got).toContain(CHAR_CONFIG_ADVANCED_ACTION.openHypaV3Modal)
        expect(got).not.toContain('Hypa V2 Modal')
        expect(got).not.toContain('SupaMemory')
    })
})

describe('CharConfig SubMenu 3·4·6', () => {
    it('로어북: LoreBookSetting 을 그린다(원본 688-692행)', async () => {
        const got = await render(makeDb([makeCharacter()]), 3)
        expect(got).toContain('Lorebook')
    })

    it('스크립트: 배경 HTML·정규식·트리거·온보딩을 그린다(원본 693-735행)', async () => {
        const got = await render(makeDb([makeCharacter()]), 4)
        expect(got).toContain('Scripts')
        expect(got).toContain('Background Embedding')
        expect(got).toContain('Regex Script')
        expect(got).toContain('Trigger Script')
    })

    it('공유: 공유·내보내기·지우기 단추를 그린다(원본 736-767행)', async () => {
        const got = await render(makeDb([makeCharacter()]), 6)
        expect(got).toContain(CHAR_CONFIG_SHARE_ACTION.share)
        expect(got).toContain(CHAR_CONFIG_SHARE_ACTION.exportCharacter)
        expect(got).toContain(CHAR_CONFIG_SHARE_ACTION.removeCharacter)
    })
})

describe('CharConfig SubMenu 5 (TTS)', () => {
    it('provider 선택지에 VITS 가 없다(AGENTS.md 제외하는 기능)', async () => {
        const got = await render(makeDb([makeCharacter()]), 5)
        expect(got).toContain('ElevenLabs')
        expect(got).toContain('GPT-SoVITS')
        expect(got).toContain('fish-speech')
        expect(got).not.toContain('>VITS<')
    })

    it('novelai 기본값은 원본 그대로 voice Aini 다(원본 115-123행)', async () => {
        const { db, run } = setup([makeCharacter({ ttsMode: 'novelai' })])
        await run(CHAR_CONFIG_ACTION.open)
        expect((db.characters[0] as character).naittsConfig).toEqual({ customvoice: false, voice: 'Aini', version: 'v2' })
    })

    it('fishspeech 는 목록을 받기 전에 Loading... 을 그린다(원본 1038-1041행)', async () => {
        const got = await render(makeDb([makeCharacter({ ttsMode: 'fishspeech', fishSpeechConfig: { model: { _id: '', title: '', description: '' }, chunk_length: 200, normalize: false } })]), 5)
        expect(got).toContain('Loading...')
        expect(got).toContain('Chunk Length')
        expect(got).toContain('Normalize')
    })

    it('webspeech 목록을 받지 못하면 지원하지 않는다고 그린다(원본 793-794행)', async () => {
        const db = makeDb([makeCharacter({ ttsMode: 'webspeech' })])
        const t = createTestView({ db })
        t.session.stores.selectedCharID.set(0)
        t.session.stores.CharConfigSubMenu.set(5)
        const registry = createActionRegistry({ logger: t.logger })
        registerCharConfigActions(registry, makeDeps(t, { getWebSpeechTTSVoices: async () => { throw new Error('no voices') } }))
        const started = registry.start(t.session, CHAR_CONFIG_ACTION.open, null, null)
        if (started.status === 'started') {
            await started.done
        }
        const got = (await CharConfig({}, t.ctx)).html
        expect(got).toContain("Web Speech isn't supported in your browser or OS")
    })

    it('setTtsMode 는 ttsSpeech 를 비우고 새 모드 기본값을 만든다(원본 774-789, 115-176행)', async () => {
        const { db, run } = setup([makeCharacter({ ttsMode: '', ttsSpeech: 'old' })])
        await run(CHAR_CONFIG_TTS_ACTION.setTtsMode, null, 'novelai')
        expect((db.characters[0] as character).ttsSpeech).toBe('')
        expect((db.characters[0] as character).naittsConfig).toEqual({ customvoice: false, voice: 'Aini', version: 'v2' })
    })

    // 원본 198-223행: 목록을 받으면 그 목록을 선택지로 그린다(1038-1056행). 받은 목록이 칸에 들어가는지 화면으로 확인한다.
    it('loadFishSpeechModels 는 받은 목록을 칸에 넣고 화면은 그 목록을 그린다(원본 198-223, 1038-1056행)', async () => {
        const t = createTestView({ db: makeDb([makeCharacter({ ttsMode: 'fishspeech', fishSpeechConfig: { model: { _id: 'm2', title: '', description: '' }, chunk_length: 200, normalize: false } })]) })
        t.session.stores.selectedCharID.set(0)
        t.session.stores.CharConfigSubMenu.set(5)
        const registry = createActionRegistry({ logger: t.logger })
        registerCharConfigActions(registry, makeDeps(t, {
            getFishSpeechModels: async () => [
                { _id: 'm1', title: 'Model One', description: 'first desc' },
                { _id: 'm2', title: 'Model Two', description: 'second desc' },
            ],
        }))
        const started = registry.start(t.session, CHAR_CONFIG_TTS_ACTION.loadFishSpeechModels, null, null)
        expect(started.status).toBe('started')
        if (started.status === 'started') {
            await started.done
        }
        const got = (await CharConfig({}, t.ctx)).html
        expect(got).not.toContain('Loading...')
        expect(got).toContain('Not selected')
        expect(got).toContain('Model One')
        expect(got).toContain('Model Two')
        expect(got).toContain('value="m2" selected="" class="bg-darkbg appearance-none"')
        expect(t.logger.errors.some((args) => args.some((a) => String(a).includes('getFishSpeechModels')))).toBe(false)
    })

    // 원본 getFishSpeechModels 는 요청이 실패해도 던지지 않고 빈 목록을 준다(원본 catch 의 fishSpeechModels = []).
    // 그래서 실패 뒤의 화면은 모델 칸에 Not selected 만 있다(원본 {:then} 쪽). {:catch} 글은 나오지 않는다.
    it('목록 요청이 실패해 빈 목록이 와도 원본처럼 Not selected 만 그린다(원본 198-223행)', async () => {
        const t = createTestView({ db: makeDb([makeCharacter({ ttsMode: 'fishspeech', fishSpeechConfig: { model: { _id: '', title: '', description: '' }, chunk_length: 200, normalize: false } })]) })
        t.session.stores.selectedCharID.set(0)
        t.session.stores.CharConfigSubMenu.set(5)
        const registry = createActionRegistry({ logger: t.logger })
        registerCharConfigActions(registry, makeDeps(t, { getFishSpeechModels: async () => [] }))
        const started = registry.start(t.session, CHAR_CONFIG_TTS_ACTION.loadFishSpeechModels, null, null)
        if (started.status === 'started') {
            await started.done
        }
        const got = (await CharConfig({}, t.ctx)).html
        expect(got).not.toContain('Loading...')
        expect(got).toContain('Not selected')
        expect(got).not.toContain('An error occurred while fetching the models.')
    })

    it('setVoicevoxSpeaker: None(빈 글)은 null, 스타일은 JSON 글 그대로(원본 818-826행)', async () => {
        const { db, run } = setup([makeCharacter({ ttsMode: 'VOICEVOX', voicevoxConfig: { speaker: '', SPEED_SCALE: 1, PITCH_SCALE: 0, VOLUME_SCALE: 1, INTONATION_SCALE: 1 } })])
        await run(CHAR_CONFIG_TTS_ACTION.setVoicevoxSpeaker, null, '')
        expect((db.characters[0] as character).voicevoxConfig!.speaker).toBeNull()
        await run(CHAR_CONFIG_TTS_ACTION.setVoicevoxSpeaker, null, '[{"name":"Style","id":"1"}]')
        expect((db.characters[0] as character).voicevoxConfig!.speaker).toBe('[{"name":"Style","id":"1"}]')
    })

    it('음성 목록은 TTS 탭(5)에서만 받는다 — 다른 탭에서는 요청하지 않는다(원본 768-809행)', async () => {
        let calls = 0
        const { t, run } = setup([makeCharacter({ ttsMode: 'webspeech' })], { getWebSpeechTTSVoices: async () => { calls++; return ['V'] } })
        t.session.stores.CharConfigSubMenu.set(0)
        await run(CHAR_CONFIG_ACTION.open)
        expect(calls).toBe(0)
    })

    it('음성 목록은 그룹에서 받지 않는다(원본 769행)', async () => {
        let calls = 0
        const { t, run } = setup([makeGroup({ ttsMode: 'webspeech' })], { getWebSpeechTTSVoices: async () => { calls++; return ['V'] } })
        t.session.stores.CharConfigSubMenu.set(5)
        await run(CHAR_CONFIG_ACTION.open)
        expect(calls).toBe(0)
    })

    it('TTS 탭으로 들어오면 음성 목록을 받는다(원본 799행)', async () => {
        let calls = 0
        const { t, run } = setup([makeCharacter({ ttsMode: 'webspeech' })], { getWebSpeechTTSVoices: async () => { calls++; return ['V'] } })
        t.session.stores.CharConfigSubMenu.set(0)
        await run(CHAR_CONFIG_TAB_ACTION.setSubmenu, { index: 5 })
        expect(calls).toBe(1)
    })

    it('provider 를 바꾸면 새 목록을 받는다(원본 774-789행)', async () => {
        let calls = 0
        const { t, run } = setup([makeCharacter({ ttsMode: '' })], { getWebSpeechTTSVoices: async () => { calls++; return ['V'] } })
        t.session.stores.CharConfigSubMenu.set(5)
        await run(CHAR_CONFIG_TTS_ACTION.setTtsMode, null, 'webspeech')
        expect(calls).toBe(1)
    })

    it('실패한 목록은 TTS 탭을 나갔다 다시 들어오면 다시 받는다(원본 799행)', async () => {
        let calls = 0
        const { t, run } = setup([makeCharacter({ ttsMode: 'webspeech' })], { getWebSpeechTTSVoices: async () => { calls++; throw new Error('no voices') } })
        t.session.stores.CharConfigSubMenu.set(5)
        await run(CHAR_CONFIG_TAB_ACTION.setSubmenu, { index: 5 })
        expect(calls).toBe(1)
        await run(CHAR_CONFIG_TAB_ACTION.setSubmenu, { index: 0 })
        await run(CHAR_CONFIG_TAB_ACTION.setSubmenu, { index: 5 })
        expect(calls).toBe(2)
    })
})

describe('CharConfig 동작', () => {
    it('setSubmenu: 탭 번호를 바꾼다(원본 251-274행)', async () => {
        const { t, run } = setup()
        await run(CHAR_CONFIG_TAB_ACTION.setSubmenu, { index: 3 })
        expect(t.session.stores.CharConfigSubMenu.get()).toBe(3)
    })

    it('setViewSubMenu: 안쪽 탭을 바꾼다(원본 371-385행)', async () => {
        const { t, run } = setup()
        await run(CHAR_CONFIG_DISPLAY_ACTION.setViewSubMenu, { index: 2 })
        expect(t.session.local.store<number>('lib/SideBars/CharConfig.svelte', 'viewSubMenu', () => 0).get()).toBe(2)
    })

    it('setViewScreen: viewScreen 을 바꾸고 updateInlayScreen 을 부른다(원본 488-505행)', async () => {
        const { db, run } = setup([makeCharacter({ viewScreen: 'none' })])
        await run(CHAR_CONFIG_DISPLAY_ACTION.setViewScreen, null, 'emotion')
        expect(db.characters[0].viewScreen).toBe('emotion')
        expect((db.characters[0] as character).newGenData).toBeDefined()
    })

    it('addBias·removeBias: bias 를 더하고 지운다(원본 1084-1110행)', async () => {
        const { db, run } = setup([makeCharacter({ bias: [['a', 1]] })])
        await run(CHAR_CONFIG_ADVANCED_ACTION.addBias)
        expect((db.characters[0] as character).bias).toEqual([['a', 1], ['', 0]])
        await run(CHAR_CONFIG_ADVANCED_ACTION.removeBias, { index: 0 })
        expect((db.characters[0] as character).bias).toEqual([['', 0]])
    })

    it('altGreet 더하기·위로·아래로·지우기(원본 1176-1214, 225-245행)', async () => {
        const { db, run } = setup([makeCharacter({ alternateGreetings: ['a', 'b'] })])
        await run(CHAR_CONFIG_ADVANCED_ACTION.addAlternateGreeting)
        expect((db.characters[0] as character).alternateGreetings).toEqual(['a', 'b', ''])
        await run(CHAR_CONFIG_ADVANCED_ACTION.moveAlternateGreetingUp, { index: 1 })
        expect((db.characters[0] as character).alternateGreetings).toEqual(['b', 'a', ''])
        await run(CHAR_CONFIG_ADVANCED_ACTION.moveAlternateGreetingDown, { index: 0 })
        expect((db.characters[0] as character).alternateGreetings).toEqual(['a', 'b', ''])
        await run(CHAR_CONFIG_ADVANCED_ACTION.removeAlternateGreeting, { index: 0 })
        expect((db.characters[0] as character).alternateGreetings).toEqual(['b', ''])
    })

    it('applyModule: 고른 모듈을 캐릭터에 덧붙인다(원본 1269-1274행)', async () => {
        const db = makeDb([makeCharacter()], { modules: [{ id: 'm1', name: 'M', description: '', lorebook: [{ key: 'k', secondkey: '', insertorder: 0, comment: 'c', content: 'x', mode: 'normal', alwaysActive: false, selective: false }] }] })
        const t = createTestSession({ db })
        t.session.stores.selectedCharID.set(0)
        const registry = createActionRegistry({ logger: t.logger })
        registerCharConfigActions(registry, makeDeps(t))
        const original = t.session.dialog.alertModuleSelect
        t.session.dialog.alertModuleSelect = async () => 'm1'
        const result = registry.start(t.session, CHAR_CONFIG_ADVANCED_ACTION.applyModule, null, null)
        if (result.status === 'started') {
            await result.done
        }
        t.session.dialog.alertModuleSelect = original
        expect((db.characters[0] as character).globalLore.length).toBe(1)
    })

    it('convertToModule: 캐릭터를 모듈로 바꿔 modules 에 넣는다(원본 1276-1289행)', async () => {
        const { db, run } = setup([makeCharacter()])
        await run(CHAR_CONFIG_ADVANCED_ACTION.convertToModule)
        expect(db.modules.length).toBe(1)
        expect(db.modules[0].name).toBe('Alice')
    })

    it('share: TOS 에 동의하면 ShowRealmFrameStore 를 켠다(원본 741-751행)', async () => {
        const { t, run } = setup([makeCharacter()])
        t.session.dialog.alertTOS = async () => true
        await run(CHAR_CONFIG_SHARE_ACTION.share)
        expect(t.session.stores.ShowRealmFrameStore.get()).toBe('character')
    })

    it('exportCharacter: 취소하면 아무것도 내려받지 않는다(원본 759-761행)', async () => {
        const downloads: unknown[] = []
        const { t, run } = setup([makeCharacter()], { getFiles: () => ({ downloadFile: async (f) => { downloads.push(f) }, pickFiles: async () => [] }) })
        t.session.dialog.alertCardExport = async () => ({ type: 'cancel', type2: '' })
        await run(CHAR_CONFIG_SHARE_ACTION.exportCharacter)
        expect(downloads.length).toBe(0)
    })

    it('removeCharacter: 확인을 받으면 캐릭터를 휴지통으로 보낸다(원본 764-766행, removeChar 기본 type normal)', async () => {
        const { db, t, run } = setup([makeCharacter()])
        t.session.dialog.alertConfirm = async () => true
        await run(CHAR_CONFIG_SHARE_ACTION.removeCharacter)
        expect(db.characters[0].trashTime).toBeDefined()
    })

    it('setField: 허용 목록에 없는 경로는 거절한다(AGENTS.md 화면을 만드는 방식)', async () => {
        const { t, registry } = setup([makeCharacter()])
        const result = registry.start(t.session, CHAR_CONFIG_DISPLAY_ACTION.setField, { path: ['name'] }, 'x')
        expect(result.status).toBe('rejected')
    })

    it('setField: 허용된 경로는 값을 쓴다(원본 473행)', async () => {
        const { db, run } = setup([makeCharacter()])
        await run(CHAR_CONFIG_DISPLAY_ACTION.setField, { path: ['largePortrait'] }, true)
        expect((db.characters[0] as character).largePortrait).toBe(true)
    })

    it('open 은 touchesDatabase: true 로 선언된다(그룹은 기본값을 만들지 않는다)', async () => {
        const db = makeDb([makeGroup()])
        const t = createTestSession({ db })
        t.session.stores.selectedCharID.set(0)
        const registry = createCheckedActionRegistry(t)
        registerCharConfigActions(registry, makeDeps(t))
        const result = registry.start(t.session, CHAR_CONFIG_ACTION.open, null, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') {
            expect(result.touchesDatabase).toBe(true)
            await result.done
        }
    })

    it.each(['novelai', 'gptsovits', 'fishspeech', 'openai'])('open: %s 모드에서 기본값을 만들고 touchesDatabase: true 로 선언한다(원본 115-176행)', async (mode) => {
        const db = makeDb([makeCharacter({ ttsMode: mode })])
        const t = createTestSession({ db })
        t.session.stores.selectedCharID.set(0)
        const registry = createCheckedActionRegistry(t)
        registerCharConfigActions(registry, makeDeps(t))
        const result = registry.start(t.session, CHAR_CONFIG_ACTION.open, null, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') {
            expect(result.touchesDatabase).toBe(true)
            await result.done
        }
        const c = db.characters[0] as character
        if (mode === 'novelai') {
            expect(c.naittsConfig).toEqual({ customvoice: false, voice: 'Aini', version: 'v2' })
        } else if (mode === 'gptsovits') {
            expect(c.gptSoVitsConfig).toBeDefined()
        } else if (mode === 'fishspeech') {
            expect(c.fishSpeechConfig).toBeDefined()
        } else {
            expect(c.oaiTTSConfig).toEqual({ enabled: false, format: 'mp3' })
        }
    })

    it('setFirstMessage: 그룹에는 쓰지 않는다(원본 281-287행)', async () => {
        const { db, run } = setup([makeGroup({ firstMessage: 'old' })])
        await run(CHAR_CONFIG_ACTION.setFirstMessage, null, 'new')
        expect(db.characters[0].firstMessage).toBe('old')
    })

    it('setTtsMode: 그룹에는 쓰지 않는다(원본 769-778행)', async () => {
        const { db, run } = setup([makeGroup({ ttsMode: 'novelai' })])
        await run(CHAR_CONFIG_TTS_ACTION.setTtsMode, null, 'openai')
        expect(db.characters[0].ttsMode).toBe('novelai')
    })

    it('setTalkness: 그룹 구성원 배열 밖의 순번은 무시한다(원본 300-329행)', async () => {
        const { db, run } = setup([makeGroup({ characters: ['c1'], characterTalks: [0.5], characterActive: [true] })])
        await run(CHAR_CONFIG_ACTION.setTalkness, { index: 5, barIndex: 3 }, null)
        expect((db.characters[0] as groupChat).characterTalks).toEqual([0.5])
    })

    it('setCharacterActive: 그룹 구성원 배열 밖의 순번은 무시한다(원본 300-329행)', async () => {
        const { db, run } = setup([makeGroup({ characters: ['c1'], characterTalks: [0.5], characterActive: [true] })])
        await run(CHAR_CONFIG_ACTION.setCharacterActive, { index: 5 }, false)
        expect((db.characters[0] as groupChat).characterActive).toEqual([true])
    })

    it('selectCcAsset: ccAssets 가 없거나 순번이 밖이면 아무것도 하지 않는다(원본 428-438행)', async () => {
        const { db, run } = setup([makeCharacter({ ccAssets: undefined })])
        await run(CHAR_CONFIG_DISPLAY_ACTION.selectCcAsset, { index: 0 }, null)
        expect((db.characters[0] as character).image).toBe('')
    })

    it('removeAdditionalAsset: 지울 자리가 없으면 fmIndex 를 바꾸지 않는다(원본 653-660행)', async () => {
        const { db, run } = setup([makeCharacter({ additionalAssets: [], chats: [{ message: [], note: '', name: 'C', localLore: [], fmIndex: 2 }] })])
        await run(CHAR_CONFIG_DISPLAY_ACTION.removeAdditionalAsset, { index: 5 }, null)
        expect(db.characters[0].chats[0].fmIndex).toBe(2)
    })

    it('removeAlternateGreeting: 지울 자리가 없으면 fmIndex 를 바꾸지 않는다(원본 1205-1211행)', async () => {
        const { db, run } = setup([makeCharacter({ alternateGreetings: [], chats: [{ message: [], note: '', name: 'C', localLore: [], fmIndex: 2 }] })])
        await run(CHAR_CONFIG_ADVANCED_ACTION.removeAlternateGreeting, { index: 5 }, null)
        expect(db.characters[0].chats[0].fmIndex).toBe(2)
    })
})
