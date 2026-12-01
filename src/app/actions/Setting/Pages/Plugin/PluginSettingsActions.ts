// 플러그인 설정 쪽(원본 reference/src/lib/Setting/Pages/PluginSettings.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작 (index 는 DB.plugins 의 번호, name 은 그 플러그인의 이름이다. 둘이 어긋나면 화면과 어긋난 채 눌린 단추라 무시한다)
//   플러그인 줄 div onclick (showParams 에 번호 넣고 빼기. 35-42행)               → toggleParams (인자 index)
//   경고 단추 onclick (alertMd(language.pluginV2Warning). 54-56행)                → showV2Warning
//   업데이트 단추 onclick (확인창 뒤 updatePlugin(plugin). 80-90행)                → update (인자 index, name)
//   켜기·끄기 단추 onclick (enabled 뒤집기, loadPlugins(). 99-104행)               → togglePower (인자 index, name)
//   지우기 단추 onclick (확인창 뒤 지우고 loadPlugins(). 116-130행)                 → remove (인자 index, name)
//   선택 인자 SelectInput bind:value (164-173행)                                   → setArgSelect (인자 index, name, arg)
//   글 인자 TextInput·TextAreaInput bind:value (177-203행)                         → setArgText
//   글 인자의 라디오 CheckInput onChange (185-195행)                                → setArgTextRadio (인자 option)
//   정수 인자의 체크 CheckInput onChange (206-215행)                                → setArgCheckbox
//   정수 인자의 라디오 CheckInput onChange (218-228행)                              → setArgIntRadio (인자 option)
//   정수 인자 NumberInput bind:value (230-235행)                                    → setArgNumber
//   '+' 단추 onclick (importPlugin(). 246-248행)                                    → importPlugin
//   코드 단추 onclick (alertSelect 로 핫 리로드와 템플릿을 고른다. 255-272행)         → pluginTools
//
// 브라우저가 보낸 인자 이름(arg)은 믿지 않는다. 그 플러그인이 선언한 인자(arguments)이고 'hidden_' 로 시작하지 않으며 종류가 맞을 때만 realArg 를 고친다.
//
// 업데이트 확인(원본 78-95행의 {#await checkPluginUpdate(plugin)})은 화면을 그리면서 바깥으로 요청을 보낼 수 없어 효과로 옮겼다(attachEffects).
// 설정 창이 열려 이 쪽이 골라지는 때, 그리고 플러그인을 가져오거나 갱신하거나 지운 뒤에 updateURL 이 있는 플러그인마다 checkPluginUpdate 를 불러 결과를 지역 상태(updates)에 둔다.
// 요청은 원본과 같다: updateURL 로 Range: bytes=0-512 를 단 GET(src/engine/plugin/manifest/updatePlugin.ts).
// 코드 단추의 '템플릿 내려받기'(1번)는 원본이 <a href="/plugin_start.7z" download> 를 만들어 body 에 붙이기만 하고 누르지 않아 아무 일도 일어나지 않는다. 같게 아무것도 하지 않는다.
import type { Database } from '../../../../../domain/database'
import type { RisuPlugin } from '../../../../../domain/plugin'
import type { PluginHost } from '../../../../../engine/plugin'
import type { Logger } from '../../../../../ports/logger'
import type { LanguageTable } from '../../../../../shared/lang'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { LocalStateAccess } from '../../../../session/localState'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import { isRecord, parseBoolean, parseNone, parseText } from '../../../core/args'

export const PLUGIN_SETTINGS = 'lib/Setting/Pages/PluginSettings.svelte'

export const PLUGIN_SETTINGS_ACTION = {
    toggleParams: `${PLUGIN_SETTINGS}#toggleParams`,
    showV2Warning: `${PLUGIN_SETTINGS}#showV2Warning`,
    update: `${PLUGIN_SETTINGS}#update`,
    togglePower: `${PLUGIN_SETTINGS}#togglePower`,
    remove: `${PLUGIN_SETTINGS}#remove`,
    setArgSelect: `${PLUGIN_SETTINGS}#setArgSelect`,
    setArgText: `${PLUGIN_SETTINGS}#setArgText`,
    setArgTextRadio: `${PLUGIN_SETTINGS}#setArgTextRadio`,
    setArgCheckbox: `${PLUGIN_SETTINGS}#setArgCheckbox`,
    setArgIntRadio: `${PLUGIN_SETTINGS}#setArgIntRadio`,
    setArgNumber: `${PLUGIN_SETTINGS}#setArgNumber`,
    importPlugin: `${PLUGIN_SETTINGS}#importPlugin`,
    pluginTools: `${PLUGIN_SETTINGS}#pluginTools`,
} as const

export interface PluginUpdateEntry {
    version: string
    updateURL: string
}

// 원본 PluginSettings.svelte:17 의 $state showParams 와, 업데이트 확인의 결과(위 머리 주석)
export function pluginSettingsLocalState(local: LocalStateAccess) {
    return {
        showParams: local.reactive(PLUGIN_SETTINGS, 'showParams', () => ({ indexes: [] as number[] })),
        // 플러그인 이름 -> 새 판 정보. 새 판이 없거나 확인하지 못했으면 null. 아직 확인하지 않았으면 키가 없다.
        updates: local.reactive(PLUGIN_SETTINGS, 'updates', () => ({ byName: {} as Record<string, PluginUpdateEntry | null> })),
    }
}

// 원본 PluginSettings.svelte:171 의 <OptionInput> 안의 글자와 라디오 선택지를 나누는 규칙(radioOption.split('|'))
export function radioOptions(meta: string): { label: string, value: string }[] {
    return meta.split(',').map((option) => ({ label: option.split('|').at(0) as string, value: option.split('|').at(-1) as string }))
}

export interface PluginSettingsActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    getEnv: (session: Session) => Pick<SettingEnv, 'pickFiles'>
    // 플러그인을 불러오고 내리는 일은 조립이 가진 플러그인 관리가 한다(src/app/compose/pluginWiring.ts 의 host)
    plugins: Pick<PluginHost, 'importPluginFile' | 'checkPluginUpdate' | 'updatePlugin' | 'loadPlugins' | 'hotReloadPluginFiles'>
    // 핫 리로드(원본 developMode.ts 의 끝나지 않는 반복)를 멈추는 신호. 없으면 서버가 꺼질 때까지 돈다.
    hotReloadSignal?: (session: Session) => AbortSignal | undefined
}

interface PluginArgs {
    index: number
    name: string
}

interface ArgArgs extends PluginArgs {
    arg: string
}

interface OptionArgs extends ArgArgs {
    option: string
}

function parseIndex(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return raw
}

function parseIndexOnly(raw: unknown): { index: number } {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { index: parseIndex(raw.index) }
}

function parsePluginArgs(raw: unknown): PluginArgs {
    if (!isRecord(raw) || typeof raw.name !== 'string') {
        throw new ActionInputError('name 이 글이 아니다')
    }
    return { index: parseIndex(raw.index), name: raw.name }
}

function parseArgArgs(raw: unknown): ArgArgs {
    const base = parsePluginArgs(raw)
    const arg = (raw as Record<string, unknown>).arg
    if (typeof arg !== 'string') {
        throw new ActionInputError('arg 가 글이 아니다')
    }
    return { ...base, arg }
}

function parseOptionArgs(raw: unknown): OptionArgs {
    const base = parseArgArgs(raw)
    const option = (raw as Record<string, unknown>).option
    if (typeof option !== 'string') {
        throw new ActionInputError('option 이 글이 아니다')
    }
    return { ...base, option }
}

function parseNullableNumberInput(raw: unknown): number | null {
    if (raw === null) {
        return null
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        throw new ActionInputError('숫자가 아니다')
    }
    return raw
}

export interface PluginSettingsActions {
    // 설정 창이 열려 플러그인 쪽이 골라질 때 업데이트를 확인한다. 세션을 만들 때 부른다. 돌려주는 함수로 멈춘다.
    attachEffects(session: Session): () => void
}

// 원본: reference/src/lib/Setting/Pages/PluginSettings.svelte:28-277 (이벤트 핸들러 전부)와 78-95행의 업데이트 확인
export function registerPluginSettingsActions(registry: ActionRegistry, deps: PluginSettingsActionDeps): PluginSettingsActions {
    const A = PLUGIN_SETTINGS_ACTION

    // 번호와 이름이 맞는 플러그인
    const pluginAt = (index: number, name: string): RisuPlugin | undefined => {
        const plugin = deps.getDatabase().plugins?.[index]
        return plugin && plugin.name === name ? plugin : undefined
    }

    // 원본 78-95행: updateURL 이 있는 플러그인마다 새 판을 확인한다.
    const checking = new WeakSet<Session>()
    async function checkUpdates(session: Session): Promise<void> {
        if (checking.has(session)) {
            return
        }
        checking.add(session)
        try {
            const state = pluginSettingsLocalState(session.local)
            for (const plugin of [...(deps.getDatabase().plugins ?? [])]) {
                if (!plugin.updateURL) {
                    continue
                }
                const info = await deps.plugins.checkPluginUpdate(plugin)
                state.updates.byName[plugin.name] = info ? { version: info.version, updateURL: info.updateURL } : null
            }
        } catch (error) {
            deps.logger.error('플러그인 업데이트 확인이 틀어졌다', error)
        } finally {
            checking.delete(session)
        }
    }

    registry.register<{ index: number }, null>({
        name: A.toggleParams,
        parseArgs: parseIndexOnly,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const showParams = pluginSettingsLocalState(session.local).showParams.indexes
            if (showParams.includes(args.index)) {
                showParams.splice(showParams.indexOf(args.index), 1)
            } else {
                showParams.push(args.index)
            }
        },
    })

    registry.register<null, null>({
        name: A.showV2Warning,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.dialog.alertMd(deps.getLanguage().pluginV2Warning)
        },
    })

    registry.register<PluginArgs, null>({
        name: A.update,
        parseArgs: parsePluginArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const plugin = pluginAt(args.index, args.name)
            if (!plugin) {
                return
            }
            const v = await session.dialog.alertConfirm(deps.getLanguage().pluginUpdateFoundInstallIt)
            if (v) {
                await deps.plugins.updatePlugin(plugin)
                notifyDatabaseChanged('plugins')
                await checkUpdates(session)
            }
        },
    })

    // 원본 99-104행
    registry.register<PluginArgs, null>({
        name: A.togglePower,
        parseArgs: parsePluginArgs,
        parseInput: parseNone,
        async run({ args, notifyDatabaseChanged }) {
            const plugin = pluginAt(args.index, args.name)
            if (!plugin) {
                return
            }
            plugin.enabled = !plugin.enabled
            deps.getDatabase().plugins[args.index] = plugin
            notifyDatabaseChanged('plugins')
            await deps.plugins.loadPlugins()
        },
    })

    // 원본 116-130행
    registry.register<PluginArgs, null>({
        name: A.remove,
        parseArgs: parsePluginArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const plugin = pluginAt(args.index, args.name)
            if (!plugin) {
                return
            }
            const v = await session.dialog.alertConfirm(deps.getLanguage().removeConfirm + (plugin.displayName ?? plugin.name))
            if (!v) {
                return
            }
            const db = deps.getDatabase()
            // 확인창이 열려 있는 동안 목록이 바뀌었으면 번호가 가리키는 것이 달라졌을 수 있다(원본은 한 화면이라 없는 경우). 이름이 같은 것을 다시 찾는다.
            const index = db.plugins?.findIndex((p) => p.name === plugin.name) ?? -1
            if (index === -1) {
                return
            }
            if (db.currentPluginProvider === plugin.name) {
                db.currentPluginProvider = ''
            }
            const plugins = db.plugins ?? []
            plugins.splice(index, 1)
            db.plugins = plugins
            notifyDatabaseChanged('plugins')
            await deps.plugins.loadPlugins()
        },
    })

    // 인자 하나(realArg[arg])를 고치는 동작을 등록한다. check 는 그 인자의 선언이 이 동작에 맞는지 본다.
    const registerArgSetter = <A2 extends ArgArgs, I>(
        name: string,
        parseArgs: (raw: unknown) => A2,
        parseInput: (raw: unknown) => I,
        valueOf: (plugin: RisuPlugin, args: A2, input: I) => string | number | undefined,
    ) => {
        registry.register<A2, I>({
            name,
            parseArgs,
            parseInput,
            run({ args, input, notifyDatabaseChanged }) {
                const plugin = pluginAt(args.index, args.name)
                if (!plugin || args.arg.startsWith('hidden_') || !Object.prototype.hasOwnProperty.call(plugin.arguments, args.arg)) {
                    return
                }
                const value = valueOf(plugin, args, input)
                if (value === undefined) {
                    return
                }
                plugin.realArg[args.arg] = value
                notifyDatabaseChanged('plugins')
            },
        })
    }
    const kindOf = (plugin: RisuPlugin, arg: string) => plugin.arguments[arg]
    const radioValues = (plugin: RisuPlugin, arg: string): string[] | null => {
        const meta = plugin.argMeta?.[arg]?.radio
        return meta ? radioOptions(meta).map((o) => o.value) : null
    }

    registerArgSetter(A.setArgSelect, parseArgArgs, parseText, (plugin, args, input) => {
        const kind = kindOf(plugin, args.arg)
        return Array.isArray(kind) && kind.includes(input) ? input : undefined
    })
    registerArgSetter(A.setArgText, parseArgArgs, parseText, (plugin, args, input) =>
        kindOf(plugin, args.arg) === 'string' ? input : undefined)
    registerArgSetter(A.setArgTextRadio, parseOptionArgs, parseBoolean, (plugin, args, input) => {
        if (kindOf(plugin, args.arg) !== 'string' || !input || !radioValues(plugin, args.arg)?.includes(args.option)) {
            return undefined
        }
        return args.option
    })
    registerArgSetter(A.setArgCheckbox, parseArgArgs, parseBoolean, (plugin, args, input) =>
        kindOf(plugin, args.arg) === 'int' && plugin.argMeta?.[args.arg]?.checkbox ? (input ? '1' : '0') : undefined)
    registerArgSetter(A.setArgIntRadio, parseOptionArgs, parseBoolean, (plugin, args, input) => {
        if (kindOf(plugin, args.arg) !== 'int' || !input || !radioValues(plugin, args.arg)?.includes(args.option)) {
            return undefined
        }
        return parseInt(args.option)
    })
    registerArgSetter(A.setArgNumber, parseArgArgs, parseNullableNumberInput, (plugin, args, input) =>
        kindOf(plugin, args.arg) === 'int' ? (input as number) : undefined)

    // 원본 246-248행 -> reference/src/ts/plugins/plugins.svelte.ts:129-415 (importPlugin(null)). 파일을 고르는 일은 브라우저가 한다.
    registry.register<null, null>({
        name: A.importPlugin,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const file = (await deps.getEnv(session).pickFiles(['js', 'ts']))[0]
            if (!file) {
                return
            }
            await deps.plugins.importPluginFile(file)
            notifyDatabaseChanged('plugins')
            await checkUpdates(session)
        },
    })

    // 원본 255-272행
    registry.register<null, null>({
        name: A.pluginTools,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const v = parseInt(await session.dialog.alertSelect([
                'Import plugin with hot reload',
                'Download plugin template',
                deps.getLanguage().cancel,
            ]))
            if (v === 0) {
                try {
                    await deps.plugins.hotReloadPluginFiles(deps.hotReloadSignal?.(session))
                } finally {
                    notifyDatabaseChanged('plugins')
                }
            }
            // 1: 원본은 <a download> 를 만들어 붙이기만 하고 누르지 않는다(위 머리 주석). 아무 일도 없다.
        },
    })

    return {
        attachEffects(session) {
            const run = () => {
                if (session.stores.settingsOpen.get() && session.stores.SettingsMenuIndex.get() === 4) {
                    void checkUpdates(session)
                }
            }
            const offIndex = session.stores.SettingsMenuIndex.onChange(run)
            const offOpen = session.stores.settingsOpen.onChange(run)
            return () => {
                offIndex()
                offOpen()
            }
        },
    }
}
