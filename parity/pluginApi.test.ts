// 플러그인 v3 API 표 교차 확인.
// 원본 executePluginV3 + makeRisuaiAPIV3(reference/src/ts/plugins/apiV3/v3.svelte.ts)와 이 프로젝트의 createPluginHost(src/engine/plugin/index.ts)에
// 같은 RPC 호출 열(플러그인이 risuai.xxx 를 부르는 것과 같다)을 넣고 응답 메시지, 확인창, DB 변화, 등록 보관소, 메뉴·버튼 목록, 바깥으로 나간 호출, 남긴 로그가 같은지 본다.
// 원본 샌드박스 iframe 은 happy-dom 에서 srcdoc 의 스크립트를 실행하지 않는다(아래 첫 시험이 확인한다). 그래서 플러그인 코드를 돌리는 대신
// 플러그인 코드가 보낼 RPC 메시지를 직접 넣는다(helpers/pluginApiWorld.ts, helpers/pluginRpcSides.ts).
import { describe, expect, it } from 'vitest'
import { DB_KEYS_DEFAULT, T0, runOriginalApi, runProjectApi, type ApiOutcome, type ApiSpec, type PluginDef, type Step } from './helpers/pluginApiWorld'

const DAY = 24 * 60 * 60 * 1000
const cb = (id: string) => ({ __type: 'CALLBACK_REF', id })
const remote = (id: string) => ({ __type: 'REMOTE_REF', id })

let counter = 0
// 사례마다 이름이 달라야 한다(원본은 권한 기록이 코드 해시와 플러그인 이름으로 구별되고 세션 캐시가 모듈 전역이다).
const uniq = (base: string) => `${base}${++counter}`
const me = (base = 'Plug', extra: Partial<PluginDef> = {}): PluginDef => ({ name: uniq(base), ...extra })

const resp = (o: ApiOutcome, i: number, reqId: string, plugin = 0) => o.messages[plugin].find((m) => m.type === 'RESPONSE' && m.reqId === reqId)
const results = (o: ApiOutcome, plugin = 0) => o.messages[plugin].filter((m) => m.type === 'RESPONSE').map((m) => (m.error !== undefined ? { error: m.error } : { result: m.result }))

async function both(spec: ApiSpec): Promise<{ expected: ApiOutcome; actual: ApiOutcome }> {
  const expected = await runOriginalApi(spec)
  const actual = await runProjectApi(spec)
  return { expected, actual }
}

function same(label: string, spec: ApiSpec | (() => ApiSpec), check?: (o: ApiOutcome) => void) {
  it(label, async () => {
    const s = typeof spec === 'function' ? spec() : spec
    const { expected, actual } = await both(s)
    expect(actual.messages).toStrictEqual(expected.messages)
    expect(actual.asks).toStrictEqual(expected.asks)
    expect(actual.notices).toStrictEqual(expected.notices)
    expect(actual.db).toStrictEqual(expected.db)
    expect(actual.calls).toStrictEqual(expected.calls)
    expect(actual.registry).toStrictEqual(expected.registry)
    expect(actual.stores).toStrictEqual(expected.stores)
    expect(actual.logs).toStrictEqual(expected.logs)
    expect(actual.extra).toStrictEqual(expected.extra)
    expect(expected.messages[0].length, '원본이 메시지를 보냈어야 헛되이 같아지지 않는다').toBeGreaterThan(0)
    check?.(expected)
  })
}

const calls = (steps: [string, any[]?][]): Step[] => steps.map(([call, args]) => ({ call, args }))

describe('원본 샌드박스', () => {
  it('happy-dom 의 iframe 은 srcdoc 의 스크립트를 실행하지 않는다(그래서 RPC 메시지를 직접 넣는다)', async () => {
    const iframe = document.createElement('iframe')
    document.body.appendChild(iframe)
    const seen: unknown[] = []
    const handler = (e: any) => seen.push(e.data)
    window.addEventListener('message', handler)
    iframe.srcdoc = '<script>window.parent.postMessage({ hello: 1 }, "*")</script>'
    await new Promise((r) => setTimeout(r, 300))
    window.removeEventListener('message', handler)
    iframe.remove()
    expect(seen).toEqual([])
  })

  it('원본 호스트가 만든 API 표의 메서드 이름 88개가 이 프로젝트 것과 같다. _getOldKeys 는 30개를 같은 순서로 돌려준다', async () => {
    const p = me('Names')
    const expected = await runOriginalApi({ plugins: [p], steps: calls([['_getOldKeys']]) })
    const actual = await runProjectApi({ plugins: [p], steps: calls([['_getOldKeys']]) })
    expect(actual.apiNames).toStrictEqual(expected.apiNames)
    expect(expected.apiNames).toHaveLength(88)
    expect(actual.messages).toStrictEqual(expected.messages)
    expect((resp(expected, 0, 'r1')?.result as string[]).length).toBe(30)
  })
})

describe('공급자 등록과 권한 (v3.svelte.ts:611-654, 727-767)', () => {
  const prov = (extra: Partial<ApiSpec> = {}): ApiSpec => ({
    plugins: [me('Prov')],
    steps: [],
    ...extra,
  })

  same('addProvider 로 등록하고 호출하면 허락을 한 번 묻고 콜백이 불린다. 두 번째 호출은 다시 묻지 않는다', () => {
    const s = prov({ answers: ['yes'] })
    s.steps = [
      { call: 'addProvider', args: ['MyProv', cb('cb1'), { tokenizer: 7, model: { name: 'Pretty', shortName: 'P', flags: [3], parameters: ['temperature'] } }] },
      { provider: 'MyProv', arg: { prompt_chat: [{ role: 'user', content: 'hi' }], mode: 'model', max_tokens: 5 }, key: 'p1' },
      { reply: { success: true, content: 'hello' } },
      { finish: 'p1' },
      { provider: 'MyProv', arg: { prompt_chat: [], mode: 'other', max_tokens: 1 }, key: 'p2' },
      { reply: { success: false, content: 'no' } },
      { finish: 'p2' },
    ]
    return s
  }, (o) => {
    expect(o.asks).toHaveLength(1)
    expect(o.registry.providers).toEqual(['MyProv'])
    expect(o.extra.p1).toEqual({ ok: { success: true, content: 'hello' } })
    expect(o.messages[0].filter((m) => m.type === 'INVOKE_CALLBACK')[0].args[0].mode).toBe('v3')
  })

  same('addProvider 를 옵션 없이 두 번 등록한다(같은 이름은 덮고, 이름 목록에는 두 번 들어간다)', () => {
    const s = prov()
    s.steps = [
      { call: 'addProvider', args: ['Dup', cb('cb1')] },
      { call: 'addProvider', args: ['Dup', cb('cb2')] },
      { call: 'addProvider', args: ['Other', cb('cb3'), { model: { tokenizer: 2 } }] },
    ]
    return s
  }, (o) => {
    expect(o.registry.customProviders).toEqual(['Dup', 'Dup', 'Other'])
  })

  same('거절하면 콜백을 부르지 않고 거절 글을 돌려준다', () => {
    const s = prov({ answers: ['no'] })
    s.steps = [
      { call: 'addProvider', args: ['NoProv', cb('cb1')] },
      { provider: 'NoProv', arg: { prompt_chat: [], mode: 'model' }, key: 'p1' },
      { finish: 'p1' },
      { provider: 'NoProv', arg: { prompt_chat: [], mode: 'model' }, key: 'p2' },
      { finish: 'p2' },
    ]
    return s
  }, (o) => {
    expect(o.asks).toHaveLength(1)
    expect(o.messages[0].some((m) => m.type === 'INVOKE_CALLBACK')).toBe(false)
    expect((o.extra.p1 as any).ok.success).toBe(false)
  })

  same('콜백이 오류를 돌려주면 공급자 호출이 그 오류로 끝난다', () => {
    const s = prov({ answers: ['yes'] })
    s.steps = [
      { call: 'addProvider', args: ['ErrProv', cb('cb1')] },
      { provider: 'ErrProv', arg: { prompt_chat: [], mode: 'model' }, key: 'p1' },
      { error: 'provider failed' },
      { finish: 'p1' },
    ]
    return s
  }, (o) => {
    expect(o.extra.p1).toEqual({ err: 'provider failed' })
  })

  // 3일 경계: 새 세션(세션 캐시가 비어 있음)에서 저장된 허락 기록을 보고 다시 물을지 정한다. v3.svelte.ts:615-654
  const boundary: [string, { grant?: boolean; last?: number }, boolean][] = [
    ['마지막 허락이 정확히 3일 전: 다시 묻지 않는다(3일을 넘지 않았다)', { grant: true, last: T0 - 3 * DAY }, false],
    ['마지막 허락이 3일 + 1밀리초 전: 다시 묻는다', { grant: true, last: T0 - 3 * DAY - 1 }, true],
    ['마지막 허락이 3일 - 1밀리초 전: 묻지 않는다', { grant: true, last: T0 - 3 * DAY + 1 }, false],
    ['마지막 허락 기록이 없다: 다시 묻는다', { grant: true }, true],
    ['허락 기록이 없고 마지막 허락만 최근이다: 묻는다', { last: T0 - 1000 }, true],
    ['허락 기록이 거짓이고 최근 허락: 묻는다', { grant: false, last: T0 - 1000 }, true],
    ['마지막 허락 시각이 0 이다(없는 것과 같다): 묻는다', { grant: true, last: 0 }, true],
  ]
  for (const [label, seed, asks] of boundary) {
    same(`3일 경계: ${label}`, () => {
      const p = me('Edge')
      return {
        plugins: [p],
        seeds: [{ plugin: 0, permission: 'provider', grant: seed.grant, lastGrantTime: seed.last }],
        answers: asks ? ['yes'] : [],
        steps: [
          { call: 'addProvider', args: ['EdgeProv', cb('cb1')] },
          { provider: 'EdgeProv', arg: { prompt_chat: [], mode: 'model' }, key: 'p1' },
          { reply: { success: true, content: 'ok' } },
          { finish: 'p1' },
        ],
      }
    }, (o) => {
      expect(o.asks.length).toBe(asks ? 1 : 0)
    })
  }

  same('허락 후 3일이 지나도 같은 세션이면 다시 묻지 않는다. 허락 기록이 남는다', () => {
    const s = prov({ answers: ['yes'] })
    s.steps = [
      { call: 'addProvider', args: ['Long', cb('cb1')] },
      { provider: 'Long', arg: { prompt_chat: [], mode: 'model' }, key: 'p1' },
      { reply: { success: true, content: 'a' } },
      { finish: 'p1' },
      { clock: 4 * DAY },
      { provider: 'Long', arg: { prompt_chat: [], mode: 'model' }, key: 'p2' },
      { reply: { success: true, content: 'b' } },
      { finish: 'p2' },
    ]
    return s
  }, (o) => {
    expect(o.asks).toHaveLength(1)
  })
})

describe('권한 묻기 requestPluginPermission (v3.svelte.ts:612-654, 1334-1336)', () => {
  const PERMS = ['fetchLogs', 'db', 'dbWrite', 'mainDom', 'replacer', 'provider', 'sendChat', 'inlay']
  same('권한마다 확인창이 뜨고(예, 아니오 번갈아), 같은 세션에서 다시 물으면 답이 캐시에서 온다. 모르는 권한은 묻지 않고 거짓', () => ({
    plugins: [me('Perm')],
    answers: ['yes', 'no', 'yes', 'no', 'yes', 'no', 'yes', 'no'],
    steps: [
      ...PERMS.map((p) => ({ call: 'requestPluginPermission', args: [p] })),
      { call: 'requestPluginPermission', args: ['bogus'] },
      ...PERMS.map((p) => ({ call: 'requestPluginPermission', args: [p] })),
      { call: 'requestPluginPermission', args: ['constructor'] },
      { call: 'requestPluginPermission', args: ['toString'] },
      { call: 'requestPluginPermission', args: [''] },
    ],
  }), (o) => {
    expect(o.asks).toHaveLength(8)
    expect(results(o).map((r) => (r as any).result)).toEqual([true, false, true, false, true, false, true, false, false, true, false, true, false, true, false, true, false, false, false, false])
  })

  same('저장된 허락 기록이 있으면 묻지 않고 참(새 세션). 없는 권한은 묻는다', () => ({
    plugins: [me('Seeded')],
    seeds: [{ plugin: 0, permission: 'db', grant: true }, { plugin: 0, permission: 'inlay', grant: false }],
    answers: ['no', 'yes'],
    steps: calls([['requestPluginPermission', ['db']], ['requestPluginPermission', ['dbWrite']], ['requestPluginPermission', ['inlay']], ['requestPluginPermission', ['db']]]),
  }), (o) => {
    expect(o.asks).toHaveLength(2)
  })

  same('확인창 글에는 플러그인 이름이 들어간다({} 자리)', () => {
    const p = me('Named')
    return { plugins: [p], answers: ['yes'], steps: calls([['requestPluginPermission', ['sendChat']]]) }
  }, (o) => {
    expect(o.asks[0]).toMatch(/Named/)
  })
})

describe('데이터베이스 API (v3.svelte.ts:769-785, 744-767, 835-845)', () => {
  const chars = () => [
    { chaId: 'c1', name: 'Alice', firstMessage: 'hi', chatPage: 0, chats: [{ message: [], note: '', name: 'chat1', localLore: [], id: 'chat-1' }], globalLore: [{ key: 'k', comment: 'c', content: 'x', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false }], type: 'character' },
    { chaId: 'c2', name: 'Bob', firstMessage: 'yo', chatPage: 0, chats: [{ message: [], note: '', name: 'chat2', localLore: [], id: 'chat-2' }], type: 'character' },
  ]

  same('getDatabase: 허락 후 모든 허용 키, 일부 키, 빈 목록', () => ({
    plugins: [me('Db')],
    db: { characters: chars(), textTheme: 'highcontrast', aiModel: 'gpt35' },
    answers: ['yes'],
    steps: calls([['getDatabase', []], ['getDatabase', [['aiModel', 'textTheme', 'plugins']]], ['getDatabase', [[]]], ['getDatabase', ['all']], ['getDatabase', [['nonexistent']]]]),
  }), (o) => {
    expect(o.asks).toHaveLength(1)
    expect((resp(o, 0, 'r1')?.result as any).textTheme).toBe('highcontrast')
  })

  same('getDatabase: 거절하면 null', () => ({
    plugins: [me('DbNo')],
    answers: ['no'],
    steps: calls([['getDatabase', []], ['getDatabase', [['aiModel']]]]),
  }), (o) => {
    expect(results(o)).toEqual([{ result: null }, { result: null }])
  })

  same('setDatabaseLite: 허락 후 허용 키는 바뀌고 plugins 는 무시하고 그 밖의 키는 pluginCustomStorage 에 간다', () => ({
    plugins: [me('Lite')],
    answers: ['yes'],
    steps: calls([
      ['setDatabaseLite', [{ textTheme: 'highcontrast', plugins: [{ name: 'hack' }], customKey: { a: 1 }, aiModelX: 5 }]],
      ['setDatabaseLite', [{ pluginCustomStorage: { z: 1, _coldpluginIndex: 'evil' } }]],
      ['setDatabaseLite', [null]],
    ]),
  }), (o) => {
    expect(o.asks).toHaveLength(1)
    expect((o.db.plugins as any[]).map((p) => p.name)).toHaveLength(1)
  })

  same('setDatabaseLite: 거절하면 아무것도 바뀌지 않는다', () => ({
    plugins: [me('LiteNo')],
    answers: ['no'],
    steps: calls([['setDatabaseLite', [{ textTheme: 'highcontrast', customKey: 1 }]]]),
  }), (o) => {
    expect(o.db.textTheme).toBe('standard')
  })

  same('getArgument, setArgument, getArg, setArg', () => {
    const p = me('Args', { realArg: { greet: 'hi', n: 3 } })
    return {
      plugins: [p],
      steps: calls([
        ['getArgument', ['greet']], ['setArgument', ['greet', 'yo']], ['getArgument', ['greet']],
        ['getArg', [`${p.name}::n`]], ['setArg', [`${p.name}::n`, 9]], ['getArgument', ['n']], ['getArgument', ['none']],
        ['getArg', ['Nobody::n']], ['setArg', ['Nobody::n', 1]], ['getArg', [`${p.name}::missing`]],
      ]),
    }
  }, (o) => {
    expect((o.db.plugins as any[])[0].realArg).toEqual({ greet: 'yo', n: 9 })
  })

  same('checkCharOrder 와 getArg 가 없는 인자에도 던지지 않는다', () => ({
    plugins: [me('Misc')],
    db: { characters: chars(), characterOrder: ['c2', 'c1', 'ghost'] },
    steps: calls([['checkCharOrder', []]]),
    dbKeys: [...DB_KEYS_DEFAULT, 'characterOrder'],
  }))
})

describe('네트워크 API (v3.svelte.ts:652-686, 703-726)', () => {
  const opts = { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer x', 'X-Api-Key': 'k', 'proxy-authorization': 'p' }, body: '{"a":1}' }
  same('허용된 주소는 바깥 호출로 나가고(인자 그대로), 민감한 헤더는 경고를 남긴다', () => ({
    plugins: [me('Net')],
    steps: calls([
      ['nativeFetch', ['https://example.com/a', opts]],
      ['risuFetch', ['https://example.com/b', opts]],
      ['nativeFetch', ['https://example.com/c']],
      ['nativeFetch', ['https://example.com/d', { headers: { 'content-type': 'x' } }]],
      ['risuFetch', ['/relative/path', {}]],
    ]),
  }), (o) => {
    expect(o.calls.map((c) => c.name)).toEqual(['fetchNative', 'globalFetch', 'fetchNative', 'fetchNative', 'globalFetch'])
    expect(o.logs.filter((l) => l.startsWith('warn Request contains'))).toHaveLength(6)
  })

  same('막힌 주소: 주소 모양이 달라도 막는다', () => ({
    plugins: [me('Block')],
    steps: calls([
      ['nativeFetch', ['https://risuai.xyz/x']],
      ['nativeFetch', ['https://RISUAI.XYZ/x']],
      ['nativeFetch', ['https://sub.risuai.net/a']],
      ['risuFetch', ['https://sionyw.com']],
      ['risuFetch', ['https://deep.sub.sionyw.com/path']],
      ['nativeFetch', ['https://sionyw.com./x']],
      ['nativeFetch', ['//risuai.xyz/x']],
      ['nativeFetch', ['https://evilrisuai.xyz/x']],
      ['nativeFetch', ['https://risuai.xyz.example.com/x']],
      ['nativeFetch', ['https://user@risuai.net/x']],
      ['nativeFetch', ['https://risuai.net:8443/x']],
    ]),
  }), (o) => {
    const errs = results(o).filter((r) => 'error' in r)
    expect(errs.map((e: any) => e.error)).toContain('Requests to risuai.xyz are blocked for security reasons.')
    expect(o.calls.length).toBe(results(o).length - errs.length)
  })

  same('주소가 아닌 값은 Invalid URL', () => ({
    plugins: [me('BadUrl')],
    steps: calls([['nativeFetch', [123]], ['nativeFetch', [null]], ['nativeFetch', ['http://[bad']], ['risuFetch', [{ a: 1 }]], ['nativeFetch', ['']]]),
  }), (o) => {
    expect(results(o).filter((r) => (r as any).error === 'Invalid URL').length).toBeGreaterThanOrEqual(4)
  })
})

describe('등록 API (v3.svelte.ts:745-767)', () => {
  same('스크립트 처리기: 등록, 해제, 모르는 이름', () => ({
    plugins: [me('Handler')],
    steps: calls([
      ['addRisuScriptHandler', ['display', cb('h1')]], ['addRisuScriptHandler', ['output', cb('h2')]], ['addRisuScriptHandler', ['process', cb('h3')]], ['addRisuScriptHandler', ['input', cb('h4')]],
      ['addRisuScriptHandler', ['nothing', cb('h5')]], ['removeRisuScriptHandler', ['display', cb('h1')]], ['removeRisuScriptHandler', ['nothing', cb('h5')]],
      ['removeRisuScriptHandler', ['output', cb('unknown')]],
    ]),
  }), (o) => {
    expect(o.registry.sizes.editdisplay).toBe(0)
    expect(o.registry.sizes.editoutput).toBe(1)
  })

  same('교체기와 채팅 리스너는 허락(replacer)을 먼저 묻는다. 허락하면 등록된다', () => ({
    plugins: [me('Repl')],
    answers: ['yes'],
    steps: calls([
      ['addRisuReplacer', ['beforeRequest', cb('r1')]], ['addRisuReplacer', ['afterRequest', cb('r2')]], ['addRisuReplacer', ['nope', cb('r3')]],
      ['addRisuChatListener', ['output', cb('l1')]], ['addRisuChatListener', ['input', cb('l2')]],
      ['removeRisuReplacer', ['afterRequest', cb('r2')]], ['removeRisuReplacer', ['nope', cb('r3')]],
      ['removeRisuChatListener', ['output', cb('l1')]], ['removeRisuChatListener', ['input', cb('l2')]],
    ]),
  }), (o) => {
    expect(o.asks).toHaveLength(1)
    expect(o.registry.sizes.replacerbeforeRequest).toBe(1)
  })

  same('허락을 거절하면 교체기와 리스너는 등록되지 않고 오류도 없다', () => ({
    plugins: [me('ReplNo')],
    answers: ['no'],
    steps: calls([['addRisuReplacer', ['beforeRequest', cb('r1')]], ['addRisuChatListener', ['output', cb('l1')]], ['addRisuReplacer', ['nope', cb('r2')]]]),
  }), (o) => {
    expect(o.registry.sizes.replacerbeforeRequest).toBe(0)
    expect(o.registry.sizes.chatOutput).toBe(0)
  })

  same('내릴 때 교체기와 리스너가 빠지고 등록 때 넘긴 콜백이 사라진다', () => ({
    plugins: [me('ReplUnload')],
    answers: ['yes'],
    steps: [
      ...calls([['addRisuReplacer', ['beforeRequest', cb('r1')]], ['addRisuChatListener', ['output', cb('l1')]], ['addTTSPreprocessor', [cb('t1')]]]),
      { unload: true } as Step,
    ],
  }), (o) => {
    expect(o.registry.sizes.replacerbeforeRequest).toBe(0)
    expect(o.registry.sizes.chatOutput).toBe(0)
  })
})

describe('화면 등록 API: 메뉴, 버튼, 패널, 본문 가로채기 (v3.svelte.ts:1100-1275)', () => {
  same('설정 메뉴: 새로 더하고, 같은 id 는 제자리에서 바꾼다. 잘못된 인자는 오류', () => ({
    plugins: [me('Menu')],
    steps: calls([
      ['registerSetting', ['Menu A', cb('c1'), '<b>i</b>', 'html', 'm1']],
      ['registerSetting', ['Menu B', cb('c2')]],
      ['registerSetting', ['Menu A2', cb('c3'), '', 'img', 'm1']],
      ['registerSetting', ['Menu C', cb('c4'), '', 'bogus']],
      ['registerSetting', ['   ', cb('c5')]],
      ['registerSetting', [5, cb('c6')]],
    ]),
  }), (o) => {
    expect(o.stores.settings).toHaveLength(2)
    expect(o.stores.settings[0].name).toBe('Menu A2')
  })

  same('버튼: 위치별 목록, 같은 id 는 있던 목록에서 바꾼다, 잘못된 인자는 오류', () => ({
    plugins: [me('Btn')],
    steps: calls([
      ['registerButton', [{ name: 'A', icon: 'i', iconType: 'html', location: 'chat', id: 'b1' }, cb('c1')]],
      ['registerButton', [{ name: 'B', icon: 'i', iconType: 'none' }, cb('c2')]],
      ['registerButton', [{ name: 'C', icon: 'i', iconType: 'img', location: 'hamburger', id: 'b3' }, cb('c3')]],
      ['registerButton', [{ name: 'A2', icon: 'j', iconType: 'html', location: 'hamburger', id: 'b1' }, cb('c4')]],
      ['registerButton', [{ name: 'D', icon: 'i', iconType: 'bogus' }, cb('c5')]],
      ['registerButton', [{ name: '', icon: 'i', iconType: 'none' }, cb('c6')]],
      ['registerButton', [{ name: 'E', icon: 5, iconType: 'none' }, cb('c7')]],
      ['registerButton', [{ name: 'F', icon: 'i', iconType: 'none', location: 'nowhere' }, cb('c8')]],
    ]),
  }), (o) => {
    expect(o.stores.chat.length + o.stores.hamburger.length + o.stores.floating.length).toBe(3)
  })

  same('채팅 패널: 넣기, 같은 id 바꾸기, 거르기(스크립트 제거), 지우기, 잘못된 내용', () => ({
    plugins: [me('Panel')],
    steps: calls([
      ['setChatPanel', ['<b>hi</b><script>alert(1)</script><img src=x onerror=alert(1)>', { id: 'p1', className: 'cls <b>x</b>' }]],
      ['setChatPanel', ['<i>second</i>']],
      ['setChatPanel', ['<i>changed</i>', { id: 'p1' }]],
      ['setChatPanel', ['<u>x</u>', { id: 'p2', className: 5 }]],
      ['setChatPanel', [null, { id: 'p2' }]],
      ['setChatPanel', ['', { id: 'nothing' }]],
      ['setChatPanel', [5]],
      ['unregisterUIPart', ['p1']],
    ]),
  }), (o) => {
    expect(o.stores.panels.length).toBeGreaterThanOrEqual(1)
  })

  same('본문 가로채기: 허락(replacer) 후 등록하고 해제한다. 거절하면 null', () => ({
    plugins: [me('Body')],
    answers: ['yes'],
    steps: calls([['registerBodyIntercepter', [cb('c1')]], ['registerBodyIntercepter', [cb('c2')]], ['unregisterBodyIntercepter', ['not-an-id']]]),
  }), (o) => {
    expect(o.stores.body).toHaveLength(2)
  })

  same('본문 가로채기: 거절하면 null 이고 등록되지 않는다', () => ({
    plugins: [me('BodyNo')],
    answers: ['no'],
    steps: calls([['registerBodyIntercepter', [cb('c1')]]]),
  }), (o) => {
    expect(o.stores.body).toHaveLength(0)
  })

  same('등록한 모든 것은 플러그인을 내릴 때 사라진다', () => ({
    plugins: [me('Gone')],
    answers: ['yes'],
    steps: [
      ...calls([
        ['registerSetting', ['S', cb('c1')]], ['registerButton', [{ name: 'B', icon: '', iconType: 'none', location: 'chat' }, cb('c2')]],
        ['registerButton', [{ name: 'B2', icon: '', iconType: 'none' }, cb('c3')]], ['setChatPanel', ['<b>x</b>']], ['registerBodyIntercepter', [cb('c4')]],
        ['onUnload', [cb('u1')]],
      ]),
      { unload: true } as Step,
    ],
  }), (o) => {
    expect(o.stores.settings).toHaveLength(0)
    expect(o.stores.panels).toHaveLength(0)
    expect(o.messages[0].some((m) => m.type === 'INVOKE_CALLBACK')).toBe(true)
  })
})

describe('플러그인 사이 채널 (v3.svelte.ts:1480-1503)', () => {
  const A = me('ChanA')
  const B = me('ChanB')
  A.allowedIPC = [B.name]
  B.allowedIPC = [A.name]
  const C = me('ChanC')

  same('받는 쪽이 듣고 있고 서로 허용하면 콜백이 불린다. 허용하지 않거나 없는 플러그인이면 경고', () => ({
    plugins: [A, B, C],
    steps: [
      { call: 'addPluginChannelListener', args: ['ch', cb('l1')], to: 1 },
      { call: 'postPluginChannelMessage', args: [B.name, 'ch', { x: 1 }], to: 0 },
      { call: 'postPluginChannelMessage', args: [B.name, 'other', 1], to: 0 },
      { call: 'postPluginChannelMessage', args: [B.name, 'ch', 2], to: 2 },
      { call: 'postPluginChannelMessage', args: ['Ghost', 'ch', 3], to: 0 },
      { call: 'postPluginChannelMessage', args: [C.name, 'ch', 4], to: 0 },
      { call: 'postPluginChannelMessage', args: [A.name, 'ch', 5], to: 1 },
    ],
  }), (o) => {
    expect(o.messages[1].filter((m) => m.type === 'INVOKE_CALLBACK')).toHaveLength(1)
    expect(o.messages[1].find((m) => m.type === 'INVOKE_CALLBACK')?.args).toEqual([{ x: 1 }, { sender: A.name, channel: 'ch' }])
    expect(o.logs.filter((l) => l.startsWith('warn')).length).toBe(3)
  })
})

describe('저장소 API (v3.svelte.ts:1352-1378, 1307)', () => {
  same('safeLocalStorage 계열: 넣기, 꺼내기, 목록, 위치로 찾기, 개수, 지우기, 비우기', () => ({
    plugins: [me('Local')],
    steps: calls([
      ['_keysSafeLocalStorage'], ['_lengthSafeLocalStorage'], ['_keySafeLocalStorage', [0]],
      ['_setSafeLocalStorage', ['a', '1']], ['_setSafeLocalStorage', ['b', 'two']], ['_setSafeLocalStorage', ['e', '']],
      ['_getSafeLocalStorage', ['a']], ['_getSafeLocalStorage', ['e']], ['_getSafeLocalStorage', ['none']],
      ['_keysSafeLocalStorage'], ['_lengthSafeLocalStorage'], ['_keySafeLocalStorage', [1]], ['_keySafeLocalStorage', [9]],
      ['_removeSafeLocalStorage', ['a']], ['_keysSafeLocalStorage'], ['_clearSafeLocalStorage'], ['_keysSafeLocalStorage'], ['_lengthSafeLocalStorage'],
    ]),
  }), (o) => {
    expect(results(o).length).toBe(18)
  })

  same('getLocalPluginStorage: 참조로 나가고, 참조로 넣기·꺼내기·목록·지우기·비우기', () => ({
    plugins: [me('Forage')],
    steps: [
      { call: 'getLocalPluginStorage', args: [] },
      { inst: 'x', id: 'ref_1', method: 'keys', args: [] },
      { inst: 'x', id: 'ref_1', method: 'setItem', args: ['a', { n: [1, 2], s: 'x' }] },
      { inst: 'x', id: 'ref_1', method: 'setItem', args: ['bytes', new Uint8Array([1, 2, 3])] },
      { inst: 'x', id: 'ref_1', method: 'setItem', args: ['u', undefined] },
      { inst: 'x', id: 'ref_1', method: 'getItem', args: ['a'] },
      { inst: 'x', id: 'ref_1', method: 'getItem', args: ['bytes'] },
      { inst: 'x', id: 'ref_1', method: 'getItem', args: ['u'] },
      { inst: 'x', id: 'ref_1', method: 'getItem', args: ['none'] },
      { inst: 'x', id: 'ref_1', method: 'keys', args: [] },
      { inst: 'x', id: 'ref_1', method: 'removeItem', args: ['a'] },
      { inst: 'x', id: 'ref_1', method: 'keys', args: [] },
      { inst: 'x', id: 'ref_1', method: 'clear', args: [] },
      { inst: 'x', id: 'ref_1', method: 'keys', args: [] },
      { inst: 'x', id: 'ref_1', method: 'nope', args: [] },
    ],
  }))
})

describe('기타 API (v3.svelte.ts:1277-1333, 1338-1400)', () => {
  same('log, getRuntimeInfo, 내부 목록, 알림', () => ({
    plugins: [me('Misc')],
    answers: ['yes', 'no'],
    steps: calls([
      ['log', ['hello']], ['log', ['']], ['getRuntimeInfo'], ['_getAliases'], ['_getPropertiesForInitialization'], ['_getOldKeys'],
      ['alert', ['a notice']], ['alertConfirm', ['sure?']], ['alertConfirm', ['again?']], ['alertError', ['bad thing']], ['saveSecretHeader', ['k', 'v']],
    ]),
  }), (o) => {
    expect(o.asks).toEqual(['sure?', 'again?'])
    expect(o.notices.length).toBeGreaterThanOrEqual(2)
  })

  same('getFetchLogs: 허락 후 주소는 출처와 경로만, 허락이 없으면 null', () => ({
    plugins: [me('Logs')],
    answers: ['yes'],
    fetchLogs: [{ url: 'https://x.example/a/b?q=secret#h', body: 'b', status: 200, response: 'r' }, { url: 'http://localhost:3000/c', status: 404 }],
    steps: calls([['getFetchLogs']]),
  }), (o) => {
    expect((resp(o, 0, 'r1')?.result as any[])[0].url).toBe('https://x.example/a/b')
  })

  same('getFetchLogs: 거절', () => ({
    plugins: [me('LogsNo')],
    answers: ['no'],
    fetchLogs: [{ url: 'https://x.example/a' }],
    steps: calls([['getFetchLogs']]),
  }), (o) => {
    expect(results(o)).toEqual([{ result: null }])
  })

  same('getFetchLogs: 주소가 잘못된 기록이 있으면 오류', () => ({
    plugins: [me('LogsBad')],
    answers: ['yes'],
    fetchLogs: [{ url: 'not a url' }],
    steps: calls([['getFetchLogs']]),
  }))

  same('getRootDocument: 허락(mainDom)을 묻고, 거절하면 null', () => ({
    plugins: [me('Root')],
    answers: ['no'],
    steps: calls([['getRootDocument']]),
  }), (o) => {
    expect(o.asks).toHaveLength(1)
    expect(results(o)).toEqual([{ result: null }])
  })

  same('onUnload 콜백은 내릴 때 불린다', () => ({
    plugins: [me('Unl')],
    steps: [...calls([['onUnload', [cb('u1')]], ['onUnload', [cb('u2')]]]), { unload: true } as Step],
  }), (o) => {
    expect(o.messages[0].filter((m) => m.type === 'INVOKE_CALLBACK')).toHaveLength(2)
  })

  same('번역 캐시 조회, 모르는 메서드', () => ({
    plugins: [me('Trans')],
    steps: calls([['searchTranslationCache', ['part']], ['getTranslationCache', ['key']], ['notAnApi'], ['_getPluginStorageNope']]),
  }), (o) => {
    expect(o.calls.map((c) => c.name)).toEqual(['searchLLMCache', 'getLLMCache'])
  })
})

describe('인레이 API (v3.svelte.ts:775-780, 874-884)', () => {
  same('readInlay, createInlay: 허락(inlay) 후 바깥 호출로 나간다. 잘못된 데이터는 오류', () => ({
    plugins: [me('Inlay')],
    answers: ['yes'],
    steps: calls([
      ['readInlay', ['id-1']], ['createInlay', ['data:image/png;base64,AA==', { name: 'pic' }]], ['createInlay', [new Uint8Array([1, 2, 3])]],
      ['createInlay', [123]], ['createInlay', [{ a: 1 }]], ['createInlay', ['data:x', {}]],
    ]),
  }), (o) => {
    expect(o.asks).toHaveLength(1)
    expect(o.calls.map((c) => c.name)).toEqual(['getInlayAsset', 'createInlayFromData', 'createInlayFromData', 'createInlayFromData'])
  })

  same('인레이: 거절하면 null 이고 바깥 호출이 없다. 데이터 검사는 권한 전에 한다', () => ({
    plugins: [me('InlayNo')],
    answers: ['no'],
    steps: calls([['readInlay', ['id-1']], ['createInlay', ['data:x']], ['createInlay', [5]]]),
  }), (o) => {
    expect(o.calls).toHaveLength(0)
  })
})

describe('캐릭터 API (v3.svelte.ts:946-1018)', () => {
  const chars = () => [
    { chaId: 'c1', name: 'Alice', firstMessage: 'hi', chatPage: 0, chats: [{ message: [{ role: 'user', data: 'a', time: 1 }], note: '', name: 'chat1', localLore: [{ key: 'lk', comment: 'lc', content: 'lx', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false }], id: 'chat-1' }, { message: [], note: '', name: 'chat1b', localLore: [], id: 'chat-1b' }], globalLore: [{ key: 'k', comment: 'c', content: 'x', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false }], type: 'character' },
    { chaId: 'c2', name: 'Bob', firstMessage: 'yo', chatPage: 1, chats: [{ message: [], note: '', name: 'chat2', localLore: [], id: 'chat-2' }, { message: [], note: '', name: 'chat2b', localLore: [], id: 'chat-2b' }], type: 'character' },
  ]

  same('읽기 API: 현재 캐릭터, 번호로 찾기, 현재 번호, 현재 로어북', () => ({
    plugins: [me('Chars')],
    db: { characters: chars() },
    steps: calls([
      ['getChar'], ['getCharacter'], ['getCharacterFromIndex', [0]], ['getCharacterFromIndex', [1]], ['getCharacterFromIndex', [5]], ['getCharacterFromIndex', [-1]],
      ['getChatFromIndex', [0, 1]], ['getChatFromIndex', [1, 0]], ['getChatFromIndex', [0, 9]], ['getChatFromIndex', [9, 0]],
      ['getCurrentCharacterIndex'], ['getCurrentChatIndex'], ['getCurrentLorebookEntries'],
    ]),
  }), (o) => {
    expect((resp(o, 0, 'r1')?.result as any).name).toBe('Alice')
  })

  same('읽기 API: 다른 캐릭터를 고르면 그 캐릭터를 읽는다. 고른 캐릭터가 없으면', () => ({
    plugins: [me('Chars2')],
    db: { characters: chars() },
    steps: [
      { state: { selectedCharID: 1 } },
      ...calls([['getChar'], ['getCurrentCharacterIndex'], ['getCurrentChatIndex'], ['getCurrentLorebookEntries']]),
      { state: { selectedCharID: 7 } },
      ...calls([['getCurrentLorebookEntries'], ['getCurrentChatIndex'], ['getCurrentCharacterIndex']]),
    ],
  }))

  same('쓰기 API: 허락(dbWrite) 후 DB 가 바뀐다', () => ({
    plugins: [me('CharsW')],
    db: { characters: chars() },
    answers: ['yes'],
    steps: calls([
      ['setChar', [{ ...chars()[0], name: 'Alice2' }]],
      ['setCharacter', [{ ...chars()[0], name: 'Alice3' }]],
      ['setCharacterToIndex', [1, { ...chars()[1], name: 'Bob2' }]],
      ['setCharacterToIndex', [9, { name: 'ghost' }]],
      ['setChatToIndex', [0, 1, { message: [], note: 'n', name: 'replaced', localLore: [], id: 'chat-x' }]],
      ['setChatToIndex', [0, 9, { name: 'ghost' }]],
      ['setChatToIndex', [9, 0, { name: 'ghost' }]],
    ]),
  }), (o) => {
    expect(o.asks).toHaveLength(1)
    expect((o.db.characters as any[])[1].name).toBe('Bob2')
  })

  same('쓰기 API: 거절하면 아무것도 바뀌지 않는다', () => ({
    plugins: [me('CharsWNo')],
    db: { characters: chars() },
    answers: ['no'],
    steps: calls([['setChar', [{ name: 'x' }]], ['setCharacterToIndex', [0, { name: 'x' }]], ['setChatToIndex', [0, 0, { name: 'x' }]]]),
  }), (o) => {
    expect((o.db.characters as any[])[0].name).toBe('Alice')
  })

  same('parseRisuChat 의 검사 오류', () => ({
    plugins: [me('Parse')],
    db: { characters: chars() },
    steps: [
      ...calls([['parseRisuChat', ['{{user}}', { messageIndex: 99 }]], ['parseRisuChat', ['x', { messageIndex: -2 }]], ['parseRisuChat', ['x', { messageIndex: 1.5 }]]]),
      { state: { selectedCharID: 9 } },
      ...calls([['parseRisuChat', ['x']]]),
    ],
  }), (o) => {
    expect(results(o).map((r) => (r as any).error)).toEqual(['Invalid messageIndex: 99', 'Invalid messageIndex: -2', 'Invalid messageIndex: 1.5', 'No character selected'])
  })
})

describe('색·글자 테마 API (v3.svelte.ts:790-870)', () => {
  const scheme = { bgcolor: '#111', darkbg: '#222', borderc: '#333', selected: '#444', draculared: '#555', textcolor: '#666', textcolor2: '#777', darkBorderc: '#888', darkbutton: '#999', type: 'dark' }
  same('색 테마: 이름으로 바꾸기, 검사, 사용자 지정, 읽기', () => ({
    plugins: [me('Color')],
    steps: calls([
      ['getColorScheme'], ['changeColorScheme', ['dracula']], ['setColorScheme', [{ ...scheme, type: 'purple' }]], ['setColorScheme', [{ ...scheme, bgcolor: 5 }]],
      ['setColorScheme', [{}]], ['setColorScheme', [scheme]], ['getColorScheme'], ['setColorScheme', [{ ...scheme, type: 'light' }]], ['getColorScheme'],
    ]),
    dbKeys: [...DB_KEYS_DEFAULT],
  }), (o) => {
    expect(o.calls.map((c) => c.name)).toContain('updateColorScheme')
  })

  const text = { FontColorStandard: 'a', FontColorBold: 'b', FontColorItalic: 'c', FontColorItalicBold: 'd', FontColorQuote1: 'e', FontColorQuote2: 'f' }
  same('글자 테마: 이름 검사, 사용자 지정, 읽기', () => ({
    plugins: [me('Text')],
    steps: calls([
      ['getTextTheme'], ['changeTextTheme', ['highcontrast']], ['changeTextTheme', ['standard']], ['changeTextTheme', ['neon']], ['changeTextTheme', ['custom']],
      ['setCustomTextTheme', [{ ...text, FontColorBold: 1 }]], ['setCustomTextTheme', [{}]], ['setCustomTextTheme', [text]], ['getTextTheme'],
    ]),
  }), (o) => {
    expect(o.calls.map((c) => c.name)).toContain('updateTextThemeAndCSS')
  })
})

describe('AI 요청과 채팅 보내기 API (v3.svelte.ts:1403-1478)', () => {
  const chars = () => [{ chaId: 'c1', name: 'Alice', firstMessage: 'hi', chatPage: 0, chats: [{ message: [], note: '', name: 'chat1', localLore: [], id: 'chat-1' }], type: 'character' }]
  same('runLLMModel: 플러그인 모델 차단 여부(allowPlugins)를 blockPlugins 로 바꿔 요청한다', () => ({
    plugins: [me('Llm')],
    steps: calls([
      ['runLLMModel', [{ mode: 'model', messages: [{ role: 'user', content: 'x' }] }]],
      ['runLLMModel', [{ mode: 'otherAx', messages: [], staticModel: 'gpt4', allowPlugins: true }]],
      ['runLLMModel', [{ mode: 'model', messages: [], allowPlugins: false }]],
    ]),
  }), (o) => {
    expect(o.calls.map((c) => (c.args as any)[0].blockPlugins)).toEqual([true, false, true])
  })

  same('sendChat: 허락 후 메시지를 더하고 채팅을 시작한다', () => ({
    plugins: [me('Send')],
    db: { characters: chars() },
    answers: ['yes'],
    steps: calls([['sendChat', ['hello there']], ['sendChat', ['']]]),
  }), (o) => {
    expect((o.db.characters as any[])[0].chats[0].message).toEqual([{ role: 'user', data: 'hello there', time: T0 }])
    expect(o.calls.map((c) => c.name)).toEqual(['sendChat', 'sendChat'])
  })

  same('sendChat: 거절, 글이 아님, 이미 채팅 중, 캐릭터 없음', () => ({
    plugins: [me('SendErr')],
    db: { characters: chars() },
    answers: ['yes'],
    steps: [
      ...calls([['sendChat', [5]]]),
      { state: { doingChat: true } },
      ...calls([['sendChat', ['x']]]),
      { state: { doingChat: false, selectedCharID: 9 } },
      ...calls([['sendChat', ['x']]]),
    ],
  }), (o) => {
    expect(results(o).map((r) => (r as any).error)).toEqual(['Message must be a string', 'A chat is already in progress', 'No character selected'])
  })

  same('sendChat: 허락을 거절하면 false', () => ({
    plugins: [me('SendNo')],
    db: { characters: chars() },
    answers: ['no'],
    steps: calls([['sendChat', ['x']]]),
  }), (o) => {
    expect(results(o)).toEqual([{ result: false }])
  })

  same('sendChat: 플러그인 모델이 골라져 있으면 막는다', () => ({
    plugins: [me('SendPm')],
    db: { characters: chars(), aiModel: 'pluginmodel:::PM' },
    answers: ['yes'],
    steps: calls([['addProvider', ['PM', cb('c1')]], ['sendChat', ['x']]]),
  }), (o) => {
    expect(results(o).map((r) => (r as any).error)).toContain('Sending chat with plugin-based model is currently blocked')
  })
})

describe('확장 API: TTS, MCP, 설치 (v3.svelte.ts:732-745, 1262-1263)', () => {
  same('TTS 훅과 MCP 등록은 내릴 때 해제된다', () => ({
    plugins: [me('Ext')],
    steps: [
      ...calls([
        ['addTTSPreprocessor', [cb('t1')]], ['addTTSPostprocessor', [cb('t2')]],
        ['registerMCP', [{ identifier: 'srv', name: 'Srv', version: '1', description: 'd' }, cb('g1'), cb('g2')]], ['unregisterMCP', ['srv']],
      ]),
      { unload: true } as Step,
    ],
  }), (o) => {
    expect(o.calls.map((c) => c.name)).toEqual(['registerTTSPreprocessor', 'registerTTSPostprocessor', 'registerMCPModule', 'unregisterMCPModule', 'unregisterTTSPreprocessor', 'unregisterTTSPostprocessor'])
  })

  same('installPlugin: 3.0 이 아니면 건너뛰고 새 것은 묻고 같은 코드가 이미 있으면 건너뛴다', () => {
    const p = me('Inst')
    const mk = (name: string, script: string, version: any = '3.0') => ({ name, script, version, arguments: {}, realArg: {}, customLink: [], argMeta: {}, enabled: true })
    return {
      plugins: [p],
      answers: ['yes', 'no', 'yes'],
      steps: calls([['installPlugin', [[mk('NewOne', 's1'), mk('Old', 's2', '2.1'), mk(p.name, 'changed'), mk('Another', 's3'), mk(p.name, `//scenario script of ${p.name}\n`)]]]]),
    }
  }, (o) => {
    expect(o.asks).toHaveLength(3)
  })
})
