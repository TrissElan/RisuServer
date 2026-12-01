// 순수 함수의 원본 교차 확인: 사용자 이름·페르소나, 글 자리 채우기, 모듈 고르기·모으기, 감정 그림, 그룹 말하는 순서.
// 원본: reference/src/ts/util.ts, reference/src/ts/process/modules.ts, reference/src/ts/process/group.ts.
// 원본 함수를 그대로 실행한다. 원본이 읽는 전역(DBState.db, selectedCharID, CharEmotion)에는 같은 값을 넣고, 이 프로젝트에는 같은 값을 인자로 준다.
// 가짜로 바꾸는 것은 바깥 세계(알림창, 그림 처리 getCharImage, 난수의 시작 값)뿐이다.
import { createRequire } from 'node:module'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkPersonaBinded, getPersonaPrompt, getUserIcon, getUserIconProtrait, getUserName } from '../src/domain/userName'
import { replacePlaceholders } from '../src/engine/prompt/placeholders'
import { applyModuleToCharacter, collectModuleAssets, collectModuleLorebooks, collectModuleMcps, collectModuleRegexScripts, collectModuleToggles, computeModuleDisplayState, moduleListKey } from '../src/domain/moduleCollect'
import { createModuleSelector, deduplicateModuleById, getModuleById, getModuleByIds } from '../src/domain/moduleSelection'
import { defaultEmotion, getCustomBackground, getEmotion } from '../src/domain/emotionImages'
import { findCharacterbyId } from '../src/domain/characterLookup'
import { groupOrder } from '../src/engine/chat/groupOrder'
import { CHAT_FIXED_NOW, fixWorld, plain } from './helpers/chatWorld'
import { blankChar, originalCharEmotion, projectDialog, setOriginalWorld, settleAsync, settleSync, withOriginalDialog } from './helpers/pureWorld'

const origDbMod: any = await import('src/ts/storage/database.svelte')
const origUtil: any = await import('src/ts/util')
const origModules: any = await import('src/ts/process/modules')
const origCharacters: any = await import('src/ts/characters')
const origAlert: any = await import('src/ts/alert')
const origStores: any = await import('src/ts/stores.svelte')

afterEach(() => {
  vi.restoreAllMocks()
})

// 원본이 setDatabase 로 채운 뒤의 DB 를 이 프로젝트에 같은 값으로 준다(양쪽이 같은 입력을 본다).
const snapshotDb = (): any => plain(origDbMod.getDatabase())

// ============================================================== 사용자 이름·페르소나
const p1 = { id: 'p1', name: 'PersonaOne', personaPrompt: 'prompt one', icon: 'icon-one', note: '', largePortrait: true }
const p2 = { id: 'p2', name: 'PersonaTwo', personaPrompt: 'prompt two', icon: 'icon-two', note: '' }
const embedded = { name: 'Emb', description: '', id: 'emb-id', lorebook: [{ key: 'e', comment: 'ec', content: 'embedded lore', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false }] }
const p3 = { id: 'p3', name: 'PersonaThree', personaPrompt: 'prompt three', icon: 'icon-three', note: '', largePortrait: false, embeddedModule: embedded }

describe('userName', () => {
  type UCase = { name: string; db: Record<string, any>; sel: number; after?: (db: any) => void }
  const chatBound = (id: string | undefined) => ({ message: [], note: '', name: 'Chat', localLore: [], isStreaming: false, ...(id === undefined ? {} : { bindedPersona: id }) })
  const base = (over: Record<string, any> = {}) => ({
    username: 'DefaultUser', userIcon: 'default-icon', personaPrompt: 'default persona prompt', selectedPersona: 0, personas: [p1, p2, p3],
    characters: [blankChar('c0', { name: 'A', chats: [chatBound('p1')] }), blankChar('c1', { name: 'B', chats: [chatBound(undefined)] })],
    ...over,
  })
  const cases: UCase[] = [
    { name: '묶인 페르소나 있음', db: base(), sel: 0 },
    { name: '묶인 페르소나가 largePortrait 없음', db: base({ characters: [blankChar('c0', { chats: [chatBound('p2')] })] }), sel: 0 },
    { name: '묶인 페르소나가 largePortrait 거짓', db: base({ characters: [blankChar('c0', { chats: [chatBound('p3')] })] }), sel: 0 },
    { name: '묶인 페르소나 없음(채팅에 bindedPersona 없음)', db: base(), sel: 1 },
    { name: '묶인 id 의 페르소나를 못 찾음', db: base({ characters: [blankChar('c0', { chats: [chatBound('nope')] })] }), sel: 0 },
    { name: '선택 번호 -1', db: base(), sel: -1 },
    { name: '선택 번호가 범위 밖', db: base(), sel: 9 },
    { name: 'chatPage 가 없는 채팅을 가리킴', db: base({ characters: [blankChar('c0', { chatPage: 5, chats: [chatBound('p1')] })] }), sel: 0 },
    { name: 'username/userIcon/personaPrompt 가 없음(묶임 없음)', db: base(), sel: 1, after: (d) => { d.username = undefined; d.userIcon = undefined; d.personaPrompt = undefined } },
    { name: 'username/userIcon/personaPrompt 가 빈 글(묶임 없음)', db: base({ username: '', userIcon: '', personaPrompt: '' }), sel: 1 },
    { name: 'username 이 null', db: base(), sel: 1, after: (d) => { d.username = null; d.userIcon = null; d.personaPrompt = null } },
    { name: 'selectedPersona 가 범위 밖(묶임 없음)', db: base({ selectedPersona: 7 }), sel: 1 },
    { name: 'selectedPersona 가 두 번째(largePortrait 없음)', db: base({ selectedPersona: 1 }), sel: 1 },
    { name: 'selectedPersona 가 첫 번째(largePortrait 참)', db: base({ selectedPersona: 0 }), sel: 1 },
    { name: 'personas 가 비어 있음', db: base({ personas: [] }), sel: 0 },
    { name: 'personas 가 비어 있고 묶임 없음', db: base({ personas: [] }), sel: 1 },
    { name: '캐릭터가 하나도 없음', db: base({ characters: [] }), sel: 0 },
    { name: '그룹 채팅을 선택', db: base({ characters: [{ ...blankChar('g', { name: 'G', chats: [chatBound('p2')] }), type: 'group', characters: [] }] }), sel: 0 },
  ]
  for (const c of cases) {
    it(c.name, async () => {
      await setOriginalWorld(c.db, c.sel)
      const odb = origDbMod.getDatabase()
      c.after?.(odb)
      const db = snapshotDb()
      const orig = {
        binded: settleSync(() => plain(origUtil.checkPersonaBinded())),
        name: settleSync(() => origUtil.getUserName()),
        icon: settleSync(() => origUtil.getUserIcon()),
        prompt: settleSync(() => origUtil.getPersonaPrompt()),
        portrait: settleSync(() => origUtil.getUserIconProtrait()),
      }
      const proj = {
        binded: settleSync(() => plain(checkPersonaBinded(db, c.sel))),
        name: settleSync(() => getUserName(db, c.sel)),
        icon: settleSync(() => getUserIcon(db, c.sel)),
        prompt: settleSync(() => getPersonaPrompt(db, c.sel)),
        portrait: settleSync(() => getUserIconProtrait(db, c.sel)),
      }
      expect(proj).toEqual(orig)
    })
  }
})

// ============================================================== 글 자리 채우기
describe('replacePlaceholders', () => {
  const chatBound = (id: string | undefined) => ({ message: [], note: '', name: 'Chat', localLore: [], isStreaming: false, ...(id === undefined ? {} : { bindedPersona: id }) })
  const msgs = [
    'Hello {{char}} and {{user}}.',
    '{{char}} {{Char}} {{CHAR}} <char> <Char> <CHAR>',
    '{{user}} {{User}} {{USER}} <user> <User> <USER>',
    '{{setvar::a::b}}kept{{getvar::a}} and {{setvar::x::y z}}',
    'before {{setvar::a::b}} middle {{getvar::long name here}} after',
    '{{setvar::unclosed::value',
    '{{setvar::}}{{getvar::}}',
    'no placeholders',
    '',
    '{{char}}{{char}}{{user}}{{user}}',
    '{{ char }} {{char }} {{user }}',
    'multi\nline {{char}}\n{{user}}',
    '{{setvar::a::line\nbreak}}',
    '한글 {{char}} 님과 {{user}} 님',
  ]
  const cases: { name: string; charName: string; username: string; bound?: string }[] = [
    { name: '평범한 이름', charName: 'Alice', username: 'Bob' },
    { name: '캐릭터 이름에 $& 가 든 경우', charName: 'A$&B', username: 'Bob' },
    { name: '캐릭터 이름에 $1 이 든 경우', charName: 'A$1B', username: 'Bob' },
    { name: '이름에 $$ 와 $` 와 $\' 가 든 경우', charName: "A$$B$`C$'D", username: 'U$$U$`V$\'W' },
    { name: '사용자 이름에 $& 가 든 경우', charName: 'Alice', username: 'B$&B' },
    { name: '사용자 이름에 $1 이 든 경우', charName: 'Alice', username: 'B$1B$2' },
    { name: '이름이 빈 글', charName: '', username: '' },
    { name: '이름에 {{user}} 가 든 경우(바꾼 뒤 다시 바뀌는지)', charName: '{{user}}', username: 'Bob' },
    { name: '이름에 {{char}} 가 든 경우', charName: 'Alice', username: '{{char}}' },
    { name: '이름에 {{setvar::a::b}} 가 든 경우', charName: '{{setvar::a::b}}', username: 'Bob' },
    { name: '묶인 페르소나가 있는 경우', charName: 'Alice', username: 'DefaultUser', bound: 'p1' },
    { name: '묶인 페르소나 이름에 $& 가 든 경우', charName: 'Alice', username: 'DefaultUser', bound: 'dollar' },
  ]
  for (const c of cases) {
    it(c.name, async () => {
      const personas = [p1, { ...p2, id: 'dollar', name: 'D$&D$1' }]
      const db = {
        username: c.username,
        personas,
        characters: [blankChar('c0', { name: c.charName, chats: [chatBound(c.bound)] })],
      }
      await setOriginalWorld(db, 0)
      const snap = snapshotDb()
      for (const m of msgs) {
        const o = settleSync(() => origUtil.replacePlaceholders(m, 'ignored-name'))
        const p = settleSync(() => replacePlaceholders(m, snap.characters[0].name, getUserName(snap, 0)))
        expect(p, JSON.stringify(m)).toEqual(o)
      }
    })
  }

  it('선택된 캐릭터가 없으면 원본은 TypeError 를 낸다(이 프로젝트는 이름을 인자로 받으므로 부르는 쪽이 먼저 오류를 낸다)', async () => {
    await setOriginalWorld({ username: 'U', characters: [blankChar('c0', { name: 'A' })] }, 5)
    const o = settleSync(() => origUtil.replacePlaceholders('{{char}}', 'x'))
    expect('err' in o && o.err.startsWith('TypeError')).toBe(true)
  })
})

// ============================================================== 모듈 고르기·모으기
const lore = (k: string) => ({ key: k, comment: 'c-' + k, content: 'content ' + k, mode: 'normal', insertorder: 100, alwaysActive: false, secondkey: '', selective: false })
const rx = (c: string) => ({ comment: c, in: 'a' + c, out: 'b' + c, type: 'editinput' })
const trig = (c: string) => ({ comment: c, type: 'manual', conditions: [], effect: [{ type: 'v2Header', code: '', indent: 0 }] })
const mk = (id: string, extra: Record<string, any> = {}) => ({ name: 'name-' + id, description: 'd-' + id, id, ...extra })
const modules = [
  mk('m1', { lorebook: [lore('m1a'), lore('m1b')], regex: [rx('m1r')], assets: [['a1', 'path/a1.png', 'png']], customModuleToggle: 'toggle one', hideIcon: true, backgroundEmbedding: '<style>.a{}</style>', mcp: { url: 'http://mcp.one' }, trigger: [trig('m1t')], lowLevelAccess: true }),
  mk('m2', { namespace: 'ns', lorebook: [lore('m2a')], assets: [['a2', 'path/a2.png', 'png']], customModuleToggle: 'toggle two', mcp: { url: '' }, trigger: [trig('m2t')] }),
  mk('m3', { namespace: 'ns', regex: [rx('m3r')], backgroundEmbedding: 'bg three', mcp: { url: 'http://mcp.three' } }),
  mk('m1', { name: 'duplicate m1', lorebook: [lore('dup')], mcp: { url: 'http://mcp.dup' } }),
  mk('m4', { lorebook: [lore('m4a')], regex: [rx('m4r')], trigger: [trig('m4t')] }),
  mk('m5'),
]

const modChat = (ids?: string[], bound?: string) => ({ message: [], note: '', name: 'Chat', localLore: [], isStreaming: false, ...(ids ? { modules: ids } : {}), ...(bound ? { bindedPersona: bound } : {}) })

interface MCase {
  name: string
  enabled?: string[] | null
  integration?: string
  charModules?: string[]
  chatModules?: string[]
  bound?: string
  sel?: number
  mods?: any[]
}

function modDb(c: MCase): Record<string, any> {
  const char = blankChar('c0', { name: 'A', chats: [modChat(c.chatModules, c.bound)], ...(c.charModules ? { modules: c.charModules } : {}), globalLore: [], customscript: [], triggerscript: [] })
  const db: Record<string, any> = {
    modules: c.mods ?? modules,
    moduleIntergration: c.integration ?? '',
    personas: [p1, p3],
    characters: [char, blankChar('c1', { name: 'B', chats: [modChat(['m4'])] })],
  }
  if (c.enabled !== null) db.enabledModules = c.enabled ?? []
  return db
}
// 원본 getModules() 가 읽는 것을 이 프로젝트의 선택기에 같은 값으로 준다(원본 getCurrentChat, getCurrentCharacter, checkPersonaBinded)
function projectSource(db: any, sel: number) {
  const char = db.characters[sel]
  return { db, currentChat: char?.chats?.[char.chatPage], character: char, persona: checkPersonaBinded(db, sel) }
}

const mcases: MCase[] = [
  { name: '켜진 모듈 없음' },
  { name: 'enabledModules 에 id 하나', enabled: ['m1'] },
  { name: 'enabledModules 가 없음(undefined)', enabled: null },
  { name: 'enabledModules 에 여러 id(db 순서로 고른다)', enabled: ['m4', 'm2', 'm1'] },
  { name: '채팅 modules', chatModules: ['m4'] },
  { name: '캐릭터 modules', charModules: ['m5', 'm2'] },
  { name: '채팅·캐릭터·enabledModules 가 모두 있음', enabled: ['m1'], charModules: ['m4'], chatModules: ['m5'] },
  { name: '페르소나 embeddedModule(id 는 db.modules 에 없다)', bound: 'p3' },
  { name: '페르소나 embeddedModule 의 id 가 db.modules 에도 있음', bound: 'p3', mods: [...modules, mk('emb-id', { lorebook: [lore('inDb')] })] },
  { name: '묶인 페르소나에 embeddedModule 이 없음', bound: 'p1' },
  { name: 'moduleIntergration 공백·쉼표', integration: ' m1 , m4,  ,m5 ' },
  { name: 'moduleIntergration 하나', integration: 'm3' },
  { name: 'moduleIntergration 이 빈 글', integration: '' },
  { name: 'namespace 일치(같은 namespace 모듈이 모두 켜진다)', enabled: ['ns'] },
  { name: 'namespace 와 id 가 겹침', enabled: ['ns', 'm2'] },
  { name: '같은 id 가 db.modules 에 둘(먼저 나온 것만)', enabled: ['m1'] },
  { name: '같은 모듈이 여러 길로 켜짐', enabled: ['m1', 'm4'], charModules: ['m1'], chatModules: ['m4'], integration: 'm1,m4' },
  { name: '목록에 없는 id', enabled: ['nope'], charModules: ['nope2'], chatModules: ['nope3'], integration: 'nope4' },
  { name: '선택된 캐릭터가 두 번째(채팅 modules 가 m4)', sel: 1 },
  { name: '선택 번호가 범위 밖', sel: 7, enabled: ['m1'] },
  { name: 'db.modules 가 비어 있음', enabled: ['m1'], mods: [] },
  { name: '모든 모듈', enabled: ['m1', 'm2', 'm3', 'm4', 'm5'] },
]

describe('모듈 고르기와 모으기', () => {
  for (const c of mcases) {
    it(c.name, async () => {
      const sel = c.sel ?? 0
      await setOriginalWorld(modDb(c), sel)
      const db = snapshotDb()
      const selector = createModuleSelector()
      const projMods = settleSync(() => selector.getModules(projectSource(db, sel)))
      const origMods = settleSync(() => origModules.getModules())
      expect(plain(projMods)).toEqual(plain(origMods))
      if ('err' in origMods) return
      const list = (projMods as { ok: any[] }).ok

      expect(plain(collectModuleLorebooks(list))).toEqual(plain(origModules.getModuleLorebooks()))
      expect(plain(collectModuleAssets(list))).toEqual(plain(origModules.getModuleAssets()))
      expect(plain(collectModuleRegexScripts(list))).toEqual(plain(origModules.getModuleRegexScripts()))
      expect(collectModuleToggles(list)).toEqual(origModules.getModuleToggles())
      expect(plain(collectModuleMcps(list))).toEqual(plain(origModules.getModuleMcps()))
    })
  }

  it('getModuleByIds, deduplicateModuleById 는 원본 getModules 로 본다(원본은 내보내지 않는다)', async () => {
    const idLists = [['m1'], ['ns'], ['m4', 'm2', 'm1'], ['m1', 'm1', 'm1'], [], ['nope'], ['m5', 'ns', 'm1', 'm3']]
    for (const ids of idLists) {
      await setOriginalWorld({ ...modDb({ name: 'x' }), enabledModules: ids }, 0)
      const db = snapshotDb()
      const o = origModules.getModules()
      expect(plain(getModuleByIds(db, ids))).toEqual(plain(o))
    }
    const dupes = [mk('x', { name: '1' }), mk('y'), mk('x', { name: '2' }), mk('y', { name: '3' }), mk('z')]
    await setOriginalWorld({ ...modDb({ name: 'x', mods: dupes }), enabledModules: ['x', 'y', 'z'] }, 0)
    expect(plain(deduplicateModuleById(dupes as any))).toEqual(plain(origModules.getModules()))
  })

  it('캐시: 같은 id 목록이면 같은 배열을 돌려주고, refresh 뒤에는 새로 고른다', async () => {
    const run = async (kind: 'orig' | 'proj') => {
      await setOriginalWorld(modDb({ name: 'x', enabled: ['m1'] }), 0)
      const odb = origDbMod.getDatabase()
      const pdb = snapshotDb()
      const selector = createModuleSelector()
      const get = () => (kind === 'orig' ? origModules.getModules() : selector.getModules(projectSource(pdb, 0)))
      const refresh = () => (kind === 'orig' ? origModules.refreshModules() : selector.refresh())
      const addModule = (m: any) => (kind === 'orig' ? odb.modules.push(m) : pdb.modules.push(m))
      const first = get()
      const second = get()
      const sameArray = first === second
      // db.modules 가 바뀌어도 refresh 전에는 직전에 고른 배열 그대로
      addModule(mk('m1', { name: 'late duplicate' }))
      addModule(mk('late'))
      const third = get()
      const stale = third === first
      refresh()
      const fourth = get()
      const fresh = fourth !== first
      // id 목록이 바뀌면 refresh 없이도 새로 고른다
      if (kind === 'orig') odb.enabledModules = ['m1', 'late']
      else pdb.enabledModules = ['m1', 'late']
      const fifth = get()
      return { sameArray, stale, fresh, afterIdChange: plain(fifth).map((m: any) => m.id), afterRefresh: plain(fourth).map((m: any) => m.id) }
    }
    const o = await run('orig')
    const p = await run('proj')
    expect(p).toEqual(o)
    expect(o.sameArray && o.stale && o.fresh).toBe(true)
  })

  it('비어 있는 항목(null)이 db.modules 에 섞이면 원본은 고르다가 TypeError 를 낸다(이 프로젝트의 선택기도 같은 문구)', async () => {
    await setOriginalWorld(modDb({ name: 'x', enabled: ['m1'], mods: [modules[0], modules[4]] }), 0)
    const db = snapshotDb()
    db.modules = [modules[0], null, modules[4]]
    // 원본의 $effect(parser.svelte.ts)가 DB 가 바뀌면 getModuleAssets 를 부르므로, 비어 있는 항목은 같은 동기 구간 안에서만 DB 에 둔다.
    const odb = origDbMod.getDatabase()
    odb.modules.splice(1, 0, null)
    let o: ReturnType<typeof settleSync>
    const others: ReturnType<typeof settleSync>[] = []
    try {
      o = settleSync(() => origModules.getModules())
      for (const fn of [origModules.getModuleLorebooks, origModules.getModuleMcps, origModules.moduleUpdate]) others.push(settleSync(() => fn()))
    } finally {
      odb.modules.splice(1, 1)
    }
    const p = settleSync(() => createModuleSelector().getModules(projectSource(db, 0)))
    expect(p).toEqual(o)
    expect('err' in o && o.err.startsWith('TypeError')).toBe(true)
    for (const r of others) expect('err' in r && r.err.startsWith('TypeError')).toBe(true)
  })

  // 원본의 getModuleLorebooks 등은 getModules() 를 부르고, getModules 는 null 항목이 있으면 위처럼 먼저 오류를 낸다.
  // 그래서 원본에는 null 이 섞인 목록을 collect 에 넘기는 길이 없다. 이 프로젝트 쪽 collect* 가 목록을 직접 받으므로 오류 종류만 원본과 맞춰 둔다.
  it('collectModuleMcps 와 moduleListKey 는 null 항목이 있으면 TypeError(원본과 같은 종류), 나머지 collect 는 건너뛴다', () => {
    const list = [modules[0], null, modules[2]] as any[]
    expect(settleSync(() => collectModuleMcps(list))).toMatchObject({ err: expect.stringMatching(/^TypeError/) })
    expect(settleSync(() => moduleListKey(list))).toMatchObject({ err: expect.stringMatching(/^TypeError/) })
    expect(plain(collectModuleLorebooks(list))).toEqual(plain(collectModuleLorebooks([modules[0], modules[2]] as any)))
    expect(collectModuleToggles(list)).toBe(collectModuleToggles([modules[0], modules[2]] as any))
    expect(plain(collectModuleAssets(list))).toEqual(plain(collectModuleAssets([modules[0], modules[2]] as any)))
    expect(plain(collectModuleRegexScripts(list))).toEqual(plain(collectModuleRegexScripts([modules[0], modules[2]] as any)))
    expect(computeModuleDisplayState(list, false)).toEqual(computeModuleDisplayState([modules[0], modules[2]] as any, false))
  })

  // moduleUpdate: 켜진 모듈에서 아이콘 숨김, 배경, 목록 표시를 정한다. 원본은 스토어에 넣으므로 스토어 값을 비교한다.
  for (const c of [...mcases, { name: '같은 목록으로 다시(새로고침 표시를 올리지 않는다)', enabled: ['m1', 'm3'] }, { name: '같은 목록으로 또 다시', enabled: ['m1', 'm3'] }] as MCase[]) {
    for (const hide of [false, true]) {
      it(`moduleUpdate: ${c.name} (캐릭터 hideChatIcon=${hide})`, async () => {
        const sel = c.sel ?? 0
        const d = modDb(c)
        d.characters[0].hideChatIcon = hide
        d.characters[1].hideChatIcon = hide
        const { get } = await import('svelte/store')
        // 원본의 직전 목록 id(모듈 전역 lastModuleIds)를 아는 값('prime-only')으로 맞춘 뒤 시작한다.
        await setOriginalWorld({ modules: [mk('prime-only')], enabledModules: ['prime-only'], characters: [blankChar('p', { name: 'P' })] }, 0)
        await new Promise((r) => setTimeout(r, 5))
        // 원본 stores.svelte.ts 의 $effect 도 DB 가 바뀌면 moduleUpdate 를 부른다. 그래서 세계를 만들기 전부터 새로고침 표시의 변화를 센다.
        const before = get(origStores.ReloadGUIPointer) as number
        await setOriginalWorld(d, sel)
        const db = snapshotDb()
        const list = createModuleSelector().getModules(projectSource(db, sel))
        const state = computeModuleDisplayState(list, db.characters[sel]?.hideChatIcon)
        const key = moduleListKey(list)

        origStores.moduleBackgroundEmbedding.set('')
        origStores.HideIconStore.set(false)
        origModules.moduleUpdate()
        await new Promise((r) => setTimeout(r, 5))
        const after = get(origStores.ReloadGUIPointer) as number
        expect({ hide: state.hideIcon, bg: state.backgroundEmbedding, bumped: key !== 'prime-only' }).toEqual({
          hide: get(origStores.HideIconStore),
          bg: get(origStores.moduleBackgroundEmbedding),
          bumped: after > before,
        })
        // 같은 목록으로 한 번 더 부르면 새로고침 표시를 올리지 않는다(원본 lastModuleIds 와 같으면)
        origModules.moduleUpdate()
        await new Promise((r) => setTimeout(r, 5))
        expect(get(origStores.ReloadGUIPointer)).toBe(after)
      })
    }
  }
})

describe('모듈 적용(applyModule)', () => {
  const sels = ['m1', 'm2', 'm3', 'm4', 'm5', '$embedded', 'nope', '']
  const mkChar = () => ({ globalLore: [lore('pre')], customscript: [rx('pre')], triggerscript: [trig('pre')] })
  for (const bound of [undefined, 'p3', 'p1']) {
    for (const sel of sels) {
      it(`고른 id=${JSON.stringify(sel)}, 묶인 페르소나=${bound ?? '없음'}`, async () => {
        const d = modDb({ name: 'x', bound })
        d.characters[0] = blankChar('c0', { name: 'A', chats: [modChat(undefined, bound)], ...mkChar() })
        await setOriginalWorld(d, 0)
        const db = snapshotDb()
        vi.spyOn(origAlert, 'alertModuleSelect').mockImplementation((async () => sel) as any)
        const o = await withOriginalDialog([], () => origModules.applyModule())
        const origChar = plain(origDbMod.getDatabase().characters[0])

        const char = structuredClone(db.characters[0])
        const pd = projectDialog()
        let applied = false
        if (sel) {
          const selected = getModuleById(db, checkPersonaBinded(db, 0), sel)
          applied = applyModuleToCharacter(selected, char)
          if (applied) pd.dialog.alertNormal('applied')
        }
        expect(plain(char)).toEqual(origChar)
        expect(o.calls.map((c) => c.fn)).toEqual(applied ? ['alertNormal'] : [])
      })
    }
  }

  it('고른 모듈이 없거나 캐릭터가 그룹이거나 선택된 캐릭터가 없으면 아무것도 하지 않는다', async () => {
    const group = { ...blankChar('g', { name: 'G', chats: [modChat()] }), type: 'group', characters: [], characterTalks: [], characterActive: [], globalLore: [], customscript: [], triggerscript: [] }
    const d = { ...modDb({ name: 'x' }), characters: [group] }
    for (const sel of [0, 4]) {
      await setOriginalWorld(d, sel)
      const db = snapshotDb()
      vi.spyOn(origAlert, 'alertModuleSelect').mockImplementation((async () => 'm1') as any)
      const o = await withOriginalDialog([], () => settleAsync(() => origModules.applyModule()))
      const before = structuredClone(db.characters)
      const applied = settleSync(() => applyModuleToCharacter(getModuleById(db, null, 'm1'), db.characters[sel]))
      expect(applied).toEqual({ ok: false })
      expect(db.characters).toEqual(before)
      expect(plain(origDbMod.getDatabase().characters)).toEqual(before)
      expect(o.calls).toEqual([])
      vi.restoreAllMocks()
    }
  })
})

// ============================================================== 감정 그림
describe('감정 그림', () => {
  const imgFake = async (loc: string, type: string) => (loc === 'tiny' ? 'x' : loc === '' ? '' : `img:${loc}:${type}`)
  const emoImgs = [['happy', 'happy.png'], ['neutral', 'neutral.png'], ['sad', 'sad.png']]
  const single = (id: string, over: Record<string, any> = {}) => blankChar(id, { name: 'N-' + id, viewScreen: 'emotion', emotionImages: emoImgs, image: 'face-' + id + '.png', ...over })
  const group = (ids: string[], viewScreen: string, over: Record<string, any> = {}) => ({
    ...blankChar('grp', { name: 'G', viewScreen, ...over }), type: 'group', characters: ids, characterTalks: ids.map(() => 0.5), characterActive: ids.map(() => true),
  })
  type ECase = { name: string; chars: any[]; sel: number; emotion: Record<string, [string, string, number][]> }
  const cases: ECase[] = [
    { name: '1:1 캐릭터, 감정 기록 없음(기본 감정)', chars: [single('a')], sel: 0, emotion: {} },
    { name: '1:1 캐릭터, 감정 기록이 빈 배열', chars: [single('a')], sel: 0, emotion: { a: [] } },
    { name: '1:1 캐릭터, 기본 감정(neutral)이 없음', chars: [single('a', { emotionImages: [['happy', 'h.png']] })], sel: 0, emotion: {} },
    { name: '1:1 캐릭터, emotionImages 가 없음', chars: [single('a', { emotionImages: undefined })], sel: 0, emotion: {} },
    { name: '1:1 캐릭터, 감정 기록이 하나', chars: [single('a')], sel: 0, emotion: { a: [['happy', 'happy.png', 100]] } },
    { name: '1:1 캐릭터, 감정 기록이 여럿(마지막 것)', chars: [single('a')], sel: 0, emotion: { a: [['happy', 'happy.png', 300], ['sad', 'sad.png', 100], ['neutral', 'neutral.png', 200]] } },
    { name: '1:1 캐릭터, 그림 주소가 너무 짧으면 빼 둔다', chars: [single('a')], sel: 0, emotion: { a: [['happy', 'tiny', 1]] } },
    { name: '1:1 캐릭터, 그림 주소가 빈 글', chars: [single('a', { emotionImages: [] })], sel: 0, emotion: {} },
    { name: '1:1 캐릭터, viewScreen 이 none', chars: [single('a', { viewScreen: 'none' })], sel: 0, emotion: { a: [['happy', 'happy.png', 1]] } },
    { name: '1:1 캐릭터, viewScreen 이 emp', chars: [single('a', { viewScreen: 'emp' })], sel: 0, emotion: {} },
    { name: '1:1 캐릭터, imggen 인데 기록 없음', chars: [single('a', { viewScreen: 'imggen' })], sel: 0, emotion: {} },
    { name: '1:1 캐릭터, imggen 인데 image 가 없음', chars: [single('a', { viewScreen: 'imggen', image: undefined })], sel: 0, emotion: {} },
    { name: '1:1 캐릭터, imggen 인데 기록이 여럿', chars: [single('a', { viewScreen: 'imggen' })], sel: 0, emotion: { a: [['x', 'gen1.png', 1], ['y', 'gen2.png', 2]] } },
    { name: '선택 번호가 범위 밖', chars: [single('a')], sel: 3, emotion: {} },
    { name: '선택 번호가 -1', chars: [single('a')], sel: -1, emotion: {} },
    { name: '그룹 multiple', chars: [single('a'), single('b'), group(['a', 'b'], 'multiple')], sel: 2, emotion: { a: [['happy', 'happy.png', 1]] } },
    { name: '그룹 emp', chars: [single('a'), single('b', { viewScreen: 'imggen' }), group(['a', 'b'], 'emp')], sel: 2, emotion: { b: [['x', 'gen.png', 5]] } },
    { name: '그룹 single, 감정 기록 없음(첫 멤버)', chars: [single('a'), single('b'), group(['a', 'b'], 'single')], sel: 2, emotion: {} },
    { name: '그룹 single, 가장 최근 감정(시각이 큰 쪽)', chars: [single('a'), single('b'), single('c'), group(['a', 'b', 'c'], 'single')], sel: 3, emotion: { a: [['happy', 'ha.png', 100]], b: [['sad', 'sb.png', 300]], c: [['neutral', 'nc.png', 200]] } },
    { name: '그룹 single, 시각이 같으면 먼저 것', chars: [single('a'), single('b'), group(['a', 'b'], 'single')], sel: 2, emotion: { a: [['happy', 'ha.png', 100]], b: [['sad', 'sb.png', 100]] } },
    { name: '그룹 single, 시각이 0', chars: [single('a'), single('b'), group(['a', 'b'], 'single')], sel: 2, emotion: { a: [['happy', 'ha.png', 0]], b: [['sad', 'sb.png', 0]] } },
    { name: '그룹 single, 마지막 기록만 본다', chars: [single('a'), single('b'), group(['a', 'b'], 'single')], sel: 2, emotion: { a: [['happy', 'ha1.png', 900], ['sad', 'ha2.png', 10]], b: [['sad', 'sb.png', 50]] } },
    { name: '그룹 멤버가 하나도 없음', chars: [single('a'), group([], 'multiple')], sel: 1, emotion: {} },
    { name: '그룹 멤버를 못 찾음(Unknown Character)', chars: [single('a'), group(['a', 'ghost'], 'multiple')], sel: 1, emotion: {} },
    { name: '그룹 viewScreen 이 그 밖의 값', chars: [single('a'), group(['a'], 'none')], sel: 1, emotion: {} },
    { name: '캐릭터가 하나도 없음', chars: [], sel: 0, emotion: {} },
  ]
  for (const type of ['contain', 'plain', 'css'] as const) {
    for (const c of cases) {
      it(`${type}: ${c.name}`, async () => {
        await setOriginalWorld({ characters: c.chars }, c.sel, c.emotion)
        vi.spyOn(origCharacters, 'getCharImage').mockImplementation(imgFake as any)
        const db = snapshotDb()
        const emotion = await originalCharEmotion()
        const o = await settleAsync(() => origUtil.getEmotion(origDbMod.getDatabase(), structuredClone(emotion), type))
        const p = await settleAsync(() =>
          getEmotion(db.characters, c.sel, structuredClone(emotion), type, { findCharacterbyId: (id) => findCharacterbyId(db, id, () => 'unknown-id'), getCharImage: imgFake as any }),
        )
        expect(p).toEqual(o)
      })
    }
  }

  const embs: [string, string[][] | undefined][] = [
    ['neutral 이 있음', [['happy', 'a'], ['neutral', 'n']]],
    ['neutral 이 없음', [['happy', 'a']]],
    ['빈 목록', []],
    ['undefined', undefined],
    ['neutral 이 둘', [['neutral', 'first'], ['neutral', 'second']]],
  ]
  for (const [name, em] of embs) {
    it(`defaultEmotion: ${name}`, () => {
      expect(defaultEmotion(em as any)).toEqual(origUtil.defaultEmotion(em))
    })
  }

  for (const bg of ['', 'a', 'ab', 'background-file.png', '한글']) {
    it(`getCustomBackground: ${JSON.stringify(bg)}`, async () => {
      vi.spyOn(origCharacters, 'getCharImage').mockImplementation(imgFake as any)
      const o = await settleAsync(() => origUtil.getCustomBackground(bg))
      const p = await settleAsync(() => getCustomBackground(bg, imgFake as any))
      expect(p).toEqual(o)
    })
  }
})

// ============================================================== 그룹 말하는 순서
// 원본 group.ts 는 lodash/shuffle 을 쓴다. lodash 는 불러올 때의 Math.random 을 붙잡아 두고 쓰므로, 이미 불러온 lodash 는 시험이 정한 난수에 닿지 않는다.
// 그래서 같은 lodash 라이브러리를 시험이 정한 난수를 따르게 새로 불러(원본 함수는 그대로 두고 라이브러리 복사본만 새로 만든다) 원본 group.ts 를 그 위에서 돌린다.
const nodeRequire = createRequire(import.meta.url)
function loadFreshLodashShuffle(): (a: any[]) => any[] {
  for (const k of Object.keys(nodeRequire.cache)) {
    if (k.replace(/\\/g, '/').includes('/node_modules/lodash/')) delete nodeRequire.cache[k]
  }
  return nodeRequire('lodash/shuffle')
}
async function loadOriginalGroup(freshLodash: boolean): Promise<any> {
  if (!freshLodash) return await import('src/ts/process/group')
  const fresh = loadFreshLodashShuffle()
  vi.doMock('lodash/shuffle', () => ({ default: fresh, __esModule: true }))
  try {
    // 쿼리를 붙인 별도 모듈 id 라 group.ts 만 다시 평가된다(그 아래 util·stores 등은 지금 쓰는 것을 그대로 쓴다). 타입 선언은 쿼리 이름에 없다.
    // @ts-expect-error 쿼리가 붙은 모듈 경로
    return await import('src/ts/process/group?parityFreshLodash')
  } finally {
    vi.doUnmock('lodash/shuffle')
  }
}

describe('groupOrder', () => {
  const ids = ['a', 'b', 'c', 'd', 'e']
  const names: Record<string, string> = { a: 'Alice Smith', b: 'Bob', c: 'Carol Ann', d: 'Dave', e: 'Eve' }
  const mkChars = (n: number, talkness: (i: number) => number | undefined) =>
    ids.slice(0, n).map((id, i) => ({ id, talkness: talkness(i) as number, index: i }))
  const dbFor = (n: number) => ({ characters: ids.slice(0, n).map((id) => blankChar(id, { name: names[id], chaId: id })) })
  const language = navigator.language

  async function runBoth(grp: any, db: any, chars: any[], input: string) {
    await setOriginalWorld(db, 0)
    const snap = snapshotDb()
    const restoreO = fixWorld(CHAT_FIXED_NOW)
    const o = settleSync(() => grp.groupOrder(structuredClone(chars), input))
    restoreO()
    const restoreP = fixWorld(CHAT_FIXED_NOW)
    const p = settleSync(() =>
      groupOrder({ findCharacterbyId: (id) => findCharacterbyId(snap, id, () => 'unknown-id'), random: { random: () => Math.random() }, client: { language } }, structuredClone(chars), input),
    )
    restoreP()
    return { o, p }
  }

  // 새로 불러온 lodash 가 시험의 난수를 따르는지 먼저 본다. 같은 난수 열로 세 번 돌려 늘 같은 결과여야 한다.
  it('같은 난수 열로 원본을 세 번 돌리면 늘 같은 결과가 나온다(새로 불러온 lodash)', async () => {
    const grp = await loadOriginalGroup(true)
    const chars = mkChars(5, () => 0.5)
    const results: string[] = []
    for (let i = 0; i < 3; i++) {
      await setOriginalWorld(dbFor(5), 0)
      const restore = fixWorld(CHAT_FIXED_NOW)
      results.push(JSON.stringify(grp.groupOrder(structuredClone(chars), '')))
      restore()
    }
    expect(new Set(results).size).toBe(1)
  })

  it('참고: 처음부터 불러져 있던 lodash 는 시험의 난수에 닿지 않는다(그래서 새로 불러 쓴다)', async () => {
    const grp = await loadOriginalGroup(false)
    const chars = mkChars(5, () => 1)
    const results = new Set<string>()
    for (let i = 0; i < 6; i++) {
      await setOriginalWorld(dbFor(5), 0)
      const restore = fixWorld(CHAT_FIXED_NOW)
      results.add(JSON.stringify(grp.groupOrder(structuredClone(chars), '').map((c: any) => c.id)))
      restore()
    }
    // 닿지 않으면 순서가 사례마다 바뀐다. 닿는다면 이 시험은 틀린 전제를 알려 준다.
    expect(results.size).toBeGreaterThan(1)
  })

  const inputs = ['', 'hello there', 'alice', 'Alice', 'ALICE bob', 'dave eve carol', 'carol', 'Bob\nCarol', 'unknown words only', 'Smith', 'ann', 'alice alice alice', '  alice  ']
  const talkLevels: [string, (i: number) => number | undefined][] = [
    ['talkness 0', () => 0],
    ['talkness 1', () => 1],
    ['talkness 기본(undefined)', () => undefined],
    ['talkness 0.2', () => 0.2],
    ['talkness 0.8', () => 0.8],
    ['talkness 섞임', (i) => [0, 1, 0.5, 0.9, 0.1][i]],
  ]
  for (const n of [1, 2, 3, 5]) {
    for (const [tname, tf] of talkLevels) {
      for (const input of inputs) {
        it(`멤버 ${n}명, ${tname}, 입력 ${JSON.stringify(input)}`, async () => {
          const grp = await loadOriginalGroup(true)
          const { o, p } = await runBoth(grp, dbFor(n), mkChars(n, tf), input)
          expect(p).toEqual(o)
        })
      }
    }
  }

  it('아무도 안 뽑혀 while 로 고르는 경우(talkness 0, 이름도 안 불림)', async () => {
    const grp = await loadOriginalGroup(true)
    const { o, p } = await runBoth(grp, dbFor(3), mkChars(3, () => 0), 'nobody')
    expect(p).toEqual(o)
    expect('ok' in o && o.ok).toHaveLength(1)
  })

  it('이름이 불린 멤버가 맨 앞에 오고, 같은 멤버가 두 번 들어가지 않는다', async () => {
    const grp = await loadOriginalGroup(true)
    const { o, p } = await runBoth(grp, dbFor(5), mkChars(5, () => 1), 'carol alice')
    expect(p).toEqual(o)
    const idsOut = ('ok' in o ? o.ok : []).map((c: any) => c.id)
    expect(idsOut.slice(0, 2)).toEqual(['c', 'a'])
    expect(new Set(idsOut).size).toBe(idsOut.length)
  })

  it('같은 이름을 두 번 부르면 원본은 같은 멤버를 두 번 넣는다(둘 다 같다)', async () => {
    const grp = await loadOriginalGroup(true)
    const { o, p } = await runBoth(grp, dbFor(5), mkChars(5, () => 1), 'carol alice carol')
    expect(p).toEqual(o)
    expect(('ok' in o ? o.ok : []).slice(0, 3).map((c: any) => c.id)).toEqual(['c', 'a', 'c'])
  })

  it('db 에 없는 멤버 id(Unknown Character)도 같다', async () => {
    const grp = await loadOriginalGroup(true)
    const chars = [{ id: 'ghost', talkness: 1, index: 0 }, { id: 'a', talkness: 1, index: 1 }]
    const { o, p } = await runBoth(grp, dbFor(2), chars, 'unknown character')
    expect(p).toEqual(o)
  })

  it('chars 가 빈 배열이면 원본과 이 프로젝트 모두 undefined 하나를 넣고 끝난다', async () => {
    // 원본 group.ts:85-87 은 order 가 비어 있는 동안 chars[...] 를 더한다. chars 가 비면 undefined 를 더해 length 가 1 이 되어 끝난다.
    const grp = await loadOriginalGroup(true)
    const { o, p } = await runBoth(grp, dbFor(0), [], '')
    expect(p).toEqual(o)
    expect(o).toEqual({ ok: [undefined] })
  })
})
