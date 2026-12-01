import { describe, expect, it } from 'vitest'
import { createModelCatalog } from '../../../../../engine/llm/catalog/modelCatalog'
import { createActionRegistry } from '../../../../session/actions'
import { createClock, createFakeDb, createTestSession, yieldTurn } from '../../../../session/session.testkit'
import { accordionLocalState } from '../../../UI/AccordionActions'
import { instanceKey } from '../../../UI/model/modelArgs'
import { NANOGPT_DASHBOARD_ACTION } from '../../../UI/model/NanoGPTDashboardActions'
import { registerBotPageActions, attachBotSettingsEffects } from './index'
import type { BotSettingsRemote } from './index'
import { BOT_SETTINGS_ACTION, OPENROUTER_LIST_KEY, botSettingsLocalState, nanogptListKey, ollamaCloudListKey } from './botSettingsModel'
import { CLAUDE_THINKING_ACTION } from './ClaudeThinkingSeparateParamsActions'
import { AUX_MODEL_SELECTORS_ACTION } from './AuxModelSelectorsActions'
import { OOBA_SETTINGS_ACTION } from './OobaSettingsActions'
import { OPENROUTER_SETTINGS_ACTION, openrouterSettingsLocalState } from './OpenrouterSettingsActions'
import { SEPARATE_PARAMETERS_SECTION_ACTION } from './SeparateParametersSectionActions'

// 기대값은 원본 reference/src/lib/Setting/Pages/*.svelte 의 핸들러와 $effect 를 읽어 구했다(각 동작 파일 머리 주석의 대응표).
// 화면과 같은 모습인지는 parity/viewSettingBot.test.ts 가 원본을 mount 해 견준다.
const field = (path: (string | number)[], hook?: string) => (hook ? { path, hook } : { path })

function dbDefaults(extra: Record<string, unknown> = {}) {
    return createFakeDb({
        aiModel: 'reverse_proxy', subModel: 'reverse_proxy', thinkingType: 'off', useStreaming: false,
        nanogptKey: '', nanogptUseSubscriptionEndpoint: false, nanogptSubscriptionState: '', nanogptRequestModel: '', nanogptRequestModelName: '', nanogptProvider: '',
        textgenWebUIStreamURL: '', google: { accessToken: '', projectId: '' }, vertexAccessToken: 'tok', vertexAccessTokenExpires: 5,
        bias: [], additionalParams: [], localStopStrings: null, customFlags: [], modelTools: [], OaiCompAPIKeys: {},
        ooba: { formating: { useName: false } }, NAIsettings: {}, ainconfig: {}, hordeConfig: {}, novelai: {},
        openrouterProvider: { order: [], only: [], ignore: [] }, reverseProxyOobaArgs: { mode: 'instruct' },
        seperateParametersEnabled: true, seperateModelsForAxModels: false, seperateModels: { memory: '', emotion: '', translate: '', otherAx: '' },
        seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
        botPresets: [{ name: 'p' }], botPresetsId: 0, ollamaURL: 'http://o', ollamaApiKey: 'ok', ollamaInputMode: 'list', ollamaCloudModel: '', ollamaModelSource: 'cloud', ollamaModelName: 'x',
        ...extra,
    } as never)
}

function setup(dbExtra: Record<string, unknown> = {}, remoteOverride: Partial<BotSettingsRemote> = {}) {
    const t = createTestSession({ db: dbDefaults(dbExtra) })
    const registry = createActionRegistry({ logger: t.logger })
    const catalog = createModelCatalog({ getSettings: () => t.db, getPluginModels: () => [], fetchModelList: async () => ({ json: async () => ({}) }) })
    const calls: string[] = []
    const remoteCalls: string[] = []
    const remote: BotSettingsRemote = {
        openrouter: {
            getOpenRouterModels: async () => { remoteCalls.push('or-models'); return [] },
            getOpenRouterProviders: async () => { remoteCalls.push('or-providers'); return [{ name: 'P1', slug: 'p1' }] },
        },
        nanoGPT: {
            getNanoGPTModels: async () => { remoteCalls.push('nano-models'); return [] },
            getNanoGPTSubscriptionModels: async () => { remoteCalls.push('nano-sub'); return [] },
        },
        ollama: { getOllamaModels: async (host, source, key) => { remoteCalls.push(`ollama:${host}:${source}:${key}`); return [] } },
        ...remoteOverride,
    }
    const files: { picked: { name: string, data: Uint8Array }[], downloaded: { name: string, data: Uint8Array }[] } = { picked: [], downloaded: [] }
    const handle = registerBotPageActions(registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getModelInfo: catalog.getModelInfo,
        clock: createClock(),
        remote,
        getFiles: () => ({
            downloadFile: async (file) => { files.downloaded.push(file) },
            pickFiles: async (accept) => { calls.push(`pick:${accept.join(',')}`); return files.picked },
        }),
        image: { encodeJpeg: async (data, opts) => { calls.push(`jpeg:${data.length}:${opts.quality}:${opts.width}x${opts.height}`); return new Uint8Array([255, 216, 255]) } },
    })
    // NanoGPT 칸 위젯의 동작은 이 시험의 대상이 아니므로 받은 인자만 적는다.
    registry.register({ name: NANOGPT_DASHBOARD_ACTION.load, run: ({ args }) => { calls.push(`dashboard:${JSON.stringify(args)}`) } })
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    const db = t.db as unknown as Record<string, any>
    return { ...t, registry, handle, run, db, calls, remoteCalls, files, setField: (path: (string | number)[], input: unknown, hook?: string) => run(BOT_SETTINGS_ACTION.setField, field(path, hook), input) }
}

describe('BotSettings 동작: 입력 칸 쓰기(setField)', () => {
  it('목록에 있는 칸에 쓴다. 중첩 칸과 배열 칸도 쓴다', async () => {
    const t = setup({ bias: [['a', 1], ['b', 2]] })
    expect((await t.setField(['proxyKey'], 'k')).status).toBe('started')
    await t.setField(['google', 'accessToken'], 'g')
    await t.setField(['bias', 1, 0], 'tok')
    await t.setField(['bias', 1, 1], -7)
    await t.setField(['ooba', 'top_k'], 40)
    await t.setField(['ooba', 'formating', 'useName'], true)
    expect(t.db.proxyKey).toBe('k')
    expect(t.db.google.accessToken).toBe('g')
    expect(t.db.bias).toEqual([['a', 1], ['tok', -7]])
    expect(t.db.ooba.top_k).toBe(40)
    expect(t.db.ooba.formating.useName).toBe(true)
  })

  it('목록에 없는 칸, 이상한 경로는 거절한다(브라우저가 아무 DB 칸이나 고칠 수 없다)', async () => {
    const t = setup()
    for (const path of [['secretKey'], ['__proto__', 'x'], ['google', 'constructor'], ['bias', -1, 0], ['bias', 1.5, 0], [], ['a', 'b', 'c', 'd', 'e'], ['ooba']]) {
      const result = await t.setField(path as never, 'x')
      expect(result).toEqual({ status: 'rejected', reason: 'invalid_args' })
    }
    expect((await t.run(BOT_SETTINGS_ACTION.setField, { path: ['proxyKey'], hook: 'noSuchHook' }, 'x')).status).toBe('rejected')
    expect((await t.run(BOT_SETTINGS_ACTION.setField, 'proxyKey', 'x')).status).toBe('rejected')
  })

  it('칸의 종류에 맞지 않는 값은 DB 를 바꾸지 않는다', async () => {
    const t = setup()
    await t.setField(['proxyKey'], 5)
    await t.setField(['useStreaming'], 'true')
    await t.setField(['echoDelay'], 'abc')
    await t.setField(['vertexRegion'], 'mars')
    await t.setField(['customAPIFormat'], '99')
    expect(t.db.proxyKey).toBeUndefined()
    expect(t.db.useStreaming).toBe(false)
    expect(t.db.echoDelay).toBeUndefined()
    expect(t.db.vertexRegion).toBeUndefined()
    expect(t.db.customAPIFormat).toBeUndefined()
    // 맞지 않는 입력은 서버 기록에 남는다(원본 핸들러의 예외처럼 사용자에게는 알리지 않는다)
    expect(t.logger.errors.length).toBe(5)
  })

  it('숫자 칸은 비우면 null 이 된다(원본 type=number 입력의 bind 값). 숫자 select 는 글을 정수로 바꾼다', async () => {
    const t = setup()
    await t.setField(['echoDelay'], null)
    expect(t.db.echoDelay).toBe(null)
    await t.setField(['customAPIFormat'], '18')
    expect(t.db.customAPIFormat).toBe(18)
    await t.setField(['ollamaRequestFormat'], '15')
    expect(t.db.ollamaRequestFormat).toBe(15)
    await t.setField(['customTokenizer'], 'claude')
    expect(t.db.customTokenizer).toBe('claude')
  })

  it('배열 칸은 있는 번호만 쓴다(화면과 어긋난 입력은 무시)', async () => {
    const t = setup({ bias: [['a', 1]] })
    await t.setField(['bias', 3, 0], 'x')
    await t.setField(['localStopStrings', 0], 'x')
    expect(t.db.bias).toEqual([['a', 1]])
    expect(t.db.localStopStrings).toBe(null)
  })

  it('OaiCompAPIKeys 는 지금 고른 모델의 keyIdentifier 칸만 쓴다', async () => {
    const t = setup({ aiModel: 'deepseek-v4-pro', subModel: 'reverse_proxy' })
    await t.setField(['OaiCompAPIKeys', 'deepseek'], 'sk-1')
    await t.setField(['OaiCompAPIKeys', 'other'], 'sk-2')
    expect(t.db.OaiCompAPIKeys).toEqual({ deepseek: 'sk-1' })
  })

  it('Vertex 칸을 쓰면 토큰이 지워진다(원본 clearVertexToken)', async () => {
    const t = setup()
    await t.setField(['google', 'projectId'], 'proj', 'clearVertexToken')
    expect(t.db.google.projectId).toBe('proj')
    expect(t.db.vertexAccessToken).toBe('')
    expect(t.db.vertexAccessTokenExpires).toBe(0)
    t.db.vertexAccessToken = 'again'
    await t.setField(['vertexRegion'], 'us-west1', 'clearVertexToken')
    expect(t.db.vertexRegion).toBe('us-west1')
    expect(t.db.vertexAccessToken).toBe('')
  })

  it('Ollama 입력 칸의 oninput: 클라우드 모델 이름과 로컬 모델 출처를 고친다', async () => {
    const t = setup({ ollamaCloudModelName: 'old' })
    await t.setField(['ollamaCloudModel'], 'qwen', 'clearOllamaCloudModelName')
    expect(t.db.ollamaCloudModelName).toBe('')
    await t.setField(['ollamaModel'], 'mistral', 'ollamaLocalModel')
    expect(t.db.ollamaModelSource).toBe('local')
    expect(t.db.ollamaModelName).toBe('')
  })

  it('바뀐 필드만 알린다', async () => {
    const t = setup()
    const seen: string[] = []
    t.session.subscribe((change) => seen.push(...change.names))
    await t.setField(['proxyKey'], 'k')
    await yieldTurn()
    expect(seen).toContain('DBState.proxyKey')
    expect(seen).not.toContain('DBState.thinkingType')
  })
})

describe('BotSettings 동작: 원본 $effect', () => {
  it('열릴 때 thinkingType 을 모델에 맞게 고친다(첫 실행)', async () => {
    const t = setup({ aiModel: 'claude-opus-4-7', thinkingType: 'budget' })
    await t.handle.open(t.session)
    // claude-opus-4-7 은 claudeAdaptiveThinking 만 가진다(reference/src/ts/model/types.ts:107-116 resolveClaudeThinkingType)
    expect(t.db.thinkingType).toBe('adaptive')
  })

  it('열릴 때 textgen_webui 면 스트리밍을 스트림 주소가 wss:// 인지로 정한다. 주소를 쓸 때도 다시 정한다', async () => {
    const t = setup({ aiModel: 'textgen_webui', textgenWebUIStreamURL: 'ws://x', useStreaming: true })
    await t.handle.open(t.session)
    expect(t.db.useStreaming).toBe(false)
    await t.setField(['textgenWebUIStreamURL'], 'wss://y')
    expect(t.db.useStreaming).toBe(true)
    const u = setup({ aiModel: 'reverse_proxy', subModel: 'mancer', textgenWebUIStreamURL: 'wss://x', useStreaming: false })
    await u.handle.open(u.session)
    expect(u.db.useStreaming).toBe(true)
    const v = setup({ aiModel: 'gpt4o', subModel: 'gpt4o_mini', useStreaming: true })
    await v.handle.open(v.session)
    expect(v.db.useStreaming).toBe(true)
  })

  it('모델을 바꾸면 효과가 다시 돈다(mancer 로 바꾸면 스트리밍)', async () => {
    const t = setup({ aiModel: 'reverse_proxy', subModel: 'reverse_proxy', textgenWebUIStreamURL: 'wss://x', useStreaming: false })
    await t.setField(['subModel'], 'mancer')
    expect(t.db.useStreaming).toBe(true)
  })

  it('열릴 때는 NanoGPT 효과 셋이 첫 실행을 건너뛴다(값을 비우지 않는다)', async () => {
    const t = setup({ aiModel: 'nanogpt', nanogptKey: '', nanogptUseSubscriptionEndpoint: true, nanogptRequestModel: 'm', nanogptProvider: 'pp' })
    await t.handle.open(t.session)
    expect(t.db.nanogptUseSubscriptionEndpoint).toBe(true)
    expect(t.db.nanogptRequestModel).toBe('m')
    expect(t.db.nanogptProvider).toBe('pp')
  })

  it('구독 방식을 바꾸면 모델과 이름이 비워지고 공급자도 비워진다', async () => {
    const t = setup({ aiModel: 'nanogpt', nanogptKey: 'k', nanogptRequestModel: 'm', nanogptRequestModelName: 'M', nanogptProvider: 'pp' })
    await t.setField(['nanogptUseSubscriptionEndpoint'], true)
    expect(t.db.nanogptRequestModel).toBe('')
    expect(t.db.nanogptRequestModelName).toBe('')
    expect(t.db.nanogptProvider).toBe('')
  })

  it('모델만 바뀌면 공급자만 비워진다(이름은 그대로)', async () => {
    const t = setup({ aiModel: 'nanogpt', nanogptKey: 'k', nanogptRequestModel: 'm', nanogptRequestModelName: 'M', nanogptProvider: 'pp' })
    await t.setField(['nanogptRequestModel'], 'm2')
    expect(t.db.nanogptProvider).toBe('')
    expect(t.db.nanogptRequestModelName).toBe('M')
  })

  it('NanoGPT 키를 지우면 구독 방식, 상태, 모델, 이름, 공급자가 지워진다', async () => {
    const t = setup({ aiModel: 'nanogpt', nanogptKey: 'k', nanogptUseSubscriptionEndpoint: true, nanogptSubscriptionState: 'active', nanogptRequestModel: 'm', nanogptRequestModelName: 'M', nanogptProvider: 'pp' })
    await t.setField(['nanogptKey'], '')
    expect(t.db.nanogptUseSubscriptionEndpoint).toBe(false)
    expect(t.db.nanogptSubscriptionState).toBe('')
    expect(t.db.nanogptRequestModel).toBe('')
    expect(t.db.nanogptRequestModelName).toBe('')
    expect(t.db.nanogptProvider).toBe('')
    // 키를 바꾸기만 하면 건드리지 않는다
    const u = setup({ aiModel: 'nanogpt', nanogptKey: 'k', nanogptRequestModel: 'm', nanogptProvider: 'pp' })
    await u.setField(['nanogptKey'], 'k2')
    expect(u.db.nanogptRequestModel).toBe('m')
    expect(u.db.nanogptProvider).toBe('pp')
  })

  it('NanoGPT 모델 입력 방식(지역 상태)을 바꾸면 모델과 이름이 비워진다. 같은 값이면 그대로', async () => {
    const t = setup({ aiModel: 'nanogpt', nanogptKey: 'k', nanogptRequestModel: 'm', nanogptRequestModelName: 'M', nanogptProvider: 'pp' })
    expect(botSettingsLocalState(t.session.local, t.db as never).nanogptInputMode.get()).toBe('list')
    await t.run(BOT_SETTINGS_ACTION.setNanogptInputMode, null, 'list')
    expect(t.db.nanogptRequestModel).toBe('m')
    await t.run(BOT_SETTINGS_ACTION.setNanogptInputMode, null, 'manual')
    expect(botSettingsLocalState(t.session.local, t.db as never).nanogptInputMode.get()).toBe('manual')
    expect(t.db.nanogptRequestModel).toBe('')
    expect(t.db.nanogptRequestModelName).toBe('')
    expect(t.db.nanogptProvider).toBe('')
    expect((await t.run(BOT_SETTINGS_ACTION.setNanogptInputMode, null, 'weird')).status).toBe('rejected')
  })

  it('입력 방식의 처음 값: 모델만 있고 이름이 없으면 직접 입력', () => {
    const t = setup({ nanogptRequestModel: 'm', nanogptRequestModelName: '' })
    expect(botSettingsLocalState(t.session.local, t.db as never).nanogptInputMode.get()).toBe('manual')
    const u = setup({ nanogptRequestModel: 'm', nanogptRequestModelName: 'M' })
    expect(botSettingsLocalState(u.session.local, u.db as never).nanogptInputMode.get()).toBe('list')
  })
})

describe('BotSettings 동작: 바깥 목록 받기', () => {
  const settle = async () => { for (let i = 0; i < 10; i++) { await yieldTurn() } }

  it('필요한 것만 받는다: 모델이 openrouter 이면 OpenRouter 모델과 공급자 목록', async () => {
    const t = setup({ aiModel: 'openrouter' })
    await t.handle.open(t.session)
    expect(t.remoteCalls.sort()).toEqual(['or-models', 'or-providers'])
    const local = botSettingsLocalState(t.session.local, t.db as never)
    expect(local.openrouter.get()).toEqual({ key: OPENROUTER_LIST_KEY, status: 'done', data: [] })
    expect(openrouterSettingsLocalState(t.session.local).providers.get()?.data).toEqual([{ name: 'P1', slug: 'p1' }])
    expect(local.nanogpt.get()).toBe(null)
    expect(local.ollamaCloud.get()).toBe(null)
  })

  it('같은 키로 다시 받지 않는다', async () => {
    const t = setup({ aiModel: 'openrouter' })
    await t.handle.open(t.session)
    await t.handle.open(t.session)
    expect(t.remoteCalls.filter((c) => c === 'or-models').length).toBe(1)
  })

  it('NanoGPT: 모델 목록 둘과 칸 위젯의 받기를 시작한다. 키가 바뀌면 다시 받는다', async () => {
    const t = setup({ aiModel: 'nanogpt', nanogptKey: 'k1', nanogptRequestModel: 'm', nanogptRequestModelName: 'M' })
    await t.handle.open(t.session)
    expect(t.remoteCalls.sort()).toEqual(['nano-models', 'nano-sub'])
    expect(botSettingsLocalState(t.session.local, t.db as never).nanogpt.get()?.key).toBe(nanogptListKey(t.db as never))
    expect(t.calls.filter((c) => c.startsWith('dashboard:'))).toEqual(['dashboard:{"instance":"BotSettings","apiKey":"k1"}'])
    await t.setField(['nanogptKey'], 'k2')
    await settle()
    expect(t.remoteCalls.filter((c) => c === 'nano-models').length).toBe(2)
    expect(botSettingsLocalState(t.session.local, t.db as never).nanogpt.get()?.key).toBe('k2')
  })

  it('NanoGPT 직접 입력 방식이면 목록을 받지 않는다', async () => {
    const t = setup({ aiModel: 'nanogpt', nanogptKey: 'k1', nanogptRequestModel: 'm', nanogptRequestModelName: '' })
    await t.handle.open(t.session)
    expect(t.remoteCalls).toEqual([])
  })

  it('Ollama 클라우드: 주소와 키로 받고 직접 입력 방식이면 받지 않는다', async () => {
    const t = setup({ aiModel: 'ollama-cloud', subModel: 'reverse_proxy' })
    await t.handle.open(t.session)
    expect(t.remoteCalls).toEqual(['ollama:http://o:cloud:ok'])
    expect(botSettingsLocalState(t.session.local, t.db as never).ollamaCloud.get()?.key).toBe(ollamaCloudListKey(t.db as never))
    const u = setup({ aiModel: 'ollama-cloud', ollamaInputMode: 'manual' })
    await u.handle.open(u.session)
    expect(u.remoteCalls).toEqual([])
  })

  it('받기가 던지면 빈 목록으로 끝난다(받는 중에 머물지 않는다)', async () => {
    const t = setup({ aiModel: 'openrouter' }, { openrouter: { getOpenRouterModels: async () => { throw new Error('x') }, getOpenRouterProviders: async () => [] } })
    await t.handle.open(t.session)
    expect(botSettingsLocalState(t.session.local, t.db as never).openrouter.get()).toEqual({ key: OPENROUTER_LIST_KEY, status: 'done', data: [] })
  })

  it('값을 쓰면 새로 필요해진 목록을 받는다(기다리지 않는다)', async () => {
    const t = setup({ aiModel: 'reverse_proxy' })
    await t.setField(['aiModel'], 'openrouter')
    await settle()
    expect(t.remoteCalls.sort()).toEqual(['or-models', 'or-providers'])
  })
})

describe('BotSettings 동작: 목록과 단추', () => {
  it('탭 번호는 0~3 만 받는다', async () => {
    const t = setup()
    await t.run(BOT_SETTINGS_ACTION.setSubmenu, { index: 2 })
    expect(botSettingsLocalState(t.session.local, t.db as never).submenu.get()).toBe(2)
    expect((await t.run(BOT_SETTINGS_ACTION.setSubmenu, { index: 4 })).status).toBe('rejected')
    expect((await t.run(BOT_SETTINGS_ACTION.setSubmenu, { index: -1 })).status).toBe('rejected')
  })

  it('탭의 처음 값: 옛 GUI 이면 -1, 아니면 0', () => {
    expect(botSettingsLocalState(setup({ useLegacyGUI: true }).session.local, createFakeDb({ useLegacyGUI: true } as never)).submenu.get()).toBe(-1)
    expect(botSettingsLocalState(setup({ useLegacyGUI: false }).session.local, createFakeDb({ useLegacyGUI: false } as never)).submenu.get()).toBe(0)
  })

  it('중단 글: 켜면 [], 끄면 null, 더하기·지우기', async () => {
    const t = setup()
    await t.run(BOT_SETTINGS_ACTION.toggleStopStrings, null)
    expect(t.db.localStopStrings).toEqual([])
    await t.run(BOT_SETTINGS_ACTION.addStopString, null)
    await t.run(BOT_SETTINGS_ACTION.addStopString, null)
    await t.setField(['localStopStrings', 0], 'a')
    expect(t.db.localStopStrings).toEqual(['a', ''])
    await t.run(BOT_SETTINGS_ACTION.removeStopString, { index: 0 })
    expect(t.db.localStopStrings).toEqual([''])
    await t.run(BOT_SETTINGS_ACTION.removeStopString, { index: 5 })
    expect(t.db.localStopStrings).toEqual([''])
    await t.run(BOT_SETTINGS_ACTION.toggleStopStrings, null)
    expect(t.db.localStopStrings).toBe(null)
    // 꺼져 있을 때 더하기는 무시
    await t.run(BOT_SETTINGS_ACTION.addStopString, null)
    expect(t.db.localStopStrings).toBe(null)
  })

  it('Bias: 더하기는 ["", 0], 지우기, 내려받기, 올리기(배열일 때만)', async () => {
    const t = setup()
    await t.run(BOT_SETTINGS_ACTION.addBias, null)
    await t.run(BOT_SETTINGS_ACTION.addBias, null)
    expect(t.db.bias).toEqual([['', 0], ['', 0]])
    await t.run(BOT_SETTINGS_ACTION.removeBias, { index: 0 })
    expect(t.db.bias).toEqual([['', 0]])
    await t.run(BOT_SETTINGS_ACTION.removeBias, { index: 3 })
    expect(t.db.bias).toEqual([['', 0]])
    await t.run(BOT_SETTINGS_ACTION.downloadBias, null)
    expect(t.files.downloaded.map((f) => ({ name: f.name, text: new TextDecoder().decode(f.data) }))).toEqual([{ name: 'bias.json', text: JSON.stringify([['', 0]], null, 2) }])
    t.files.picked = [{ name: 'b.json', data: new TextEncoder().encode('[["x",3]]') }]
    await t.run(BOT_SETTINGS_ACTION.uploadBias, null)
    expect(t.db.bias).toEqual([['x', 3]])
    expect(t.calls).toContain('pick:json')
    t.files.picked = [{ name: 'b.json', data: new TextEncoder().encode('{"a":1}') }]
    await t.run(BOT_SETTINGS_ACTION.uploadBias, null)
    expect(t.db.bias).toEqual([['x', 3]])
    t.files.picked = []
    await t.run(BOT_SETTINGS_ACTION.uploadBias, null)
    expect(t.db.bias).toEqual([['x', 3]])
    // 깨진 JSON 은 원본처럼 오류로 끝나고 DB 는 그대로이다
    t.files.picked = [{ name: 'b.json', data: new TextEncoder().encode('not json') }]
    await t.run(BOT_SETTINGS_ACTION.uploadBias, null)
    expect(t.db.bias).toEqual([['x', 3]])
    expect(t.logger.errors.length).toBe(1)
  })

  it('추가 매개변수: 더하기는 ["",""], 지우기', async () => {
    const t = setup()
    await t.run(BOT_SETTINGS_ACTION.addAdditionalParam, null)
    await t.setField(['additionalParams', 0, 0], 'k')
    await t.setField(['additionalParams', 0, 1], 'v')
    await t.run(BOT_SETTINGS_ACTION.addAdditionalParam, null)
    expect(t.db.additionalParams).toEqual([['k', 'v'], ['', '']])
    await t.run(BOT_SETTINGS_ACTION.removeAdditionalParam, { index: 0 })
    expect(t.db.additionalParams).toEqual([['', '']])
  })

  it('프롬프트 템플릿 켜기, 사용자 지정 깃발, 검색 도구', async () => {
    const t = setup({ promptTemplate: undefined })
    await t.run(BOT_SETTINGS_ACTION.enablePromptTemplate, null)
    expect(t.db.promptTemplate).toEqual([])
    await t.run(BOT_SETTINGS_ACTION.toggleCustomFlag, { flag: 0 })
    await t.run(BOT_SETTINGS_ACTION.toggleCustomFlag, { flag: 21 })
    await t.run(BOT_SETTINGS_ACTION.toggleCustomFlag, { flag: 0 })
    expect(t.db.customFlags).toEqual([21])
    // 단추가 없는 번호(11 poolSupported, 25 이상)는 거절
    expect((await t.run(BOT_SETTINGS_ACTION.toggleCustomFlag, { flag: 11 })).status).toBe('rejected')
    expect((await t.run(BOT_SETTINGS_ACTION.toggleCustomFlag, { flag: 25 })).status).toBe('rejected')
    await t.run(BOT_SETTINGS_ACTION.toggleSearchTool, null)
    expect(t.db.modelTools).toEqual(['search'])
    await t.run(BOT_SETTINGS_ACTION.toggleSearchTool, null)
    expect(t.db.modelTools).toEqual([])
  })

  it('아이콘 올리기: 48x48, 품질 70 으로 줄여 data 주소로 프리셋에 둔다. 고르지 않으면 아무것도 안 한다', async () => {
    const t = setup()
    t.files.picked = [{ name: 'a.png', data: new Uint8Array([1, 2, 3, 4]) }]
    await t.run(BOT_SETTINGS_ACTION.uploadIcon, null)
    expect(t.calls).toContain('pick:png,jpg,jpeg,webp')
    expect(t.calls).toContain('jpeg:4:70:48x48')
    expect(t.db.botPresets[0].image).toBe('data:image/jpeg;base64,/9j/')
    t.files.picked = []
    t.db.botPresets[0].image = 'keep'
    await t.run(BOT_SETTINGS_ACTION.uploadIcon, null)
    expect(t.db.botPresets[0].image).toBe('keep')
  })

  it('그릴 수 없는 그림이면 오류로 끝나고 아이콘은 그대로이다', async () => {
    const t = setup()
    t.files.picked = [{ name: 'a.png', data: new Uint8Array([1]) }]
    const failing = setup()
    void failing
    t.db.botPresets[0].image = 'keep'
    // 이미지 처리기가 던지는 경우는 deps 를 따로 만들어 시험한다
    const u = createTestSession({ db: dbDefaults() })
    const registry = createActionRegistry({ logger: u.logger })
    const catalog = createModelCatalog({ getSettings: () => u.db, getPluginModels: () => [], fetchModelList: async () => ({ json: async () => ({}) }) })
    registerBotPageActions(registry, {
      logger: u.logger, getDatabase: () => u.db, getModelInfo: catalog.getModelInfo, clock: createClock(),
      remote: { openrouter: { getOpenRouterModels: async () => [], getOpenRouterProviders: async () => [] }, nanoGPT: { getNanoGPTModels: async () => [], getNanoGPTSubscriptionModels: async () => [] }, ollama: { getOllamaModels: async () => [] } },
      getFiles: () => ({ downloadFile: async () => {}, pickFiles: async () => [{ name: 'a', data: new Uint8Array([1]) }] }),
      image: { encodeJpeg: async () => { throw new Error('decode failed') } },
    })
    ;(u.db as unknown as Record<string, any>).botPresets[0].image = 'keep'
    const result = registry.start(u.session, BOT_SETTINGS_ACTION.uploadIcon, null, null)
    if (result.status === 'started') await result.done
    expect((u.db as unknown as Record<string, any>).botPresets[0].image).toBe('keep')
    expect(u.logger.errors.length).toBe(1)
  })

  it('NanoGPT·Ollama 격자의 onselect 는 이름을 DB 에 둔다', async () => {
    const t = setup({ nanogptRequestModelName: '' })
    await t.run(BOT_SETTINGS_ACTION.selectNanogptModel, null, { id: 'm', displayName: 'Model M' })
    expect(t.db.nanogptRequestModelName).toBe('Model M')
    await t.run(BOT_SETTINGS_ACTION.selectOllamaCloudModel, null, { id: 'q', displayName: 'Qwen' })
    expect(t.db.ollamaModelSource).toBe('cloud')
    expect(t.db.ollamaCloudModelName).toBe('Qwen')
    expect((await t.run(BOT_SETTINGS_ACTION.selectNanogptModel, null, { id: 1 })).status).toBe('rejected')
  })

  it('프리셋 단추는 프리셋 목록을 연다(DB 를 건드리지 않는다)', async () => {
    const t = setup()
    const result = await t.run(BOT_SETTINGS_ACTION.openPresetList, null)
    expect(result).toMatchObject({ status: 'started', touchesDatabase: false })
    expect(t.session.stores.openPresetList.get()).toBe(true)
  })
})

describe('BotSettings 동작: 설정 창에서 이 쪽이 열릴 때', () => {
  it('창이 열려 있고 메뉴 번호가 1 이 되면 open 을 한 번 부른다', async () => {
    const t = setup({ aiModel: 'openrouter' })
    const off = attachBotSettingsEffects(t.session, t.handle, t.logger)
    t.session.stores.SettingsMenuIndex.set(1)
    await yieldTurn()
    expect(t.remoteCalls).toEqual([])
    t.session.stores.settingsOpen.set(true)
    for (let i = 0; i < 10; i++) await yieldTurn()
    expect(t.remoteCalls.sort()).toEqual(['or-models', 'or-providers'])
    off()
  })

  it('다른 쪽이 열리거나 떼고 나면 부르지 않는다', async () => {
    const t = setup({ aiModel: 'openrouter' })
    const off = attachBotSettingsEffects(t.session, t.handle, t.logger)
    t.session.stores.settingsOpen.set(true)
    t.session.stores.SettingsMenuIndex.set(3)
    for (let i = 0; i < 5; i++) await yieldTurn()
    expect(t.remoteCalls).toEqual([])
    off()
    t.session.stores.SettingsMenuIndex.set(1)
    for (let i = 0; i < 5; i++) await yieldTurn()
    expect(t.remoteCalls).toEqual([])
  })
})

describe('OpenrouterSettings, OobaSettings, AuxModelSelectors, SeparateParametersSection, ClaudeThinkingSeparateParams 동작', () => {
  it('OpenRouter 공급자 목록 더하기와 지우기(마지막을 뺀다). 칸은 번호로 쓴다', async () => {
    const t = setup()
    await t.run(OPENROUTER_SETTINGS_ACTION.addProvider, { list: 'order' })
    await t.run(OPENROUTER_SETTINGS_ACTION.addProvider, { list: 'order' })
    await t.run(OPENROUTER_SETTINGS_ACTION.addProvider, { list: 'only' })
    await t.run(OPENROUTER_SETTINGS_ACTION.setField, { path: ['openrouterProvider', 'order', 1] }, 'two')
    expect(t.db.openrouterProvider).toEqual({ order: ['', 'two'], only: [''], ignore: [] })
    await t.run(OPENROUTER_SETTINGS_ACTION.removeProvider, { list: 'order' })
    await t.run(OPENROUTER_SETTINGS_ACTION.removeProvider, { list: 'ignore' })
    expect(t.db.openrouterProvider).toEqual({ order: [''], only: [''], ignore: [] })
    expect((await t.run(OPENROUTER_SETTINGS_ACTION.addProvider, { list: 'other' })).status).toBe('rejected')
    await t.run(OPENROUTER_SETTINGS_ACTION.setField, { path: ['useInstructPrompt'] }, true)
    await t.run(OPENROUTER_SETTINGS_ACTION.setField, { path: ['openrouterFallback'] }, true)
    expect(t.db.useInstructPrompt).toBe(true)
    expect(t.db.openrouterFallback).toBe(true)
    expect((await t.run(OPENROUTER_SETTINGS_ACTION.setField, { path: ['proxyKey'] }, 'x')).status).toBe('rejected')
  })

  it('Ooba: 모드와 선택 입력(null 가능)', async () => {
    const t = setup()
    await t.run(OOBA_SETTINGS_ACTION.setField, { path: ['reverseProxyOobaArgs', 'mode'] }, 'chat')
    await t.run(OOBA_SETTINGS_ACTION.setField, { path: ['reverseProxyOobaArgs', 'min_p'] }, 0.1)
    await t.run(OOBA_SETTINGS_ACTION.setField, { path: ['reverseProxyOobaArgs', 'name1'] }, 'user')
    await t.run(OOBA_SETTINGS_ACTION.setField, { path: ['reverseProxyOobaArgs', 'do_sample'] }, true)
    expect(t.db.reverseProxyOobaArgs).toEqual({ mode: 'chat', min_p: 0.1, name1: 'user', do_sample: true })
    await t.run(OOBA_SETTINGS_ACTION.setField, { path: ['reverseProxyOobaArgs', 'min_p'] }, null)
    expect(t.db.reverseProxyOobaArgs.min_p).toBe(null)
    // 종류에 맞지 않는 값은 쓰지 않는다
    await t.run(OOBA_SETTINGS_ACTION.setField, { path: ['reverseProxyOobaArgs', 'do_sample'] }, 'yes')
    await t.run(OOBA_SETTINGS_ACTION.setField, { path: ['reverseProxyOobaArgs', 'mode'] }, 'weird')
    expect(t.db.reverseProxyOobaArgs.do_sample).toBe(true)
    expect(t.db.reverseProxyOobaArgs.mode).toBe('chat')
    // 중단 글
    await t.run(OOBA_SETTINGS_ACTION.toggleStopStrings, null)
    await t.run(OOBA_SETTINGS_ACTION.addStopString, null)
    await t.run(OOBA_SETTINGS_ACTION.setField, { path: ['localStopStrings', 0] }, 'stop')
    expect(t.db.localStopStrings).toEqual(['stop'])
    await t.run(OOBA_SETTINGS_ACTION.removeStopString, { index: 0 })
    expect(t.db.localStopStrings).toEqual([])
    await t.run(OOBA_SETTINGS_ACTION.toggleStopStrings, null)
    expect(t.db.localStopStrings).toBe(null)
  })

  it('보조 모델 고르기', async () => {
    const t = setup()
    await t.run(AUX_MODEL_SELECTORS_ACTION.setField, { path: ['seperateModelsForAxModels'] }, true)
    await t.run(AUX_MODEL_SELECTORS_ACTION.setField, { path: ['doNotChangeSeperateModels'] }, true)
    await t.run(AUX_MODEL_SELECTORS_ACTION.setField, { path: ['seperateModels', 'translate'] }, 'gpt4o')
    expect(t.db.seperateModelsForAxModels).toBe(true)
    expect(t.db.doNotChangeSeperateModels).toBe(true)
    expect(t.db.seperateModels.translate).toBe('gpt4o')
    expect((await t.run(AUX_MODEL_SELECTORS_ACTION.setField, { path: ['seperateModels', 'unknown'] }, 'x')).status).toBe('rejected')
  })

  it('따로 쓰는 매개변수 칸: 켜기', async () => {
    const t = setup({ seperateParametersEnabled: false })
    await t.run(SEPARATE_PARAMETERS_SECTION_ACTION.setField, { path: ['seperateParametersEnabled'] }, true)
    expect(t.db.seperateParametersEnabled).toBe(true)
  })

  it('Claude 생각 매개변수: 값 쓰기와 xhigh 되돌리기', async () => {
    const t = setup({ subModel: 'gpt4o' })
    const set = (path: (string | number)[], input: unknown) => t.run(CLAUDE_THINKING_ACTION.setField, { path }, input)
    await set(['seperateParameters', 'memory', 'thinking_type'], 'adaptive')
    await set(['seperateParameters', 'memory', 'adaptive_thinking_effort'], 'xhigh')
    // gpt4o 는 claudeXHighEffort 깃발이 없다 → high 로 되돌린다(원본 28-35행의 $effect)
    expect(t.db.seperateParameters.memory).toEqual({ thinking_type: 'adaptive', adaptive_thinking_effort: 'high' })
    await set(['seperateParameters', 'overrides', 'claude-opus-4-8', 'deepseek_thinking_type'], 'enabled')
    // overrides 에 그 모델의 객체가 아직 없으면 쓰지 않는다
    expect(t.db.seperateParameters.overrides).toEqual({})
    t.db.seperateParameters.overrides['claude-opus-4-8'] = {}
    await set(['seperateParameters', 'overrides', 'claude-opus-4-8', 'adaptive_thinking_effort'], 'xhigh')
    // select 의 bind:value 규칙: 방식이 없으면 처음 option 'off' 를 넣는다(applyBindSelectDefaults)
    expect(t.db.seperateParameters.overrides['claude-opus-4-8']).toEqual({ adaptive_thinking_effort: 'xhigh', thinking_type: 'off' })
    await set(['seperateParameters', 'memory', 'thinking_tokens'], 1000)
    expect(t.db.seperateParameters.memory.thinking_tokens).toBe(1000)
    expect((await set(['seperateParameters', 'memory', 'temperature'], 5)).status).toBe('rejected')
    expect((await set(['proxyKey'], 'x')).status).toBe('rejected')
  })

  it('mount: 만들어질 때 xhigh 를 못 받는 모델이면 high 로 되돌린다', async () => {
    const t = setup({ subModel: 'gpt4o' })
    t.db.seperateParameters.otherAx = { adaptive_thinking_effort: 'xhigh' }
    await t.run(CLAUDE_THINKING_ACTION.mount, { key: 'otherAx' })
    expect(t.db.seperateParameters.otherAx.adaptive_thinking_effort).toBe('high')
    // 보조 모델을 따로 정했으면 그 모델을 본다
    t.db.seperateParameters.memory = { adaptive_thinking_effort: 'xhigh' }
    t.db.seperateModelsForAxModels = true
    t.db.seperateModels.memory = 'claude-opus-4-8'
    await t.run(CLAUDE_THINKING_ACTION.mount, { key: 'memory' })
    expect(t.db.seperateParameters.memory.adaptive_thinking_effort).toBe('xhigh')
    expect((await t.run(CLAUDE_THINKING_ACTION.mount, { key: '__proto__' })).status).toBe('rejected')
  })

  it('select 의 bind:value 규칙: 방식이 없으면 off, adaptive 로 바꾸면 effort 는 low, DeepSeek enabled 면 reasoning effort 는 high', async () => {
    const t = setup()
    t.db.seperateParameters.memory = {}
    await t.run(CLAUDE_THINKING_ACTION.mount, { key: 'memory' })
    expect(t.db.seperateParameters.memory).toEqual({ thinking_type: 'off' })
    await t.run(CLAUDE_THINKING_ACTION.setField, { path: ['seperateParameters', 'memory', 'thinking_type'] }, 'adaptive')
    expect(t.db.seperateParameters.memory).toEqual({ thinking_type: 'adaptive', adaptive_thinking_effort: 'low' })
    t.db.seperateParameters.emotion = { deepseek_thinking_type: 'off', thinking_type: 'off' }
    await t.run(CLAUDE_THINKING_ACTION.setField, { path: ['seperateParameters', 'emotion', 'deepseek_thinking_type'] }, 'enabled')
    expect(t.db.seperateParameters.emotion).toEqual({ deepseek_thinking_type: 'enabled', thinking_type: 'off', deepseek_reasoning_effort: 'high' })
  })

  it('모델이 바뀌면 열려 있는 매개변수 칸의 xhigh 만 되돌린다(닫힌 칸은 만들어지지 않았으니 그대로)', async () => {
    const t = setup({ subModel: 'claude-opus-4-8' })
    t.db.seperateParameters.memory = { thinking_type: 'adaptive', adaptive_thinking_effort: 'xhigh' }
    t.db.seperateParameters.emotion = { thinking_type: 'adaptive', adaptive_thinking_effort: 'xhigh' }
    accordionLocalState(t.session.local, instanceKey('SeparateParametersSection/memory')).open.set(true)
    await t.setField(['subModel'], 'gpt4o')
    expect(t.db.seperateParameters.memory.adaptive_thinking_effort).toBe('high')
    expect(t.db.seperateParameters.emotion.adaptive_thinking_effort).toBe('xhigh')
    // 보조 모델 고르기에서 바꿔도 같다
    t.db.seperateParameters.memory.adaptive_thinking_effort = 'xhigh'
    t.db.seperateModelsForAxModels = true
    t.db.seperateModels.memory = 'claude-opus-4-8'
    await t.run(AUX_MODEL_SELECTORS_ACTION.setField, { path: ['seperateModels', 'memory'] }, 'gpt4o')
    expect(t.db.seperateParameters.memory.adaptive_thinking_effort).toBe('high')
    // 따로 쓰는 매개변수를 끄면 아무것도 하지 않는다
    t.db.seperateParametersEnabled = false
    t.db.seperateParameters.memory.adaptive_thinking_effort = 'xhigh'
    await t.setField(['subModel'], 'gpt4o_mini')
    expect(t.db.seperateParameters.memory.adaptive_thinking_effort).toBe('xhigh')
  })
})
