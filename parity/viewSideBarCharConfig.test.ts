// 화면의 원본 교차 확인: CharConfig(reference/src/lib/SideBars/CharConfig.svelte).
// 원본 svelte 컴포넌트를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과 src/view/SideBars/CharConfig 가 같은 상태로 만든 HTML 을 견준다.
// - 상태는 원본 스토어(src/ts/stores.svelte)와 DB 에 값만 넣고, 이쪽은 세션 스토어와 DB 에 같은 값을 넣는다.
// - 원본의 $effect.pre 들(licensed·TTS 기본값·음성 목록 받기)은 이쪽의 open 동작이 한다. 그래서 이쪽은 그리기 전에 open 을 부른다.
// - 음성 목록은 원본이 그리면서 fetch 로 받는다. parity 의 fetch 는 바깥 주소에 404 를 주므로 원본은 실패 쪽을 그린다.
//   이쪽은 open 동작이 받은 칸(실패)을 그린다. 그래서 두 쪽이 같은 실패 모습이 된다.
// - getFishSpeechModels 는 원본처럼 fetch 실패 뒤 빈 목록을 그린다. parity 에서는 그 빈 목록을 받는 쪽으로 견준다(원본 198-223, 1038-1056행).
// - 제외하는 기능(VITS 선택지·구역, HypaV2·SupaMemory)은 사례로 두지 않는다(AGENTS.md 제외하는 기능).
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CharConfig } from '../src/view/SideBars/CharConfig'
import { CHAR_CONFIG_ACTION, registerCharConfigActions } from '../src/app/actions/SideBars/CharConfig'
import type { CharConfigActionDeps } from '../src/app/actions/SideBars/CharConfig'
import { CHAR_CONFIG_DISPLAY_ACTION } from '../src/app/actions/SideBars/CharConfig/characterDisplayActions'
import { CHAR_CONFIG_TTS_ACTION } from '../src/app/actions/SideBars/CharConfig/ttsActions'
import { CHECK_INPUT_ACTION, registerCheckInputActions } from '../src/app/actions/UI/GUI/CheckInputActions'
import { createActionRegistry } from '../src/app/session/actions'
import { languageFor } from '../src/shared/lang'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { tokenizerFetch } from './helpers/tokenizerLibs'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
let previousFetch: typeof globalThis.fetch

// 원본 getElevenTTSVoices 가 받는 응답(voices). 이쪽 getElevenTTSVoices 도 같은 목록을 돌려준다.
const ELEVEN_VOICES = [{ voice_id: 'v1', name: 'Voice 1' }, { voice_id: 'v2', name: 'Voice 2' }]

// 원본 getFishSpeechModels 가 받는 응답(items). 목록이 있는 사례에서만 채운다. 비어 있으면 fetch 는 404 를 준다(위 머리 주석).
let fishServed: { _id: string, title: string, description: string }[] = []
const FISH_URL = 'https://api.fish.audio/model?self=true'

// 원본 tokenizeAccurate 가 Gemma 토크나이저를 받아 오는 fetch('/token/...') 를 reference/public/token 에서 준다.
beforeAll(async () => {
    previousFetch = globalThis.fetch
    // 원본이 그리면서 fetch 하는 두 주소에만 성공 응답을 준다. 나머지는 tokenizerFetch 로 넘긴다.
    vi.stubGlobal('fetch', async (input: unknown, init?: unknown) => {
        const url = typeof input === 'string' ? input : String((input as { url?: unknown } | null)?.url ?? input)
        if (url.endsWith('/speakers')) {
            return new Response(JSON.stringify([{ name: 'Speaker', styles: [{ name: 'Style', id: 1 }] }]), { status: 200 })
        }
        if (url === 'https://api.elevenlabs.io/v1/voices') {
            return new Response(JSON.stringify({ voices: ELEVEN_VOICES }), { status: 200 })
        }
        if (url === FISH_URL && fishServed.length > 0) {
            return new Response(JSON.stringify({ items: fishServed }), { status: 200 })
        }
        return tokenizerFetch(input, init)
    })
    // 원본 LoreBookList·RegexList 가 쓰는 SortableJS(설치돼 있지 않다)를 빈 대역으로 바꾼다.
    class FakeSortable {
        constructor() {}
        destroy(): void {}
        static create(): { destroy: () => void } {
            return { destroy: () => {} }
        }
    }
    vi.doMock('sortablejs/modular/sortable.core.esm.js', () => ({ default: FakeSortable }))
    vi.doMock('sortablejs', () => ({ default: FakeSortable }))
    // 원본 getFileSrc 가 에셋 저장소를 기다리지 않게 가짜 저장소를 넣는다.
    await installOriginalAssetStore(new MemoryAssetStore())
    // 원본 CharConfig 의 {#if !speechSynthesis} 는 전역이 아예 없으면 ReferenceError 를 낸다. happy-dom 에는 없다.
    ;(globalThis as unknown as Record<string, unknown>).speechSynthesis = undefined
    // TriggerList 의 {#await loadTriggerV1List()} 가 처음 그릴 때 바로 풀리도록 미리 불러 둔다.
    await loadOriginalComponent('lib/SideBars/Scripts/TriggerV1List.svelte')
})
afterAll(() => {
    vi.stubGlobal('fetch', previousFetch)
})

afterEach(async () => {
    mounted?.destroy()
    mounted = null
    const s = await import('src/ts/stores.svelte')
    s.MobileGUI.set(false)
    s.CharConfigSubMenu.set(0)
})

function chat(extra: Record<string, unknown> = {}) {
    return { message: [], note: '', name: 'Chat 1', localLore: [], bindedPersona: '', useLocallySetGlobalVariables: false, GLGlobalVariables: {}, scriptstate: {}, ...extra }
}

function char(extra: Record<string, unknown> = {}) {
    return {
        type: 'character',
        name: 'Alice',
        image: '',
        firstMessage: 'Hello',
        desc: 'A test character',
        chats: [chat()],
        chatPage: 0,
        chaId: 'id-1',
        lastInteraction: 0,
        globalLore: [],
        supaMemory: false,
        customModuleToggle: '',
        emotionImages: [],
        bias: [],
        alternateGreetings: [],
        customscript: [],
        triggerscript: [],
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
        nickname: '',
        // 원본 CheckInput 의 $bindable check 는 그릴 때 false 를 부모에 되쓴다. 이쪽 CheckInput 은 바뀔 때만 쓴다.
        // 두 쪽이 같은 값에서 시작하게 false 로 둔다(DB 비교가 이 차이에 걸리지 않게).
        ttsReadOnlyQuoted: false,
        ...extra,
    }
}

function group(extra: Record<string, unknown> = {}) {
    return {
        type: 'group',
        name: 'Group',
        image: '',
        firstMessage: '',
        chats: [chat()],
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
        ...extra,
    }
}

const base = {
    customPromptTemplateToggle: '',
    globalChatVariables: {},
    jailbreak: '',
    jailbreakToggle: false,
    hypaV3: false,
    hypaV3Presets: [],
    hypaV3PresetId: 0,
    modules: [],
    enabledModules: [],
    moduleIntergration: '',
    personas: [],
    customSidebarItems: [],
    username: 'User',
    showUnrecommended: false,
    useAdditionalAssetsPreview: false,
    newImageHandlingBeta: false,
    hideApiKey: false,
    // 원본 tokenizeAccurate 가 Gemma 토크나이저를 받아 오지 않게 tiktoken 을 쓴다(토큰 수는 두 쪽이 같은 함수로 센다).
    aiModel: 'openrouter',
    customTokenizer: 'tik',
    useTokenizerCaching: false,
    // 원본 getVOICEVOXVoices 의 fetch 주소를 '/speakers' 로 만든다(위 fetch 대역이 그 주소에 화자 목록을 준다).
    voicevoxUrl: '',
}

interface Env {
    db: Record<string, unknown>
    charId: number
    submenu: number
    mobile: boolean
    viewSubMenu?: number
    // 이 사례의 화면에 원본 <style> 의 범위 class(svelte-e3uo6t)가 붙어야 하면 참.
    expectScope?: boolean
}

function makeDeps(t: Awaited<ReturnType<typeof createProjectView>>): CharConfigActionDeps {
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
            now: () => NOW,
            timeZone: () => 'Asia/Seoul',
        }),
        getFiles: () => ({
            downloadFile: async () => {},
            pickFiles: async () => [],
        }),
        // 원본은 그리면서 fetch 로 받는다. Web Speech 는 happy-dom 에 speechSynthesis 가 없어 실패 칸을 그린다.
        getWebSpeechTTSVoices: async () => { throw new Error('no voices') },
        // 원본 getElevenTTSVoices 의 fetch 응답(voices)과 같은 목록.
        getElevenTTSVoices: async () => ELEVEN_VOICES,
        // 원본 getVOICEVOXVoices 와 같은 목록(첫 항목 None 은 list 가 null).
        getVOICEVOXVoices: async () => [{ name: 'None', list: null }, { name: 'Speaker', list: JSON.stringify([{ name: 'Style', id: '1' }]) }],
        // 원본 getFishSpeechModels 가 받는 items 와 같은 목록을 돌려준다(목록이 없으면 빈 목록, 원본 catch 의 fishSpeechModels = []).
        getFishSpeechModels: async () => fishServed,
        requestFullEncoderReload: () => {},
    }
}

async function runCase(env: Env): Promise<void> {
    const originalDb = await prepareOriginalDb(env.db)
    const s = await import('src/ts/stores.svelte')
    s.selectedCharID.set(env.charId)
    s.MobileGUI.set(env.mobile)
    s.CharConfigSubMenu.set(env.submenu)
    const modulesMod = await import('src/ts/process/modules')
    modulesMod.refreshModules()

    const Original = await loadOriginalComponent('lib/SideBars/CharConfig.svelte')
    mounted = await mountOriginal(Original, {})
    try {
        // TriggerList 의 {#await loadTriggerV1List()} 같은 비동기 자식이 끝나기를 한 번 더 기다린다.
        await mounted.settle()
        // 원본의 viewSubMenu 는 컴포넌트 안의 $state(0) 이다. 안쪽 탭을 눌러 같은 쪽을 그리게 한다.
        if (env.viewSubMenu !== undefined && env.viewSubMenu !== 0) {
            const label = env.viewSubMenu === 1 ? 'Additional Character Screen' : 'Additional Assets'
            const target = Array.from(mounted.host.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(label))
            if (target) {
                target.click()
                await mounted.settle()
            }
        }
        const t = await createProjectView({ db: originalDb, now: NOW })
        t.session.stores.selectedCharID.set(env.charId)
        t.session.stores.MobileGUI.set(env.mobile)
        t.session.stores.CharConfigSubMenu.set(env.submenu)
        if (env.viewSubMenu !== undefined) {
            t.session.local.store('lib/SideBars/CharConfig.svelte', 'viewSubMenu', () => 0).set(env.viewSubMenu)
        }
        const registry = createActionRegistry({ logger: t.logger })
        registerCharConfigActions(registry, makeDeps(t))
        registerCheckInputActions(registry, { logger: t.logger })
        const opened = registry.start(t.session, CHAR_CONFIG_ACTION.open, null, null)
        if (opened.status === 'started') {
            await opened.done
        }
        // VITS 선택지·구역은 AGENTS.md '제외하는 기능'이라 이쪽이 그리지 않는다. 원본 DOM 에서 그 선택지만 빼고 견준다(단위 시험이 뺀 것을 확인한다).
        if (env.submenu === 5) {
            mounted.host.querySelector('option[value="vits"]')?.remove()
        }
        const rendered = (await CharConfig({}, t.ctx)).html
        expect(formatDiffs(diffMounted(mounted.host, rendered)), `원본\n${mounted.html()}\n이쪽\n${rendered}`).toBe('')
        if (env.expectScope) {
            expect(rendered).toContain('svelte-e3uo6t')
        }
    } finally {
        mounted.destroy()
        mounted = null
    }
}

// 조작 뒤의 모습을 견준다. 원본과 이쪽이 서로 다른 DB 객체를 쓰고(한쪽 변경이 다른 쪽에 섞이지 않게), 조작 뒤 HTML 과 DB 를 함께 견준다.
async function runActionCase(
    env: Env,
    act: (original: MountedOriginal, project: { t: Awaited<ReturnType<typeof createProjectView>>, registry: ReturnType<typeof createActionRegistry> }) => Promise<void>,
): Promise<void> {
    const originalDb = await prepareOriginalDb(env.db)
    const projectDb = JSON.parse(JSON.stringify(originalDb)) as typeof originalDb
    const s = await import('src/ts/stores.svelte')
    s.selectedCharID.set(env.charId)
    s.MobileGUI.set(env.mobile)
    s.CharConfigSubMenu.set(env.submenu)
    const modulesMod = await import('src/ts/process/modules')
    modulesMod.refreshModules()

    const Original = await loadOriginalComponent('lib/SideBars/CharConfig.svelte')
    mounted = await mountOriginal(Original, {})
    try {
        await mounted.settle()
        if (env.viewSubMenu !== undefined && env.viewSubMenu !== 0) {
            const label = env.viewSubMenu === 1 ? 'Additional Character Screen' : 'Additional Assets'
            const target = Array.from(mounted.host.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(label))
            if (target) {
                target.click()
                await mounted.settle()
            }
        }
        const t = await createProjectView({ db: projectDb, now: NOW })
        t.session.stores.selectedCharID.set(env.charId)
        t.session.stores.MobileGUI.set(env.mobile)
        t.session.stores.CharConfigSubMenu.set(env.submenu)
        if (env.viewSubMenu !== undefined) {
            t.session.local.store('lib/SideBars/CharConfig.svelte', 'viewSubMenu', () => 0).set(env.viewSubMenu)
        }
        const registry = createActionRegistry({ logger: t.logger })
        registerCharConfigActions(registry, makeDeps(t))
        registerCheckInputActions(registry, { logger: t.logger })
        const opened = registry.start(t.session, CHAR_CONFIG_ACTION.open, null, null)
        if (opened.status === 'started') {
            await opened.done
        }
        if (env.submenu === 5) {
            mounted.host.querySelector('option[value="vits"]')?.remove()
        }
        await act(mounted, { t, registry })
        await mounted.settle()
        const rendered = (await CharConfig({}, t.ctx)).html
        expect(formatDiffs(diffMounted(mounted.host, rendered)), `원본\n${mounted.html()}\n이쪽\n${rendered}`).toBe('')
        expect(JSON.parse(JSON.stringify(projectDb))).toEqual(JSON.parse(JSON.stringify(originalDb)))
    } finally {
        mounted.destroy()
        mounted = null
    }
}

describe('CharConfig: 원본과 같다', () => {
    it('SubMenu 0 캐릭터(원본 280-359행)', async () => {
        await runCase({ db: { ...base, characters: [char()] }, charId: 0, submenu: 0, mobile: false })
    })

    it('SubMenu 0 그룹(원본 290-340행)', async () => {
        await runCase({ db: { ...base, characters: [group()] }, charId: 0, submenu: 0, mobile: false, expectScope: true })
    })

    it('SubMenu 1 캐릭터 아이콘(원본 388-482행)', async () => {
        await runCase({ db: { ...base, characters: [char()] }, charId: 0, submenu: 1, mobile: false, viewSubMenu: 0 })
    })

    it('SubMenu 1 그룹 아이콘(원본 390-396, 477-481행)', async () => {
        await runCase({ db: { ...base, characters: [group()] }, charId: 0, submenu: 1, mobile: false, viewSubMenu: 0 })
    })

    it('SubMenu 1 감정 화면(원본 507-575행)', async () => {
        await runCase({ db: { ...base, characters: [char({ viewScreen: 'emotion', emotionImages: [['happy', 'img1']] })] }, charId: 0, submenu: 1, mobile: false, viewSubMenu: 1, expectScope: true })
    })

    it('SubMenu 1 이미지 생성 화면(원본 576-592행)', async () => {
        await runCase({ db: { ...base, characters: [char({ viewScreen: 'imggen', newGenData: { prompt: 'p', negative: 'n', instructions: 'i', emotionInstructions: '' } })] }, charId: 0, submenu: 1, mobile: false, viewSubMenu: 1 })
    })

    it('SubMenu 1 추가 에셋(원본 593-687행)', async () => {
        await runCase({ db: { ...base, characters: [char({ additionalAssets: [['a.png', 'asset1', 'png']] })] }, charId: 0, submenu: 1, mobile: false, viewSubMenu: 2, expectScope: true })
    })

    it('SubMenu 2 캐릭터(원본 1074-1289행)', async () => {
        await runCase({ db: { ...base, characters: [char()] }, charId: 0, submenu: 2, mobile: false, expectScope: true })
    })

    it('SubMenu 2 그룹(원본 1290-1300행)', async () => {
        await runCase({ db: { ...base, characters: [group()] }, charId: 0, submenu: 2, mobile: false })
    })

    it('SubMenu 3 로어북(원본 688-692행)', async () => {
        await runCase({ db: { ...base, characters: [char()] }, charId: 0, submenu: 3, mobile: false })
    })

    it('SubMenu 4 스크립트(원본 693-735행)', async () => {
        await runCase({ db: { ...base, characters: [char()] }, charId: 0, submenu: 4, mobile: false })
    })

    it('SubMenu 5 TTS 꺼짐(원본 768-789행)', async () => {
        await runCase({ db: { ...base, characters: [char({ ttsMode: '' })] }, charId: 0, submenu: 5, mobile: false })
    })

    it('SubMenu 5 NovelAI(원본 847-871행)', async () => {
        await runCase({ db: { ...base, characters: [char({ ttsMode: 'novelai' })] }, charId: 0, submenu: 5, mobile: false })
    })

    it('SubMenu 5 OpenAI(원본 872-916행)', async () => {
        await runCase({ db: { ...base, characters: [char({ ttsMode: 'openai' })] }, charId: 0, submenu: 5, mobile: false })
    })

    it('SubMenu 5 GPT-SoVITS(원본 935-1037행)', async () => {
        await runCase({ db: { ...base, characters: [char({ ttsMode: 'gptsovits' })] }, charId: 0, submenu: 5, mobile: false })
    })

    it('SubMenu 5 Huggingface(원본 917-922행)', async () => {
        await runCase({ db: { ...base, characters: [char({ ttsMode: 'huggingface', hfTTS: { model: '', language: '' } })] }, charId: 0, submenu: 5, mobile: false })
    })

    it('SubMenu 5 Web Speech(원본 792-806행)', async () => {
        await runCase({ db: { ...base, characters: [char({ ttsMode: 'webspeech' })] }, charId: 0, submenu: 5, mobile: false })
    })

    it('SubMenu 5 ElevenLabs(원본 807-817행)', async () => {
        // 원본 getElevenTTSVoices 의 fetch 응답과 이쪽 목록이 같아, 목록을 받은 뒤 HTML 과 DB 를 함께 견준다.
        await runActionCase({ db: { ...base, characters: [char({ ttsMode: 'elevenlab' })] }, charId: 0, submenu: 5, mobile: false }, async () => {})
    })

    it('SubMenu 5 VOICEVOX(원본 818-846행)', async () => {
        await runCase({ db: { ...base, characters: [char({ ttsMode: 'VOICEVOX', voicevoxConfig: { speaker: '', SPEED_SCALE: 1, PITCH_SCALE: 0, VOLUME_SCALE: 1, INTONATION_SCALE: 1 } })] }, charId: 0, submenu: 5, mobile: false })
    })

    it('SubMenu 6 공유(원본 736-767행)', async () => {
        await runCase({ db: { ...base, characters: [char()] }, charId: 0, submenu: 6, mobile: false })
    })

    it('MobileGUI 이면 탭 바가 없다(원본 249행)', async () => {
        await runCase({ db: { ...base, characters: [char()] }, charId: 0, submenu: 0, mobile: true })
    })

    it('private 캐릭터: 탭 바 없이 private 차단 글만 그린다(원본 249, 360-364행)', async () => {
        await runCase({ db: { ...base, characters: [char({ license: 'private' })] }, charId: 0, submenu: 0, mobile: false })
    })

    it('조작: inlay CheckInput 를 켜면 additionalAssets 가 생기고 newGenData 가 만들어진다(원본 564-574행)', async () => {
        await runActionCase(
            { db: { ...base, characters: [char({ viewScreen: 'emotion', inlayViewScreen: false })] }, charId: 0, submenu: 1, mobile: false, viewSubMenu: 1 },
            async (original, { t, registry }) => {
                const checkbox = Array.from(original.host.querySelectorAll('input[type="checkbox"]')).find((el) => el.getAttribute('alt') === 'Inlay Screen')
                expect(checkbox).toBeTruthy()
                ;(checkbox as HTMLInputElement).click()
                await original.settle()
                const result = registry.start(t.session, CHECK_INPUT_ACTION.change, {
                    bind: { name: CHAR_CONFIG_DISPLAY_ACTION.setField, args: { path: ['inlayViewScreen'] } },
                    onChange: { name: CHAR_CONFIG_DISPLAY_ACTION.afterInlayViewScreenChange, args: { mode: 'emotion' } },
                }, true)
                if (result.status === 'started') {
                    await result.done
                }
            },
        )
    })

    it('조작: VOICEVOX None 을 고르면 speaker 가 null 이 되고 Style 칸이 사라진다(원본 818-826행)', async () => {
        await runActionCase(
            { db: { ...base, characters: [char({ ttsMode: 'VOICEVOX', voicevoxConfig: { speaker: '', SPEED_SCALE: 1, PITCH_SCALE: 0, VOLUME_SCALE: 1, INTONATION_SCALE: 1 } })] }, charId: 0, submenu: 5, mobile: false },
            async (original, { t, registry }) => {
                const selects = Array.from(original.host.querySelectorAll('select'))
                const speakerSelect = selects.find((sel) => Array.from(sel.querySelectorAll('option')).some((o) => o.textContent === 'None'))
                expect(speakerSelect).toBeTruthy()
                const noneOpt = Array.from(speakerSelect!.querySelectorAll('option')).find((o) => o.textContent === 'None')!
                speakerSelect!.value = noneOpt.value
                speakerSelect!.dispatchEvent(new Event('change', { bubbles: true }))
                await original.settle()
                const result = registry.start(t.session, CHAR_CONFIG_TTS_ACTION.setVoicevoxSpeaker, null, '')
                if (result.status === 'started') {
                    await result.done
                }
            },
        )
    })

    it('조작: VOICEVOX 목록을 받은 뒤 화자 칸과 Style 칸이 원본과 같다(원본 818-826행)', async () => {
        await runActionCase(
            { db: { ...base, characters: [char({ ttsMode: 'VOICEVOX', voicevoxConfig: { speaker: '', SPEED_SCALE: 1, PITCH_SCALE: 0, VOLUME_SCALE: 1, INTONATION_SCALE: 1 } })] }, charId: 0, submenu: 5, mobile: false },
            async () => {},
        )
    })

    // 원본 getFishSpeechModels 가 items 를 받아 둘 이상의 선택지를 그린다(원본 198-223, 1038-1056행). 선택된 모델(m2)이 select 에 표시된다.
    it('SubMenu 5 fish-speech: 목록이 둘 이상이면 원본과 같은 선택지를 그린다(원본 198-223, 1038-1056행)', async () => {
        fishServed = [{ _id: 'm1', title: 'Model One', description: 'first desc' }, { _id: 'm2', title: 'Model Two', description: 'second desc' }]
        try {
            await runActionCase(
                { db: { ...base, characters: [char({ ttsMode: 'fishspeech', fishSpeechConfig: { model: { _id: 'm2', title: '', description: '' }, chunk_length: 200, normalize: false } })] }, charId: 0, submenu: 5, mobile: false },
                async () => {},
            )
        } finally {
            fishServed = []
        }
    })

    // 원본 getFishSpeechModels 는 parity 의 fetch 가 404 를 줘서 실패하고 빈 목록을 그린다(원본 198-223, 1038-1056행). 이쪽도 같은 빈 목록을 받는다.
    it('SubMenu 5 fish-speech: 목록이 빈 채로 받아져 모델 칸이 원본과 같다(원본 198-223, 1038-1056행)', async () => {
        await runActionCase(
            { db: { ...base, characters: [char({ ttsMode: 'fishspeech', fishSpeechConfig: { model: { _id: '', title: '', description: '' }, chunk_length: 200, normalize: false } })] }, charId: 0, submenu: 5, mobile: false },
            async () => {},
        )
    })
})
