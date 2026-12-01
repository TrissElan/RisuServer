// 플러그인 머리말 해석과 가져오기 교차 확인.
// 원본: reference/src/ts/plugins/plugins.svelte.ts 의 importPlugin(129-415), createBlankPlugin(38-49)
// 이 프로젝트: src/engine/plugin/manifest/importPlugin.ts, parseHeader.ts
// 원본 importPlugin 을 그대로 실행한다. 같은 코드 글과 같은 시작 DB 에 대해
// (1) DB 에 들어간 플러그인 데이터(필드와 값, 필드 순서), (2) 뜬 오류·확인 알림, (3) 핫리로드 목록, (4) 남긴 경고·오류 로그, (5) loadPlugins 를 부른 횟수가 같은지 본다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 알림·확인창(helpers/ui.ts), 파일 고르기(helpers/ui.ts). 원본 loadPlugins 는 그대로 돌고(happy-dom 의 iframe 은 플러그인 코드를 실행하지 않는다) 매번 내려 준다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPluginImporter } from '../src/engine/plugin/manifest/importPlugin'
import { languageFor } from '../src/shared/lang'
import type { RisuPlugin } from '../src/domain/plugin'
import { plainJson, recordedLogger, tapConsole } from './helpers/pluginCommon'
import { prepareOriginalDb } from './helpers/originalDb'
import { alertHistory, installAlertFake, queueAnswer, queueFileChoice } from './helpers/ui'

const orig = await import('src/ts/plugins/plugins.svelte')
const v3 = await import('src/ts/plugins/apiV3/v3.svelte')
const stores = await import('src/ts/stores.svelte')

await installAlertFake()

interface Case {
  label: string
  code: string | null
  argu?: any
  existing?: RisuPlugin[]
  // 확인창 답(뜨는 순서대로)
  answers?: string[]
  // 파일 고르기(원본 importPlugin(null))
  file?: { name: string; bytes: Uint8Array }
  // 원본에서 DB 에 플러그인이 들어가는지(true), 들어가지 않는지(false). 헛되이 같아지는 것을 막는다.
  stored?: boolean
  // 오류 알림이나 로그가 한 번이라도 나와야 하는 경우(true)
  fails?: boolean
}

interface Outcome {
  plugins: any[]
  pluginKeys: string[][]
  alerts: { type: string; msg: string }[]
  hot: string[]
  logs: string[]
  loadCalls: number
}

const header = (...lines: string[]) => lines.join('\n')
const base = (...extra: string[]) => header('//@name Demo', '//@api 3.0', ...extra, 'Risuai.log("x")')
const existing = (name = 'Demo', extra: Partial<RisuPlugin> = {}): RisuPlugin => ({
  name, script: '//old', arguments: {}, realArg: {}, version: '3.0', customLink: [], argMeta: {}, enabled: true, versionOfPlugin: '1.0.0', ...extra,
})

const KEEP = /^(Plugin API version|Hot-reload plugin|Imported plugin)/

async function runOriginal(c: Case): Promise<Outcome> {
  await prepareOriginalDb({ plugins: structuredClone(c.existing ?? []) })
  stores.hotReloading.splice(0)
  for (const a of c.answers ?? []) queueAnswer(a)
  if (c.file) queueFileChoice(c.file.name, c.file.bytes)
  const mark = alertHistory.length
  const tap = tapConsole()
  try {
    await orig.importPlugin(c.code as any, c.argu)
    // 가져오기 끝에서 기다리지 않고 부르는 loadPlugins 가 끝나게 한다
    await new Promise((r) => setTimeout(r, 30))
  } finally {
    tap.restore()
  }
  const dbm = await import('src/ts/storage/database.svelte')
  const db = dbm.getDatabase()
  const plugins = plainJson(db.plugins)
  const pluginKeys = db.plugins.map((p: any) => Object.keys(p))
  const alerts = alertHistory.slice(mark).filter((a) => a.type === 'error' || a.type === 'ask').map((a) => ({ type: a.type, msg: a.msg }))
  // 원본 alertError 는 알림을 띄우기 전에 같은 글을 console.error 로도 찍는다(alert.ts:31-32). 이것은 알림창 쪽 일이므로 뺀다.
  const alertTexts = new Set(alerts.filter((a) => a.type === 'error').map((a) => a.msg))
  const logs = tap.lines.filter((l) => KEEP.test(l.text) || (l.level === 'error' && !alertTexts.has(l.text))).map((l) => `${l.level} ${l.text}`)
  const loadCalls = tap.lines.filter((l) => l.level === 'log' && l.text === 'Loading plugins...').length
  return { plugins, pluginKeys, alerts, hot: [...stores.hotReloading], logs, loadCalls }
}

async function runProject(c: Case): Promise<Outcome> {
  const db = { plugins: structuredClone(c.existing ?? []) }
  const hotState: string[] = []
  const alerts: Outcome['alerts'] = []
  const answers = [...(c.answers ?? [])]
  const rec = recordedLogger()
  let loadCalls = 0
  const importer = createPluginImporter({
    getDatabase: () => db,
    setDatabaseLite: () => {},
    dialog: {
      alertError: (msg: string | Error) => { alerts.push({ type: 'error', msg: String(msg) }) },
      alertConfirm: async (msg: string) => {
        alerts.push({ type: 'ask', msg })
        return answers.shift() === 'yes'
      },
    } as any,
    getLanguage: () => languageFor('en'),
    logger: rec.logger,
    hotReloading: { get: () => hotState, set: (v) => { hotState.splice(0, hotState.length, ...v) } },
    loadPlugins: async () => { loadCalls++ },
  })
  if (!c.code) {
    const f = c.file as { name: string; bytes: Uint8Array }
    await importer.importPluginFile({ name: f.name, data: f.bytes }, c.argu)
  } else {
    await importer.importPlugin(c.code, c.argu)
  }
  await new Promise((r) => setTimeout(r, 30))
  const logs = rec.lines.filter((l) => KEEP.test(l.text) || l.level === 'error').map((l) => `${l.level} ${l.text}`)
  return { plugins: plainJson(db.plugins), pluginKeys: db.plugins.map((p: any) => Object.keys(p)), alerts, hot: hotState, logs, loadCalls }
}

afterEach(async () => {
  await v3.loadV3Plugins([])
})

beforeEach(() => {
  alertHistory.length = 0
})

function run(c: Case) {
  it(c.label, async () => {
    const expected = await runOriginal(c)
    const actual = await runProject(c)
    expect(actual).toEqual(expected)
    if (c.stored !== undefined) {
      const had = expected.plugins.length - (c.existing?.length ?? 0)
      expect(had > 0 || JSON.stringify(expected.plugins) !== JSON.stringify(c.existing ?? []), '원본 DB 변화').toBe(c.stored)
    }
    if (c.fails !== undefined) {
      expect(expected.alerts.some((a) => a.type === 'error') || expected.logs.some((l) => l.startsWith('error')), '원본이 실패를 알렸는가').toBe(c.fails)
    }
  })
}

describe('정상 머리말', () => {
  run({ label: '이름과 3.0 만 있는 가장 짧은 플러그인', code: base(), stored: true, fails: false })
  run({ label: '표시 이름', code: base('//@display-name Pretty Name'), stored: true, fails: false })
  run({ label: '정수 인자와 글 인자', code: base('//@arg count int', '//@arg title string'), stored: true, fails: false })
  run({ label: '@risu-arg 도 인자로 읽는다', code: base('//@risu-arg x int'), stored: true, fails: false })
  run({ label: '인자 설명(메타)이 있는 인자', code: base('//@arg mode string {{min::3}} {{max}} 설명 글'), stored: true, fails: false })
  run({ label: '인자 설명만 있는 인자', code: base('//@arg mode string just a description'), stored: true, fails: false })
  run({ label: '링크: 설명 있음', code: base('//@link https://example.com 문서 링크'), stored: true, fails: false })
  run({ label: '링크: 설명 없음', code: base('//@link https://example.com'), stored: true, fails: false })
  run({ label: '링크 여러 개', code: base('//@link https://a.example.com A', '//@link https://b.example.com'), stored: true, fails: false })
  run({ label: '업데이트 주소와 버전', code: base('//@update-url https://example.com/p.js', '//@version 1.2.3'), stored: true, fails: false })
  run({ label: '버전만 있고 업데이트 주소는 없음', code: base('//@version 0.0.1'), stored: true, fails: false })
  run({ label: '허용 IPC 목록', code: base('//@allowed-ipc a b', '//@allowed-ipc c'), stored: true, fails: false })
  run({ label: '@api 줄에 여러 판: 지원하지 않는 판은 경고만', code: header('//@name Demo', '//@api 9.9 3.0', 'x()'), stored: true, fails: false })
  run({ label: '@name 앞뒤 공백', code: header('//@name    Spaced Name   ', '//@api 3.0'), stored: true, fails: false })
  run({ label: '모든 머리말을 한꺼번에', code: header('//@name Full', '//@display-name Full Plugin', '//@api 3.0', '//@arg a int', '//@arg b string x', '//@link https://x.example.com hi', '//@update-url https://x.example.com/f.js', '//@version 2.0.0', '//@allowed-ipc one two', 'code()'), stored: true, fails: false })
  run({ label: 'CRLF 줄바꿈(줄 끝에 \\r 이 남는다)', code: '//@name Crlf\r\n//@api 3.0\r\n//@display-name Shown\r\ncode()', stored: true })
  run({ label: '@name 이 두 번: 뒤의 것이 이긴다', code: header('//@name First', '//@name Second', '//@api 3.0'), stored: true, fails: false })
  run({ label: '새 플러그인 만들기 틀', code: header('//@name New Plugin', '//@display-name New Plugin Display Name', '//@api 3.0', '//@arg example_arg string', '', 'Risuai.log("Hello from New Plugin!");'), stored: true, fails: false })
})

describe('잘못된 머리말: 오류 알림과 DB', () => {
  run({ label: '@name 이 없다', code: header('//@api 3.0', 'x()'), stored: false, fails: true })
  run({ label: '@name 뒤가 비어 있다', code: header('//@name', '//@api 3.0'), stored: false, fails: true })
  run({ label: '@api 가 없다(2.0 으로 본다)', code: header('//@name Demo', 'x()'), stored: false, fails: true })
  run({ label: '@api 2.0', code: header('//@name Demo', '//@api 2.0'), stored: false, fails: true })
  run({ label: '@api 2.1', code: header('//@name Demo', '//@api 2.1'), stored: false, fails: true })
  run({ label: '지원하지 않는 판만 있다(경고 뒤 2.0 오류)', code: header('//@name Demo', '//@api 9.9 8.8'), stored: false, fails: true })
  run({ label: '@display-name 이 비어 있다', code: base('//@display-name'), stored: false, fails: true })
  run({ label: '@link 가 비어 있다', code: base('//@link'), stored: false, fails: true })
  run({ label: '@link 가 https 가 아니다', code: base('//@link http://example.com x'), stored: false, fails: true })
  run({ label: '@arg 인자 이름만 있다', code: base('//@arg count'), stored: false, fails: true })
  run({ label: '@arg 인자 형식을 모른다', code: base('//@arg count float'), stored: false, fails: true })
  run({ label: '@update-url 이 https 가 아니다', code: base('//@update-url http://example.com/x.js', '//@version 1.0.0'), stored: false, fails: true })
  run({ label: '@update-url 이 주소가 아니다', code: base('//@update-url not a url', '//@version 1.0.0'), stored: false, fails: true })
  run({ label: '@update-url 만 있고 @version 이 없다', code: base('//@update-url https://example.com/x.js'), stored: false, fails: true })
  run({ label: '@version 이 0.0.1 보다 낮다', code: base('//@version 0.0.0'), stored: false, fails: true })
  run({ label: '@version 이 500바이트 뒤에 있다', code: header('//@name Demo', '//@api 3.0', '//' + 'x'.repeat(600), '//@version 1.0.0'), stored: false, fails: true })
  run({ label: '@version 이 한글 때문에 500바이트를 넘는다', code: header('//@name Demo', '//@api 3.0', '//' + '가'.repeat(170), '//@version 1.0.0'), stored: false, fails: true })
  run({ label: '@allowed-ipc 뒤가 비어 있다', code: base('//@allowed-ipc'), stored: false, fails: true })
  run({ label: '빈 글(원본은 파일 고르기로 간다)', code: '', file: { name: 'a.js', bytes: new TextEncoder().encode(base()) }, stored: true })
  run({ label: '@name 만 있고 나머지 오류: 앞선 경고는 그대로', code: header('//@name Demo', '//@api 9.9', '//@link http://x'), stored: false, fails: true })
})

describe('같은 이름이 있을 때', () => {
  run({ label: '같은 이름: 갱신할지 묻고 예이면 바꾼다', code: base(), existing: [existing()], answers: ['yes'], stored: true })
  run({ label: '같은 이름: 아니오이면 그대로 둔다', code: base(), existing: [existing()], answers: ['no'] })
  run({ label: '다른 이름이면 묻지 않고 더한다', code: base(), existing: [existing('Other')], stored: true })
  run({ label: '갱신(isUpdate): 묻지 않고 바꾼다', code: base(), argu: { isUpdate: true }, existing: [existing()], stored: true })
  run({ label: '갱신(isUpdate)인데 기존에 없으면 더하지 않는다', code: base(), argu: { isUpdate: true }, existing: [], stored: false })
  run({ label: '갱신 중 이름이 바뀌면 거절한다', code: base(), argu: { isUpdate: true, originalPluginName: 'Other' }, existing: [existing('Other')], stored: false, fails: true })
  run({ label: '갱신 중 이름이 같으면 통과한다', code: base(), argu: { isUpdate: true, originalPluginName: 'Demo' }, existing: [existing('Demo')], stored: true })
  run({ label: '이름 바뀜 검사는 isUpdate 가 아니어도 한다', code: base(), argu: { originalPluginName: 'Other' }, existing: [], stored: false, fails: true })
  run({ label: '기존 플러그인이 여럿일 때 이름이 같은 자리만 바뀐다', code: base('//@display-name N'), existing: [existing('A'), existing('Demo'), existing('B')], answers: ['yes'], stored: true })
})

describe('핫리로드', () => {
  run({ label: '핫리로드 성공: 핫리로드 목록에 이름이 들어간다', code: base(), argu: { isHotReload: true }, stored: true, fails: false })
  run({ label: '핫리로드 갱신: 없던 플러그인도 더한다', code: base(), argu: { isHotReload: true, isUpdate: true }, existing: [], stored: true })
  run({ label: '핫리로드 갱신: 있던 플러그인은 바꾼다', code: base(), argu: { isHotReload: true, isUpdate: true }, existing: [existing()], stored: true })
  run({ label: '핫리로드 오류는 알림이 아니라 콘솔 오류다(이름 없음)', code: header('//@api 3.0'), argu: { isHotReload: true }, stored: false, fails: true })
  run({ label: '핫리로드 오류: 머리말 오류', code: base('//@arg x float'), argu: { isHotReload: true }, stored: false, fails: true })
  run({ label: '핫리로드 오류: 2.0', code: header('//@name Demo', '//@api 2.0'), argu: { isHotReload: true }, stored: false, fails: true })
  run({ label: '핫리로드 오류: 이름이 바뀜', code: base(), argu: { isHotReload: true, isUpdate: true, originalPluginName: 'Other' }, existing: [existing('Other')], stored: false, fails: true })
})

describe('타입스크립트', () => {
  run({ label: '타입스크립트는 변환해 저장한다', code: header('//@name Ts', '//@api 3.0', 'const a: number = 1; Risuai.log(String(a))'), argu: { isTypescript: true }, stored: true, fails: false })
  run({ label: '변환에 실패하면 오류를 알리고 원래 글로 계속한다', code: header('//@name Ts', '//@api 3.0', 'const a: = 1'), argu: { isTypescript: true }, stored: true, fails: true })
  run({ label: '타입스크립트가 아니면 변환하지 않는다', code: header('//@name Js', '//@api 3.0', 'const a: number = 1'), stored: true, fails: false })
})

describe('파일로 가져오기', () => {
  const body = base('//@display-name FromFile')
  const enc = (s: string) => new TextEncoder().encode(s)
  run({ label: '.js 파일', code: null, file: { name: 'p.js', bytes: enc(body) }, stored: true, fails: false })
  run({ label: '.ts 파일은 타입스크립트로 변환한다', code: null, file: { name: 'p.ts', bytes: enc(header('//@name Ts', '//@api 3.0', 'const a: number = 1')) }, stored: true, fails: false })
  run({ label: 'UTF-8 BOM 이 붙은 파일', code: null, file: { name: 'p.js', bytes: new Uint8Array([0xef, 0xbb, 0xbf, ...enc(body)]) }, stored: true, fails: false })
  run({ label: '줄 맨 앞마다 BOM 문자가 있어도 지운다', code: null, file: { name: 'p.js', bytes: enc('\uFEFF//@name Bom\n\uFEFF//@api 3.0\ncode()') }, stored: true, fails: false })
  run({ label: '한글 이름', code: null, file: { name: 'p.js', bytes: enc(header('//@name 한글 플러그인', '//@api 3.0')) }, stored: true, fails: false })
  run({ label: '잘못된 UTF-8 바이트', code: null, file: { name: 'p.js', bytes: new Uint8Array([...enc('//@name Bad\n//@api 3.0\n// '), 0xff, 0xfe, 0x0a]) }, stored: true })
})

describe('예외가 나면', () => {
  run({ label: 'argu 가 null 이면 TypeError 를 잡아 noData 오류를 알린다', code: base(), argu: null, stored: false, fails: true })
})

describe('createBlankPlugin', () => {
  it('새 플러그인 틀을 가져오는 것과 같다', async () => {
    const expected = await (async () => {
      await prepareOriginalDb({ plugins: [] })
      stores.hotReloading.splice(0)
      const tap = tapConsole()
      try {
        await orig.createBlankPlugin()
        await new Promise((r) => setTimeout(r, 30))
      } finally {
        tap.restore()
      }
      const dbm = await import('src/ts/storage/database.svelte')
      return plainJson(dbm.getDatabase().plugins)
    })()
    const db: any = { plugins: [] }
    const rec = recordedLogger()
    const importer = createPluginImporter({
      getDatabase: () => db,
      setDatabaseLite: () => {},
      dialog: { alertError: () => {}, alertConfirm: async () => true } as any,
      getLanguage: () => languageFor('en'),
      logger: rec.logger,
      hotReloading: { get: () => [], set: () => {} },
      loadPlugins: async () => {},
    })
    await importer.createBlankPlugin()
    expect(plainJson(db.plugins)).toEqual(expected)
    expect(expected).toHaveLength(1)
    expect(expected[0].name).toBe('New Plugin')
  })
})
