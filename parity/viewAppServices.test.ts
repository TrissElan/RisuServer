// 화면 서비스(ViewServices)와 설정 쪽 사용 사례의 원본 교차 확인.
//  - tokenizeAccurate: {{slot}} 을 지우고 CBS 를 푼 뒤 센다(원본 reference/src/ts/tokenizer.ts:399-406). CBS 가 든 템플릿으로 원본 숫자와 견준다.
//    이 프로젝트 쪽은 진짜 CBS 해석기와 진짜 토크나이저로 만든 세션 엔진을 createViewServices 에 꽂아 얻는다(조립이 넘기는 길 그대로).
//  - '고정 토큰'·'정확 토큰'(PromptSettings): 원본 tokenizePreset 의 consti 가 CBS 에 consistantChar 로 가는 것까지 숫자로 견준다.
//  - 데이터셋으로 내보내기(원본 reference/src/ts/storage/exportAsDataset.ts): 내려받는 파일 이름과 바이트, 알림이 같다.
// 가짜로 바꾸는 것은 바깥 세계(알림창, 내려받기, 토크나이저 파일을 받는 fetch)뿐이다. 원본 함수는 바꾸지 않는다.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createViewServices } from '../src/app/compose/viewServices'
import type { ViewServicesEngine } from '../src/app/compose/viewServices'
import { exportAsDataset } from '../src/app/storage/exportAsDataset'
import { createCbsParser } from '../src/engine/cbs/parser'
import type { CbsContext } from '../src/engine/cbs/types'
import { tokenizePreset } from '../src/engine/prompt/presetTokens'
import { findCharacterbyId } from '../src/domain/characterLookup'
import { languageFor } from '../src/shared/lang'
import { parityFetch } from './helpers/fetch'
import { plain } from './helpers/chatWorld'
import { blankChar, projectDialog, setOriginalWorld, settleAsync, withOriginalDialog } from './helpers/pureWorld'
import { createProjectTokenizer } from './helpers/tokenizerProject'

// 원본 tokenizer.ts:319 의 await import('@mlc-ai/web-tokenizers') 를 Node 에서 불러오는 방법만 바꾼다(parity/tokenizer.test.ts 와 같다).
vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const origTokenizer: any = await import('src/ts/tokenizer')
const origPrompt: any = await import('src/ts/process/prompt')
const origGlobalApi: any = await import('src/ts/globalApi.svelte')
const origDbMod: any = await import('src/ts/storage/database.svelte')
const origExport: any = await import('src/ts/storage/exportAsDataset')

afterEach(() => {
  vi.restoreAllMocks()
  vi.stubGlobal('fetch', parityFetch)
})

// ============================================================== tokenizeAccurate
const CLIENT = { screenWidth: 1280, screenHeight: 800, language: 'en-US', timeZone: 'UTC' }

// 두 쪽이 같은 DB 로 시작한다. 원본은 전역 DB 에, 이 프로젝트는 그 복사본에 쓴다.
async function accurateWorld() {
  const db = {
    aiModel: 'gpt4o', customTokenizer: 'tik', currentPluginProvider: '', googleClaudeTokenizing: false, useTokenizerCaching: false, gptVisionQuality: 'low',
    google: { accessToken: '', projectId: '' }, username: 'Bob', language: 'en', globalVariables: {},
    characters: [blankChar('c0', { name: 'Alice', desc: 'a description' })],
  }
  await setOriginalWorld(db, 0)
  const mine: any = plain(origDbMod.getDatabase())
  const cbsCtx = {
    db: mine,
    selectedCharID: 0,
    clock: { now: () => Date.UTC(2026, 0, 1) },
    random: { random: () => 0.5 },
    clientInfo: CLIENT,
    get currentTriggerId() { return null },
    appVer: '2026.10.295',
    getUserName: () => mine.username,
    getPersonaPrompt: () => '',
    getModules: () => [],
    getModuleLorebooks: () => [],
    getModelInfo: (model: string) => ({ id: model, format: 0, provider: 0, tokenizer: 0, flags: [] }),
    findCharacterById: (id: string) => findCharacterbyId(mine, id, () => 'unknown-id'),
  } as unknown as CbsContext
  const parse = createCbsParser(cbsCtx).risuChatParser
  const tokenizer = createProjectTokenizer(mine, { pluginOptions: new Map(), parse })
  const engine: ViewServicesEngine = {
    renderer: { parseMarkdown: async (data) => data },
    tokenizer,
    getChatBranches: () => [],
  }
  const server = { fetchLog: {} as never, deps: { blobStore: {} as never, config: { appVersion: '2026.10.295' } } }
  const services = createViewServices(server, { clientInfo: () => CLIENT } as never, () => engine, async () => null, async (loc) => loc, {} as never)
  return { services, mine }
}

// CBS 가 든 글과 없는 글. random 은 consistantChar 가 꺼져 있으면 난수라 consistantChar 가 켜진 사례에만 쓴다.
const TEXTS = [
  'Hello {{user}} and {{char}}',
  '{{? 1+2}} items {{slot}} tail',
  '{{#if 1}}yes{{/if}}{{#if 0}}no{{/if}} {{lower::ABC DEF}}',
  'plain text without cbs',
  '{{slot}}',
  'a {{slot}} b {{slot}} c',
  '<user> says hi to <char>',
]
const RANDOM_TEXT = 'pick {{random::x::yy yy yy::zzzzzz zzzzzz zzzzzz zzzzzz}}'

describe('ViewServices.tokenizeAccurate', () => {
  for (const consti of [true, false, undefined]) {
    it(`consistantChar=${consti}: 원본 tokenizeAccurate 와 같은 수`, async () => {
      const { services } = await accurateWorld()
      const texts = consti ? [...TEXTS, RANDOM_TEXT] : TEXTS
      const o: number[] = []
      const p: number[] = []
      for (const text of texts) {
        o.push(await origTokenizer.tokenizeAccurate(text, consti))
        p.push(await services.tokenizeAccurate(text, consti))
      }
      expect(p).toEqual(o)
    })
  }

  it('CBS 를 풀면 풀지 않은 글과 수가 다르다(시험이 아무것도 가리지 못하는 것을 막는다)', async () => {
    const { services } = await accurateWorld()
    const text = 'Hello {{user}} and {{char}} {{? 1+2}}'
    expect(await services.tokenizeAccurate(text)).not.toBe(await services.tokenize(text))
  })
})

describe("'고정 토큰'·'정확 토큰'(PromptSettings 의 tokenizePreset)", () => {
  const templates: Record<string, unknown>[][] = [
    [{ type: 'plain', type2: 'main', text: 'Main {{user}} for {{char}} {{slot}}', role: 'system' }, { type: 'jailbreak', type2: 'globalNote', text: '{{? 2*3}} note', role: 'system' }],
    [{ type: 'plain', type2: 'main', text: RANDOM_TEXT, role: 'system' }, { type: 'persona', innerFormat: 'persona {{user}}' }, { type: 'description', innerFormat: '{{char}} desc {{slot}}' }],
    [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }, { type: 'lorebook' }],
  ]
  for (const [index, template] of templates.entries()) {
    for (const consti of [true, false]) {
      // 난수가 든 템플릿은 consistantChar 가 켜진 때만 값이 정해진다
      if (index === 1 && !consti) {
        continue
      }
      it(`템플릿 ${index + 1}, consti=${consti}`, async () => {
        const { services } = await accurateWorld()
        const o = await origPrompt.tokenizePreset(structuredClone(template), consti)
        const p = await tokenizePreset(services.tokenizeAccurate, structuredClone(template) as never, consti)
        expect(p).toBe(o)
      })
    }
  }
})

describe('ViewServices.getFileSrc', () => {
  it('에셋 키를 받아 서버 주소를 돌려주는 함수를 그대로 넘긴다', async () => {
    const { services } = await accurateWorld()
    expect(await services.getFileSrc('assets/abc.png')).toBe('assets/abc.png')
  })
})

// ============================================================== 데이터셋으로 내보내기
function fakeDownload(): { name: string, data: string }[] {
  const got: { name: string, data: string }[] = []
  vi.spyOn(origGlobalApi, 'downloadFile').mockImplementation((async (name: string, data: Uint8Array) => {
    got.push({ name, data: Buffer.from(data).toString('base64') })
  }) as any)
  return got
}

describe('exportAsDataset', () => {
  const message = (role: string, data: string) => ({ role, data, time: 1700000000000 })
  const worlds: [string, any[]][] = [
    ['캐릭터 둘(채팅 여럿)과 그룹', [
      blankChar('c0', { name: 'Alice', desc: 'About "Alice"\nline two', globalLore: [{ key: 'k', comment: 'c', content: 'body', mode: 'normal', insertorder: 100, alwaysActive: false, secondkey: '', selective: false }], chats: [
        { message: [message('user', 'hi'), message('char', 'hello 😀')], note: '', name: 'Chat 1', localLore: [] },
        { message: [], note: '', name: 'Chat 2', localLore: [] },
      ] }),
      { ...blankChar('g0', { name: 'Group' }), type: 'group', characters: [], chats: [{ message: [message('user', 'x')], note: '', name: 'G', localLore: [] }] },
      blankChar('c1', { name: '이름', desc: '한글 설명', chats: [{ message: [message('user', '안녕')], note: '', name: 'Chat 1', localLore: [] }] }),
    ]],
    ['캐릭터가 없다', []],
    ['그룹만 있다', [{ ...blankChar('g0', { name: 'Group' }), type: 'group', characters: [] }]],
    ['글에 짝 없는 서로게이트가 있다', [
      blankChar('c0', { name: 'Lone\ud800', desc: 'tail\udc00', chats: [{ message: [message('user', 'a\ud800b')], note: '', name: 'Chat 1', localLore: [] }] }),
    ]],
  ]
  for (const [name, characters] of worlds) {
    it(name, async () => {
      await setOriginalWorld({ characters: structuredClone(characters), language: 'en' }, 0)
      const downloads = fakeDownload()
      const o = await withOriginalDialog([], () => settleAsync(() => origExport.exportAsDataset()))
      const db = { characters: plain(origDbMod.getDatabase().characters) }

      const pd = projectDialog()
      const mine: { name: string, data: string }[] = []
      const p = await settleAsync(() => exportAsDataset({
        db: db as never,
        dialog: pd.dialog,
        lang: languageFor('en'),
        downloadFile: async (file) => { mine.push({ name: file.name, data: Buffer.from(file.data).toString('base64') }) },
      }))
      expect({ result: p, downloads: mine, dialog: pd.calls }).toEqual({ result: o.value, downloads, dialog: o.calls })
      expect(mine).toHaveLength(1)
      expect(mine[0].name).toBe('dataset.json')
    })
  }
})
