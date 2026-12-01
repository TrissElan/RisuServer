import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import type { ActionDef, ActionRegistry } from '../../session/actions'
import { createClock, createIds, createLogger, createTestSession } from '../../session/session.testkit'
import { PROMPT_FIELDS, promptFieldAction } from './Pages/Prompt'
import type { PromptFieldKey } from './Pages/Prompt'
import { registerSettingActions } from './index'
import type { SettingActionDeps } from './index'

// 설정 쪽(Bot 쪽)이 등록하는 이 컴포넌트 하나의 동작 넷. 원본 경로가 lib/Others 라서 lib/Setting 접두 검사에서 이 이름들만 예외로 둔다.
// 원본: reference/src/lib/Others/AllSeperateParameters.svelte (동작 이름은 AllSeperateParametersActions.ts 의 ALL_SEPARATE_PARAMETERS_ACTION)
const ALL_SEPARATE_PARAMETERS_NAMES = [
    'lib/Others/AllSeperateParameters.svelte#setField',
    'lib/Others/AllSeperateParameters.svelte#mount',
    'lib/Others/AllSeperateParameters.svelte#download',
    'lib/Others/AllSeperateParameters.svelte#upload',
]

// 설정 폴더의 동작 등록 함수 하나(registerSettingActions)가 모든 동작을 한 번씩 등록하는지 본다.
// 각 파일이 내보내는 *_ACTION 표(원본 핸들러 이름 → 동작 이름)를 실제로 불러와 등록된 이름과 견준다.
// vite 의 glob(타입 선언이 이 프로젝트에 없어 모양을 직접 적는다)
type GlobImport = (patterns: string[], options: { eager: true }) => Record<string, Record<string, unknown>>
const modules = (import.meta as unknown as { glob: GlobImport }).glob(['./**/*.ts', '!./**/*.test.ts', '!./**/*.testkit.ts'], { eager: true })

function declared(): Map<string, string> {
    const names = new Map<string, string>()
    for (const [file, exports] of Object.entries(modules)) {
        for (const [key, value] of Object.entries(exports)) {
            if (!key.endsWith('_ACTION') || typeof value !== 'object' || value === null) {
                continue
            }
            for (const [handler, name] of Object.entries(value)) {
                if (typeof name === 'string') {
                    names.set(name, `${file} ${key}.${handler}`)
                }
            }
        }
    }
    return names
}

function unused(): never {
    throw new Error('이 시험에서는 부르지 않는 바깥 일이다')
}

function makeDeps(): SettingActionDeps {
    return {
        logger: createLogger(),
        getDatabase: unused,
        getLanguage: unused,
        getModelInfo: unused,
        getEnv: unused,
        clock: createClock(),
        ids: createIds(),
        assets: { saveAsset: unused, readImage: unused } as never,
        image: { encodeJpeg: unused, reencodeImage: unused, solidColorPng: unused } as never,
        sleep: unused,
        remote: { openrouter: {}, nanoGPT: {}, ollama: {} } as never,
        getHttp: unused,
        getTokenCounters: unused,
        presetTemplate: {} as never,
        backup: { localBackupDeps: unused, openBackupSink: unused, pickBackupSource: unused, loadInternalBackup: unused, cleanColdStorage: unused },
        browser: { applyColorScheme: unused, notificationPermission: { query: unused, request: unused } },
        getFetchLogs: unused,
        protocolOf: unused,
        module: { cardImport: unused, cardExport: unused, importMcpModule: unused },
        plugins: { importPluginFile: unused, checkPluginUpdate: unused, updatePlugin: unused, loadPlugins: unused, hotReloadPluginFiles: unused } as never,
    }
}

// 등록 횟수를 세는 registry. 겹치면 진짜 registry 가 던진다.
function countingRegistry(): { registry: ActionRegistry, counts: Map<string, number>, defs: Map<string, ActionDef<any, any>> } {
    const inner = createActionRegistry({ logger: createLogger() })
    const counts = new Map<string, number>()
    const defs = new Map<string, ActionDef<any, any>>()
    const registry: ActionRegistry = {
        ...inner,
        register(def) {
            counts.set(def.name, (counts.get(def.name) ?? 0) + 1)
            defs.set(def.name, def)
            inner.register(def)
        },
    }
    return { registry, counts, defs }
}

describe('registerSettingActions', () => {
    const { registry, counts, defs } = countingRegistry()
    const handle = registerSettingActions(registry, makeDeps())

    it('모든 동작이 한 번씩만 등록된다(겹치면 registry 가 던진다)', () => {
        expect(counts.size).toBeGreaterThan(200)
        for (const [name, count] of counts) {
            expect(count, name).toBe(1)
        }
        expect(registry.names().length).toBe(counts.size)
    })

    it('각 파일이 내보내는 *_ACTION 의 이름이 모두 등록돼 있다', () => {
        const all = declared()
        expect(all.size).toBeGreaterThan(200)
        const missing = [...all].filter(([name]) => !counts.has(name)).map(([name, from]) => `${name} (${from})`)
        expect(missing).toEqual([])
    })

    it('*_ACTION 에 없는 이름은 프롬프트 쪽 설정 칸 동작(칸마다 이름을 만든다)뿐이다', () => {
        const all = declared()
        const extra = [...counts.keys()].filter((name) => !all.has(name)).sort()
        const promptFields = (Object.keys(PROMPT_FIELDS) as PromptFieldKey[]).map(promptFieldAction)
        expect(extra).toEqual([...promptFields, ...ALL_SEPARATE_PARAMETERS_NAMES].sort())
    })

    it('등록된 이름은 모두 설정 폴더의 원본 경로(lib/Setting 아래, Wrappers 포함)로 시작한다. 그 밖의 폴더 이름을 가로채지 않는다(예외는 이름이 정확히 같은 AllSeperateParameters 넷뿐이다)', () => {
        const stray = [...counts.keys()].filter((name) => !name.startsWith('lib/Setting/') && !ALL_SEPARATE_PARAMETERS_NAMES.includes(name))
        expect(stray).toEqual([])
    })

    it('설정의 쪽마다 동작을 가진다(모든 폴더가 연결돼 있다)', () => {
        const prefixes = [
            'lib/Setting/Settings.svelte#',
            'lib/Setting/botpreset.svelte#',
            'lib/Setting/lorepreset.svelte#',
            'lib/Setting/listedPersona.svelte#',
            'lib/Setting/Wrappers/SettingCheck.svelte#',
            'lib/Setting/Wrappers/SettingButton.svelte#',
            'lib/Setting/Pages/BotSettings.svelte#',
            'lib/Setting/Pages/OpenrouterSettings.svelte#',
            'lib/Setting/Pages/OobaSettings.svelte#',
            'lib/Setting/Pages/OtherBotSettings.svelte#',
            'lib/Setting/Pages/PromptSettings.svelte#',
            'lib/Setting/Pages/PersonaSettings.svelte#',
            'lib/Setting/Pages/UserSettings.svelte#',
            'lib/Setting/Pages/DisplaySettings.svelte#',
            'lib/Setting/Pages/CustomGUISettingMenu.svelte#',
            'lib/Setting/Pages/Display/ColorSchemeSelect.svelte#',
            'lib/Setting/Pages/Language/TranslatorPresetSettings.svelte#',
            'lib/Setting/Pages/Advanced/CustomModelsSettings.svelte#',
            'lib/Setting/Pages/HotkeySettings.svelte#',
            'lib/Setting/Pages/GlobalRegex.svelte#',
            'lib/Setting/Pages/GlobalLoreBookSettings.svelte#',
            'lib/Setting/Pages/Module/ModuleSettings.svelte#',
            'lib/Setting/Pages/Module/ModuleMenu.svelte#',
            'lib/Setting/Pages/Module/ModuleChatMenu.svelte#',
            'lib/Setting/Pages/PluginSettings.svelte#',
        ]
        const names = [...counts.keys()]
        for (const prefix of prefixes) {
            expect(names.some((name) => name.startsWith(prefix)), prefix).toBe(true)
        }
    })

    it('쪽 안의 입력 칸 동작은 DB 를 고치는 것으로 등록돼 있다(밝히지 않으면 고치는 것으로 본다)', () => {
        const touches = [...defs.values()].filter((def) => def.touchesDatabase !== false).length
        expect(touches).toBeGreaterThan(100)
    })

    it('돌려주는 묶음: 쪽이 열릴 때 부르는 함수와 세션에 붙이는 함수', () => {
        expect(typeof handle.bot.open).toBe('function')
        expect(typeof handle.otherBot.open).toBe('function')
        expect(typeof handle.otherBot.refreshMaxMemoryRatio).toBe('function')
        expect(typeof handle.attachEffects).toBe('function')
    })

    it('attachEffects: 설정 창이 열리면 처음 쪽이 정해지고, 돌려준 함수로 떼면 더는 정하지 않는다', async () => {
        const t = createTestSession({ client: { screenWidth: 1280, screenHeight: 800, language: 'en', timeZone: 'UTC' } })
        const local = countingRegistry()
        const deps = { ...makeDeps(), logger: t.logger, getDatabase: () => t.db }
        const setting = registerSettingActions(local.registry, deps)
        const off = setting.attachEffects(t.session)
        t.session.stores.SettingsMenuIndex.set(-1)
        t.session.stores.settingsOpen.set(true)
        expect(t.session.stores.SettingsMenuIndex.get()).toBe(16)
        t.session.stores.settingsOpen.set(false)
        off()
        t.session.stores.SettingsMenuIndex.set(-1)
        t.session.stores.settingsOpen.set(true)
        expect(t.session.stores.SettingsMenuIndex.get()).toBe(-1)
    })

    it('같은 registry 에 두 번 등록하면 겹친다고 던진다', () => {
        expect(() => registerSettingActions(registry, makeDeps())).toThrow('이미 등록된 동작이다')
    })
})
