// 가져오기·내보내기 순수 함수의 원본 교차 확인: 로어북 파일, 정규식 파일, 주소로 가져오기.
// 원본: reference/src/ts/process/lorebook.svelte.ts:674-771, reference/src/ts/process/scripts.ts:30-66, reference/src/ts/characterCards.ts:430-654.
// 원본 함수를 그대로 실행한다. 가짜로 바꾸는 것은 파일 고르기(selectSingleFile), 내려받기(downloadFile), 알림창, 주소의 # 조각(location.hash), 바깥 fetch, importPreset(부르는 인자만 기록하고 원본 구현은 부르지 않는다) 뿐이다.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { importLorebookFile, buildLorebookExportFile, getLorebookTarget, LOREBOOK_EXPORT_FILE_NAME } from '../src/engine/lorebook/importExport'
import { convertExternalLorebook } from '../src/engine/lorebook/externalLorebook'
import { buildRegexExportFile, importRegexFile, REGEX_EXPORT_FILE_NAME } from '../src/engine/regex/regexFile'
import { classifyImportFileName, decodeImportModuleHash, decodeImportPresetHash, getFileNameFromResponse } from '../src/formats/card/import/urlImport'
import { parityFetch } from './helpers/fetch'
import { parityIds } from './helpers/ids'
import { plain } from './helpers/chatWorld'
import { blankChar, projectDialog, setOriginalWorld, settleAsync, settleSync, withOriginalDialog } from './helpers/pureWorld'

const origUtil: any = await import('src/ts/util')
const origGlobalApi: any = await import('src/ts/globalApi.svelte')
const origDbMod: any = await import('src/ts/storage/database.svelte')
const origModulesMod: any = await import('src/ts/process/modules')
const origLore: any = await import('src/ts/process/lorebook.svelte')
const origScripts: any = await import('src/ts/process/scripts')
const origCards: any = await import('src/ts/characterCards')
const { language } = (await import('src/lang')) as any

afterEach(() => {
  vi.restoreAllMocks()
  vi.stubGlobal('fetch', parityFetch)
})

const bytes = (v: unknown): Uint8Array => new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v))
const b64url = (b: Uint8Array | string) => encodeURIComponent(Buffer.from(typeof b === 'string' ? Buffer.from(b) : b).toString('base64'))

// 원본의 파일 고르기를 같은 바이트를 주는 가짜로 바꾼다(고른 파일이 없으면 data 가 없는 값)
function fakePick(data: Uint8Array | undefined) {
  vi.spyOn(origUtil, 'selectSingleFile').mockImplementation((async () => ({ name: 'picked', data })) as any)
}
// 원본의 내려받기를 받은 이름과 바이트를 기록하는 가짜로 바꾼다.
function fakeDownload(): { name: string; data: string }[] {
  const got: { name: string; data: string }[] = []
  vi.spyOn(origGlobalApi, 'downloadFile').mockImplementation((async (name: string, data: Uint8Array) => {
    got.push({ name, data: Buffer.from(data).toString('base64') })
  }) as any)
  return got
}

// ============================================================== 로어북
const riLore = {
  key: 'k1, k2', comment: 'c1', content: 'content one', mode: 'normal', insertorder: 100, alwaysActive: false, secondkey: '', selective: false,
}
const riLore2 = { ...riLore, key: 'z', comment: 'c2', content: 'content two', alwaysActive: true }
const cc = {
  entries: {
    a: { key: ['x', 'y'], comment: 'ca', content: 'A body', order: 5, constant: true, secondary_keys: ['s'], selective: true },
    b: { keys: ['kk'], name: 'nb', entry: 'B body', priority: 7, forceActivation: true },
    c: { keywords: ['w1', 'w2'], displayName: 'dc', text: 'C body', contextConfig: { budgetPriority: 9, prefix: '', suffix: '' } },
    d: {},
  },
}

describe('importLorebookFile', () => {
  const files: [string, Uint8Array | undefined][] = [
    ['RisuAI 로어북 파일', bytes({ type: 'risu', ver: 1, data: [riLore, riLore2] })],
    ['RisuAI 로어북 파일(data 가 빈 배열)', bytes({ type: 'risu', ver: 1, data: [] })],
    ['RisuAI 로어북 파일(data 없음)', bytes({ type: 'risu', ver: 1 })],
    ['외부(CC) 로어북 파일', bytes(cc)],
    ['외부 로어북 파일(entries 가 빈 객체)', bytes({ entries: {} })],
    ['risu 파일인데 entries 도 있음', bytes({ type: 'risu', data: [riLore], entries: cc.entries })],
    ['type 이 risu 가 아니고 entries 도 없음(아무것도 안 함)', bytes({ type: 'other', data: [riLore] })],
    ['깨진 JSON', bytes('{"type": "risu", ')],
    ['JSON 이 아닌 글', bytes('hello')],
    ['null JSON', bytes('null')],
    ['빈 파일', new Uint8Array(0)],
    ['잘못된 UTF-8', new Uint8Array([0xff, 0xfe, 0x7b])],
    ['고른 파일이 없음', undefined],
  ]
  for (const mode of ['global', 'local'] as const) {
    for (const [name, data] of files) {
      it(`${mode}: ${name}`, async () => {
        const base = blankChar('c0', { name: 'A', globalLore: [{ ...riLore, key: 'pre-g' }], chats: [{ message: [], note: '', name: 'Chat 1', localLore: [{ ...riLore, key: 'pre-l' }] }] })
        await setOriginalWorld({ characters: [structuredClone(base)] }, 0)
        fakePick(data)
        const o = await withOriginalDialog([], () => settleAsync(() => origLore.importLoreBook(mode)))
        const origChar = plain(origDbMod.getDatabase().characters[0])

        const char = structuredClone(base)
        const pd = projectDialog()
        const p = settleSync(() => {
          const target = getLorebookTarget(char, mode)
          const r = importLorebookFile(target, data)
          if (r.error !== undefined) pd.dialog.alertError(r.error as any)
        })
        expect({ result: p, dialog: pd.calls, char: plain(char) }).toEqual({ result: o.value, dialog: o.calls, char: origChar })
      })
    }
  }

  it('sglobal 은 원본처럼 파일을 고르기 전에 TypeError 가 난다', async () => {
    const base = blankChar('c0', { name: 'A' })
    await setOriginalWorld({ characters: [structuredClone(base)] }, 0)
    fakePick(bytes({ type: 'risu', data: [riLore] }))
    const o = await withOriginalDialog([], () => settleAsync(() => origLore.importLoreBook('sglobal')))
    const p = settleSync(() => getLorebookTarget(structuredClone(base), 'sglobal'))
    expect(p).toEqual(o.value)
    expect('err' in o.value && o.value.err.startsWith('TypeError')).toBe(true)
    expect(o.calls).toEqual([])
  })

  it('chatPage 가 두 번째 채팅을 가리키면 그 채팅의 로컬 로어북에 더한다', async () => {
    const chats = [
      { message: [], note: '', name: 'one', localLore: [] },
      { message: [], note: '', name: 'two', localLore: [{ ...riLore, key: 'second-pre' }] },
    ]
    const base = blankChar('c0', { name: 'A', chatPage: 1, chats })
    await setOriginalWorld({ characters: [structuredClone(base)] }, 0)
    fakePick(bytes({ type: 'risu', data: [riLore2] }))
    await withOriginalDialog([], () => origLore.importLoreBook('local'))
    const origChar = plain(origDbMod.getDatabase().characters[0])
    const char = structuredClone(base)
    importLorebookFile(getLorebookTarget(char, 'local'), bytes({ type: 'risu', data: [riLore2] }))
    expect(plain(char)).toEqual(origChar)
  })
})

describe('convertExternalLorebook', () => {
  it('원본이 파일에서 읽은 외부 로어북을 바꾼 결과와 같다(같은 파일을 원본 가져오기에 넣어 비교)', async () => {
    const base = blankChar('c0', { name: 'A' })
    await setOriginalWorld({ characters: [structuredClone(base)] }, 0)
    fakePick(bytes(cc))
    await withOriginalDialog([], () => origLore.importLoreBook('global'))
    const fromOrig = plain(origDbMod.getDatabase().characters[0].globalLore)
    expect(plain(convertExternalLorebook(cc.entries as any))).toEqual(fromOrig)
    expect(fromOrig).toHaveLength(4)
  })
  it('원본 함수를 직접 부른 결과와 같다', () => {
    expect(plain(convertExternalLorebook(cc.entries as any))).toEqual(plain(origLore.convertExternalLorebook(structuredClone(cc.entries))))
  })
})

describe('buildLorebookExportFile', () => {
  const base = blankChar('c0', {
    name: 'A',
    globalLore: [riLore, riLore2],
    chatPage: 1,
    chats: [
      { message: [], note: '', name: 'one', localLore: [{ ...riLore, key: 'l1' }] },
      { message: [], note: '', name: 'two', localLore: [{ ...riLore2, key: 'l2' }, riLore] },
    ],
  })
  const cases: [string, any, 'global' | 'local' | 'sglobal'][] = [
    ['global', base, 'global'],
    ['local(chatPage 가 1)', base, 'local'],
    ['sglobal(원본은 chats[-1] 때문에 오류)', base, 'sglobal'],
    ['global 인데 로어북이 비어 있음', blankChar('c0', { name: 'A' }), 'global'],
    ['local 인데 chatPage 가 범위 밖', { ...base, chatPage: 9 }, 'local'],
    ['global 인데 globalLore 가 없음(undefined)', { ...base, globalLore: undefined }, 'global'],
  ]
  for (const [name, char, mode] of cases) {
    it(name, async () => {
      await setOriginalWorld({ characters: [structuredClone(char)] }, 0)
      const got = fakeDownload()
      const o = await withOriginalDialog([], () => origLore.exportLoreBook(mode))
      const p = buildLorebookExportFile(structuredClone(char), mode)
      const pd = projectDialog()
      const projDownloads: typeof got = []
      if ('data' in p) projDownloads.push({ name: LOREBOOK_EXPORT_FILE_NAME, data: Buffer.from(p.data).toString('base64') })
      else pd.dialog.alertError(p.error as any)
      expect({ downloads: projDownloads, errors: pd.calls }).toEqual({ downloads: got, errors: o.calls.filter((c) => c.fn === 'alertError') })
      // 성공 알림은 부르는 쪽의 일이므로, 원본이 성공 알림을 띄웠을 때만 이 프로젝트 쪽에서 내려받은 파일이 있어야 한다.
      expect(o.calls.some((c) => c.fn === 'alertNormal')).toBe(projDownloads.length > 0)
    })
  }
})

// ============================================================== 정규식
const script1 = { comment: 'a', in: 'x', out: 'y', type: 'editinput', ableFlag: true, flag: 'g' }
const script2 = { comment: 'b', in: 'p', out: 'q', type: 'editoutput' }

describe('buildRegexExportFile', () => {
  const lists: [string, any[]][] = [
    ['빈 목록', []],
    ['하나', [script1]],
    ['둘', [script1, script2]],
    ['한글과 특수 글자', [{ ...script1, comment: '한글 \u{1F600} "따옴표"\n줄바꿈' }]],
  ]
  for (const [name, scripts] of lists) {
    it(name, async () => {
      await setOriginalWorld({ globalscript: [{ comment: 'global', in: 'g', out: 'h', type: 'editdisplay' }] }, 0)
      const got = fakeDownload()
      const o = await withOriginalDialog([], () => origScripts.exportRegex(structuredClone(scripts)))
      const file = buildRegexExportFile(structuredClone(scripts))
      expect([{ name: REGEX_EXPORT_FILE_NAME, data: Buffer.from(file).toString('base64') }]).toEqual(got)
      expect(o.calls.map((c) => c.fn)).toEqual(['alertNormal'])
    })
  }
  it('인자 없이 부르면 원본은 전역 정규식 목록을 내보낸다(이 프로젝트는 부르는 쪽이 목록을 고른다)', async () => {
    const globalscript = [{ comment: 'global', in: 'g', out: 'h', type: 'editdisplay' }]
    await setOriginalWorld({ globalscript }, 0)
    const got = fakeDownload()
    await withOriginalDialog([], () => origScripts.exportRegex())
    expect(got).toEqual([{ name: REGEX_EXPORT_FILE_NAME, data: Buffer.from(buildRegexExportFile(globalscript as any)).toString('base64') }])
  })
})

describe('importRegexFile', () => {
  const files: [string, Uint8Array | undefined][] = [
    ['배열 하나', bytes({ type: 'regex', data: [script1] })],
    ['배열 둘', bytes({ type: 'regex', data: [script1, script2] })],
    ['data 가 빈 배열', bytes({ type: 'regex', data: [] })],
    ['data 가 없음(형식이 틀림)', bytes({ type: 'regex' })],
    ['type 이 다름(형식이 틀림)', bytes({ type: 'lorebook', data: [script1] })],
    ['data 가 숫자(오류)', bytes({ type: 'regex', data: 5 })],
    ['data 가 객체(오류)', bytes({ type: 'regex', data: { a: 1 } })],
    ['깨진 JSON', bytes('{"type":')],
    ['null JSON', bytes('null')],
    ['빈 파일', new Uint8Array(0)],
    ['고른 파일이 없음', undefined],
  ]
  const existings: [string, () => any[] | undefined][] = [
    ['기존 목록이 있음', () => [{ ...script2, comment: 'existing' }]],
    ['기존 목록이 빈 배열', () => []],
    ['기존 목록 undefined', () => undefined],
  ]
  for (const [en, mk] of existings) {
    for (const [name, data] of files) {
      it(`${en}: ${name}`, async () => {
        await setOriginalWorld({}, 0)
        fakePick(data)
        const origInput = mk()
        const o = await withOriginalDialog([], () => settleAsync(() => origScripts.importRegex(origInput)))

        const projInput = mk()
        const pd = projectDialog()
        const p = settleSync(() => {
          const r = importRegexFile(projInput, data)
          if (r.error !== undefined) pd.dialog.alertError(r.error as any)
          return r.scripts
        })
        expect({ result: plain(p), dialog: pd.calls }).toEqual({ result: plain(o.value), dialog: o.calls })
        // 기존 목록이 있으면 원본처럼 받은 목록 객체를 제자리에서 고쳐 돌려준다
        if (projInput && 'ok' in p) expect(p.ok).toBe(projInput)
        if (origInput && 'ok' in o.value) expect(o.value.ok).toBe(origInput)
      })
    }
  }
})

// ============================================================== 주소로 가져오기
// 원본 characterURLImport() 는 location.hash 를 읽는다. 그 함수를 그대로 돌리고 location.hash 만 바깥 값으로 준다.
// importPreset 은 원본의 다른 영역(프리셋 저장)이라 부르는 인자(이름, 바이트)만 기록하고 돌려준다(원본 구현은 부르지 않는다).
// 원본이 모듈을 DB 에 더하는 데까지 가므로 DB 에 더해진 모듈을 비교한다. #import= 의 파일 이름 가르기는 원본 안에서만 보이므로, 원본이 고른 길(프리셋·모듈·그 밖)을 부름 기록으로 비교한다.
async function runOriginalHash(hash: string, answers: string[] = [], fetchImpl?: (url: string, init?: any) => Promise<Response>) {
  await setOriginalWorld({ modules: [] }, 0)
  location.hash = hash
  parityIds.reset()
  const presetCalls: { name: string; data: string }[] = []
  vi.spyOn(origDbMod, 'importPreset').mockImplementation((async (f: any) => {
    presetCalls.push({ name: f.name, data: Buffer.from(f.data).toString('base64') })
  }) as any)
  const readModuleSpy = vi.spyOn(origModulesMod, 'readModule')
  const fetched: string[] = []
  if (fetchImpl) {
    vi.stubGlobal('fetch', async (url: any, init?: any) => {
      fetched.push(String(url))
      return fetchImpl(String(url), init)
    })
  }
  const run = await withOriginalDialog(answers, () => settleAsync(() => origCards.characterURLImport()))
  const modules = plain(origDbMod.getDatabase().modules)
  const hashAfter = location.hash
  location.hash = ''
  return { result: run.value, dialog: run.calls, modules, presetCalls, readModuleCalls: readModuleSpy.mock.calls.length, fetched, hashAfter }
}

const modData = (extra: Record<string, any> = {}) => ({
  name: 'Imported', description: 'desc', id: 'orig-id', lorebook: [riLore], regex: [script1], mcp: { url: 'http://mcp' }, ...extra,
})

describe('decodeImportModuleHash', () => {
  const cases: [string, Record<string, any>, string[]][] = [
    ['일반 모듈(mcp 는 지우고 id 는 새로 붙인다)', modData(), []],
    ['mcp 가 없는 모듈', { name: 'n', description: 'd', id: 'x' }, []],
    ['lowLevelAccess 모듈을 허락', modData({ lowLevelAccess: true }), ['yes']],
    ['lowLevelAccess 모듈을 거절', modData({ lowLevelAccess: true }), ['no']],
    ['한글과 특수 글자', modData({ name: '한글 \u{1F600} 이름', description: 'a+b/c=d' }), []],
  ]
  for (const [name, mod, answers] of cases) {
    it(name, async () => {
      const hash = '#import_module=' + b64url(JSON.stringify(mod))
      const o = await runOriginalHash(hash, answers)

      parityIds.reset()
      const pd = projectDialog(answers)
      const modules: any[] = []
      const p = await settleAsync(async () => {
        const m = decodeImportModuleHash(hash, () => parityIds.next())
        if (m.lowLevelAccess) {
          const conf = await pd.dialog.alertConfirm(language.lowLevelAccessConfirm)
          if (!conf) return false
        }
        modules.push(m)
        pd.dialog.alertNormal(language.successImport)
        return undefined
      })
      expect({ result: p, dialog: pd.calls, modules: plain(modules) }).toEqual({ result: o.result, dialog: o.dialog, modules: o.modules })
      expect(o.hashAfter).toBe(hash)
    })
  }

  it('깨진 base64 나 JSON 이면 원본과 같은 오류가 난다', async () => {
    for (const body of ['!!!', b64url('not json'), b64url(''), '%E0%A4%A']) {
      const hash = '#import_module=' + body
      const o = await runOriginalHash(hash)
      const p = settleSync(() => decodeImportModuleHash(hash, () => 'new-id'))
      expect(p, body).toEqual(o.result)
    }
  })

  it('원본 modules 는 새 id 를 실제로 붙인다', async () => {
    const hash = '#import_module=' + b64url(JSON.stringify(modData()))
    const o = await runOriginalHash(hash)
    expect(o.modules).toHaveLength(1)
    expect(o.modules[0].id).toBe('00000000-0000-4000-8000-000000000001')
    expect(o.modules[0].mcp).toBeUndefined()
  })
})

describe('decodeImportPresetHash', () => {
  const cases: [string, Uint8Array][] = [
    ['글자', bytes('hello preset')],
    ['이진 바이트', new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255])],
    ['빈 바이트', new Uint8Array(0)],
    ['긴 바이트', new Uint8Array(3000).map((_, i) => (i * 7) % 256)],
  ]
  for (const [name, data] of cases) {
    it(name, async () => {
      const hash = '#import_preset=' + b64url(data)
      const o = await runOriginalHash(hash)
      expect(o.presetCalls).toEqual([{ name: 'imported.risupreset', data: Buffer.from(decodeImportPresetHash(hash)).toString('base64') }])
      expect(Buffer.from(decodeImportPresetHash(hash)).equals(Buffer.from(data))).toBe(true)
    })
  }
  it('깨진 주소 조각', async () => {
    const hash = '#import_preset=%E0%A4%A'
    const o = await runOriginalHash(hash)
    const p = settleSync(() => decodeImportPresetHash(hash))
    expect('err' in p).toBe(true)
    expect(o.result).toEqual(p)
  })
})

describe('classifyImportFileName, getFileNameFromResponse (#import= 흐름)', () => {
  const names = [
    'a.charx', 'a.jpg', 'a.jpeg', 'a.png', 'a.PNG', 'a.risupreset', 'a.risup', 'a.risum', 'arisum', 'a.txt', 'x', 'a.png.bak', 'risum', '.risup',
  ]
  // 원본이 고른 길을 부름 기록으로 본다: 프리셋 길은 importPreset 호출, 모듈 길은 readModule 호출, 둘 다 아니면 character 길이거나 아무 일도 안 한다.
  // character 길(importCharacterProcess)은 원본 안쪽 함수라 부름을 볼 수 없으므로, 프리셋·모듈 길이 아닌 것만 확인한다.
  for (const name of names) {
    it(`파일 이름 ${JSON.stringify(name)}`, async () => {
      const res = () => new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'content-disposition': `attachment; filename="${name}"` } })
      const o = await runOriginalHash('#import=https://example.test/dl/file', [], async () => res())
      const kind = classifyImportFileName(name)
      expect(o.presetCalls.length > 0).toBe(kind === 'preset')
      expect(o.readModuleCalls > 0).toBe(kind === 'module')
      if (kind === 'preset') {
        expect(o.presetCalls).toEqual([{ name, data: Buffer.from([1, 2, 3, 4]).toString('base64') }])
        expect(o.dialog.map((c) => c.fn)).toEqual(['alertNormal'])
      }
      if (kind === null) expect(o.dialog).toEqual([])
      expect(o.hashAfter).toBe('')
    })
  }

  const headers: [string, string | null, string][] = [
    ['머리글 없음, 주소의 마지막 부분', null, 'https://example.test/dl/card.risup'],
    ['머리글 filename=', 'attachment; filename="card.risupreset"', 'https://example.test/x'],
    ['머리글 filename= 따옴표 없음', 'attachment; filename=card.risup', 'https://example.test/x'],
    ['머리글 filename*=UTF-8', "attachment; filename*=UTF-8''%ED%95%9C%EA%B8%80.risup", 'https://example.test/x'],
    ['머리글에 파일 이름 없음', 'inline', 'https://example.test/dl/last.risup'],
    ['머리글이 빈 글', '', 'https://example.test/dl/last.risup'],
    ['주소에 쿼리', null, 'https://example.test/dl/file.risup?x=1'],
    ['주소가 비어 있음', null, ''],
    ['주소가 잘못됨', null, 'not a url'],
    ['끝이 슬래시', null, 'https://example.test/dl/'],
    ['filename 둘', 'attachment; filename="a.risup"; filename="b.risup"', ''],
    ['filename*= 가 먼저', "attachment; filename*=UTF-8''a%20b.risup; filename=\"c.risup\"", ''],
  ]
  for (const [name, cd, url] of headers) {
    it(`파일 이름 얻기: ${name}`, async () => {
      const make = () => {
        const res = new Response(new Uint8Array([9, 9]), { status: 200, headers: cd === null ? {} : { 'content-disposition': cd } })
        Object.defineProperty(res, 'url', { value: url })
        return res
      }
      const o = await runOriginalHash('#import=https://example.test/start', [], async () => make())
      const got = getFileNameFromResponse(cd, url)
      const kind = classifyImportFileName(got)
      // 원본이 얻은 이름은 직접 보이지 않으므로, 같은 이름으로 길을 골랐는지 본다.
      expect(o.presetCalls.length > 0).toBe(kind === 'preset')
      expect(o.readModuleCalls > 0).toBe(kind === 'module')
      if (kind === 'preset') expect(o.presetCalls[0].name).toBe(got)
    })
  }

  it('#import= 로 받아 오다 실패하면 원본은 noData 오류를 알린다', async () => {
    const o = await runOriginalHash('#import=https://example.test/x', [], async () => {
      throw new Error('boom')
    })
    expect(o.result).toEqual({ ok: null })
    expect(o.dialog).toEqual([{ fn: 'alertError', args: [language.errors.noData] }])
  })
})
