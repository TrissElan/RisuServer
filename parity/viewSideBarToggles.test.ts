// 화면의 원본 교차 확인: Toggles(reference/src/lib/SideBars/Toggles.svelte).
// 원본 svelte 컴포넌트를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과 src/view/SideBars/Toggles 가 같은 상태로 만든 HTML 을 견준다.
// - 상태는 원본 스토어(src/ts/stores.svelte)와 DB 에 값만 넣고, 이쪽은 세션 스토어와 DB 에 같은 값을 넣는다.
// - 원본 getModuleToggles() 의 모듈 전역 캐시(lastModules)가 앞선 사례에서 남지 않게 원본의 refreshModules 를 부른다.
// - 제외하는 기억 방식(SupaMemory·Hanurai·HypaMemory)의 토글은 이쪽이 그리지 않으므로, 그 분기를 켜는 상태는 사례로 두지 않는다(AGENTS.md 제외하는 기능).
import { afterEach, describe, expect, it } from 'vitest'
import { registerTogglesActions } from '../src/app/actions/SideBars/TogglesActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { Toggles } from '../src/view/SideBars/Toggles'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressOptions, PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null

afterEach(async () => {
  mounted?.destroy()
  mounted = null
  const s = await import('src/ts/stores.svelte')
  s.selectedCharID.set(-1)
  s.MobileGUI.set(false)
})

function chat(extra: Record<string, unknown> = {}) {
  return { message: [], note: '', name: 'Chat 1', localLore: [], bindedPersona: '', useLocallySetGlobalVariables: false, GLGlobalVariables: {}, scriptstate: {}, ...extra }
}

function char(extra: Record<string, unknown> = {}) {
  return { type: 'character', name: 'Alice', image: '', chats: [chat()], chatPage: 0, chaId: 'id-1', lastInteraction: 0, globalLore: [], supaMemory: false, customModuleToggle: '', ...extra }
}

interface Env {
  db: Record<string, unknown>
  charId: number
  mobile: boolean
  chara: boolean
  noContainer: boolean
}

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: PressOptions, mine?: PressOptions) => Promise<void>
  sameDb: () => void
}

// 원본과 이쪽을 같은 상태로 만들고, 조작을 양쪽에 보낸 뒤 HTML 과 DB 를 견줄 수 있게 돌려준다.
async function pair(env: Env): Promise<Pair> {
  const originalDb = await prepareOriginalDb(env.db)
  const s = await import('src/ts/stores.svelte')
  s.selectedCharID.set(env.charId)
  s.MobileGUI.set(env.mobile)
  const modulesMod = await import('src/ts/process/modules')
  modulesMod.refreshModules()

  const Original = await loadOriginalComponent('lib/SideBars/Toggles.svelte')
  const originalProps: Record<string, unknown> = { noContainer: env.noContainer }
  if (env.chara) {
    originalProps.chara = originalDb.characters[env.charId]
  }
  mounted = await mountOriginal(Original, originalProps)
  const t = await createProjectView({ db: plain(originalDb), now: NOW })
  t.session.stores.selectedCharID.set(env.charId)
  t.session.stores.MobileGUI.set(env.mobile)
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerTogglesActions(press.registry, { getDatabase: () => t.db })
  const projectProps: Parameters<typeof Toggles>[0] = { noContainer: env.noContainer }
  if (env.chara) {
    projectProps.chara = t.db.characters[env.charId]
  }
  const render = async () => (await Toggles(projectProps, t.ctx)).html
  const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
  const both = async (target: PressTarget, original: PressOptions = {}, mine: PressOptions = original) => {
    pressOriginal(mounted!, target, original)
    await mounted!.settle()
    await pressProject(press, await render(), target, mine)
    await mounted!.settle()
  }
  const sameDb = () => expect(snapshot(t.db)).toEqual(snapshot(originalDb))
  return { original: mounted, originalDb, mineDb: t.db, render, diff, both, sameDb }
}

// 조작 뒤에 견줄 DB 값. 토글이 고치는 자리만 본다.
function snapshot(db: Record<string, any>) {
  const char = db.characters[0]
  const chat = char.chats[0]
  return {
    globalChatVariables: { ...db.globalChatVariables },
    gl: { ...(chat.GLGlobalVariables ?? {}) },
    localVars: !!chat.useLocallySetGlobalVariables,
    supaMemory: !!char.supaMemory,
    jailbreakToggle: !!db.jailbreakToggle,
  }
}

async function runCase(env: Env): Promise<void> {
  const p = await pair(env)
  try {
    expect(await p.diff(), `원본\n${p.original.html()}\n이쪽\n${await p.render()}`).toBe('')
  } finally {
    p.original.destroy()
    mounted = null
  }
}

const base = {
  characters: [char()],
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
}

describe('Toggles: 원본과 같다', () => {
  it('토글이 적고 바깥 상자가 없을 때(원본 198-224행)', async () => {
    await runCase({
      db: { ...base, customPromptTemplateToggle: 'a=Alpha\nb=Beta' },
      charId: 0,
      mobile: false,
      chara: false,
      noContainer: false,
    })
  })

  it('토글이 5개를 넘고 바깥 상자를 쓸 때, jailbreak·HypaMemory·MobileGUI(원본 181-197행)', async () => {
    await runCase({
      db: {
        ...base,
        characters: [char({ supaMemory: true })],
        customPromptTemplateToggle: 'a=A\nb=B\nc=C\nd=D\ne=E',
        globalChatVariables: { toggle_a: '1' },
        jailbreak: 'some jailbreak',
        jailbreakToggle: true,
        hypaV3: true,
      },
      charId: 0,
      mobile: true,
      chara: true,
      noContainer: false,
    })
  })

  it('모든 토글 종류와 채팅에 있는 전역 변수(핀), noContainer(원본 103-179행)', async () => {
    await runCase({
      db: {
        ...base,
        characters: [char({ chats: [chat({ GLGlobalVariables: { toggle_a: '1' } })] })],
        customPromptTemplateToggle: 'a=Alpha\nb=Beta=select=One,Two\nc=Gamma=text\nd=Delta=textarea\ne=Caption=caption\nf=Div=divider\ng=Group=group\nh=Child\ni==groupEnd\nj=Last',
        globalChatVariables: { toggle_a: '1', toggle_b: '1', toggle_c: 'hello', toggle_d: 'multi' },
      },
      charId: 0,
      mobile: false,
      chara: false,
      noContainer: true,
    })
  })

  it('모듈 토글과 캐릭터의 customModuleToggle 을 함께 읽는다(원본 70-92행)', async () => {
    await runCase({
      db: {
        ...base,
        characters: [char({ customModuleToggle: 'm=ModuleToggle' })],
        customPromptTemplateToggle: 'a=Alpha',
        modules: [{ id: 'mod1', customModuleToggle: 'n=ModuleToggle2' }],
        enabledModules: ['mod1'],
      },
      charId: 0,
      mobile: false,
      chara: false,
      noContainer: false,
    })
  })

  it('promptTemplate 의 jailbreak 항목으로 jailbreakToggle 을 그린다(원본 28-54행)', async () => {
    await runCase({
      db: {
        ...base,
        customPromptTemplateToggle: 'a=Alpha',
        promptTemplate: [{ type: 'jailbreak', type2: 'normal', text: '', role: 'system' }],
      },
      charId: 0,
      mobile: false,
      chara: false,
      noContainer: false,
    })
  })
})

const checkbox = (alt: string) => (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox' && el.getAttribute('alt') === alt
const pinButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === '📌'
const selectInput = (el: Element) => el.tagName === 'SELECT'
const textInput = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text'
const textAreaInput = (el: Element) => el.tagName === 'TEXTAREA'

const env = (db: Record<string, unknown>, chara = false): Env => ({ db: { ...base, ...db }, charId: 0, mobile: false, chara, noContainer: false })

interface Interaction {
  name: string
  env: Env
  target: PressTarget
  original: PressOptions
  mine: PressOptions
  check: (db: Record<string, any>) => void
}

const interactions: Interaction[] = [
  { name: '체크 토글을 누르면 전역 변수가 1 이 되고 화면이 바뀐다(원본 169-176행)', env: env({ customPromptTemplateToggle: 'a=Alpha' }), target: checkbox('Alpha'), original: { event: 'click' }, mine: { event: 'change', value: true }, check: (db) => expect(db.globalChatVariables.toggle_a).toBe('1') },
  { name: '핀 단추를 누르면 채팅의 전역 변수가 지워지고 핀이 사라진다(원본 103-111행)', env: env({ characters: [char({ chats: [chat({ GLGlobalVariables: { toggle_b: '1' } })] })], customPromptTemplateToggle: 'b=Beta=select=One,Two' }), target: pinButton, original: {}, mine: {}, check: (db) => expect(db.characters[0].chats[0].GLGlobalVariables.toggle_b).toBeUndefined() },
  { name: 'select 를 바꾸면 전역 변수가 그 값이 된다(원본 125-135행)', env: env({ customPromptTemplateToggle: 'b=Beta=select=One,Two' }), target: selectInput, original: { event: 'change', value: '1' }, mine: { event: 'change', value: '1' }, check: (db) => expect(db.globalChatVariables.toggle_b).toBe('1') },
  { name: 'text 칸을 바꾸면 전역 변수가 그 글이 된다(원본 136-142행)', env: env({ customPromptTemplateToggle: 'c=Gamma=text' }), target: textInput, original: { event: 'change', value: 'hello' }, mine: { event: 'change', value: 'hello' }, check: (db) => expect(db.globalChatVariables.toggle_c).toBe('hello') },
  { name: 'textarea 칸을 바꾸면 전역 변수가 그 글이 된다(원본 143-154행)', env: env({ customPromptTemplateToggle: 'd=Delta=textarea' }), target: textAreaInput, original: { event: 'change', value: 'multi' }, mine: { event: 'change', value: 'multi' }, check: (db) => expect(db.globalChatVariables.toggle_d).toBe('multi') },
  { name: 'jailbreak 체크를 누르면 db.jailbreakToggle 이 바뀐다(원본 185-205행)', env: env({ customPromptTemplateToggle: 'a=Alpha', jailbreak: 'some jailbreak' }), target: checkbox('Toggle Jailbreak'), original: { event: 'click' }, mine: { event: 'change', value: true }, check: (db) => expect(db.jailbreakToggle).toBe(true) },
  { name: 'HypaMemory 체크를 누르면 그 캐릭터의 supaMemory 가 바뀐다(원본 192-211행)', env: env({ characters: [char({ supaMemory: false })], customPromptTemplateToggle: 'a=Alpha', hypaV3: true }, true), target: checkbox('Toggle HypaMemory'), original: { event: 'click' }, mine: { event: 'change', value: true }, check: (db) => expect(db.characters[0].supaMemory).toBe(true) },
  { name: 'Local Toggles 체크를 누르면 채팅의 useLocallySetGlobalVariables 가 바뀐다(원본 213-223행)', env: env({ customPromptTemplateToggle: 'a=Alpha' }, true), target: checkbox('Local Toggles'), original: { event: 'click' }, mine: { event: 'change', value: true }, check: (db) => expect(db.characters[0].chats[0].useLocallySetGlobalVariables).toBe(true) },
]

describe('Toggles: 조작이 원본과 같다', () => {
  for (const c of interactions) {
    it(c.name, async () => {
      const p = await pair(c.env)
      await p.both(c.target, c.original, c.mine)
      c.check(p.originalDb)
      p.sameDb()
      expect(await p.diff()).toBe('')
    })
  }
})
