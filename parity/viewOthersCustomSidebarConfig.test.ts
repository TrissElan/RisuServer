// 화면의 원본 교차 확인: 사용자 지정 사이드바 설정 창(reference/src/lib/Others/CustomSidebarConfig.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Others/CustomSidebarConfig 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 상태 갈래(list 비었을 때·여럿일 때, add, addSettingsSubmenu 의 빈 검색·걸러진 검색)를 전부 본다.
// 더한 항목은 원본과 같은 모양이어야 한다(id 만 다르다: 원본은 crypto.randomUUID, 이쪽은 고정 생성기).
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerCustomSidebarConfigActions } from '../src/app/actions/Others/CustomSidebarConfigActions'
import { createSettingCatalogs } from '../src/app/setting/catalog'
import type { Database } from '../src/domain/database'
import { CustomSidebarConfig } from '../src/view/Others/CustomSidebarConfig'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const CLOSE_TEXT = 'Close'

let mounted: MountedOriginal | null = null
beforeAll(async () => {
  await loadOriginalComponent('lib/Others/CustomSidebarConfig.svelte')
}, 180_000)
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

const base = {
  characters: [],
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

// DB 비교용: id 는 양쪽이 다르다(원본 crypto.randomUUID). 나머지 모양만 본다.
function shape(items: Record<string, any>[]) {
  return items.map((i) => ({ type: i.type, subType: i.subType, label: i.label }))
}

interface Pair {
  original: MountedOriginal
  originalItems: () => Record<string, any>[]
  mineItems: () => Record<string, any>[]
  originalOpen: () => boolean
  mineOpen: () => boolean
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, opts?: { event?: string, nth?: number, value?: unknown }) => Promise<void>
  sameItems: () => void
}

async function pair(dbOverrides: Record<string, unknown> = {}, open = true): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/Others/CustomSidebarConfig.svelte')
  const originalDb = await prepareOriginalDb({ ...base, ...dbOverrides })
  const s = await import('src/ts/stores.svelte')
  s.customSideBarConfigDialogStore.open = open
  mounted = await mountOriginal(Original, {})
  const t = await createProjectView({ db: plain(originalDb) as Database, now: NOW })
  t.session.stores.customSideBarConfigDialogStore.open = open
  const mineDb = t.db as unknown as Database
  const press = createProjectPress(t)
  registerCustomSidebarConfigActions(press.registry, {
    getDatabase: () => mineDb,
    getLanguage: () => t.ctx.language,
    ids: { uuid: () => 'new-id' },
    catalogs: createSettingCatalogs(),
  })
  const render = async () => (await CustomSidebarConfig({}, t.ctx)).html
  const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
  const both = async (target: PressTarget, opts: { event?: string, nth?: number, value?: unknown } = {}) => {
    pressOriginal(mounted!, target, opts)
    await mounted!.settle()
    await pressProject(press, await render(), target, opts)
    await mounted!.settle()
  }
  return {
    original: mounted,
    originalItems: () => originalDb.customSidebarItems,
    mineItems: () => mineDb.customSidebarItems,
    originalOpen: () => s.customSideBarConfigDialogStore.open,
    mineOpen: () => t.session.stores.customSideBarConfigDialogStore.open,
    render,
    diff,
    both,
    sameItems: () => {
      expect(shape(mineDb.customSidebarItems)).toEqual(shape(originalDb.customSidebarItems))
    },
  }
}

describe('CustomSidebarConfig: 그린 모습이 원본과 같다', () => {
  it('항목이 없는 목록', async () => {
    const p = await pair()
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('No custom sidebar items configured')
  })

  it('항목이 여럿인 목록', async () => {
    const p = await pair({
      customSidebarItems: [
        { id: 'a', type: 'model', subType: 'none', label: 'Model' },
        { id: 'b', type: 'setting', subType: 'display.theme', label: 'Theme' },
      ],
    })
    expect(await p.diff()).toBe('')
  })

  it('추가 쪽', async () => {
    const p = await pair()
    await p.both('Add Item')
    expect(await p.diff()).toBe('')
  })

  it('설정 항목 쪽(검색 빈 때)', async () => {
    const p = await pair()
    await p.both('Add Item')
    await p.both('Settings')
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('input[placeholder="Search..."]')).not.toBeNull()
  })

  it('설정 항목 쪽(검색으로 걸러진 때)', async () => {
    const p = await pair()
    await p.both('Add Item')
    await p.both('Settings')
    await p.both((el) => el.tagName === 'INPUT', { event: 'input', value: 'theme' })
    expect(await p.diff()).toBe('')
  })
})

describe('CustomSidebarConfig: 조작이 원본과 같다', () => {
  it('항목 단추를 누르면 원본과 같은 모양의 항목이 더해지고 목록으로 돌아간다', async () => {
    const p = await pair()
    await p.both('Add Item')
    await p.both('Model')
    expect(shape(p.mineItems())).toEqual(shape(p.originalItems()))
    expect(p.originalItems()).toHaveLength(1)
    p.sameItems()
    expect(await p.diff()).toBe('')
  })

  it('설정 항목을 고르면 label 이 언어 표의 글로 더해진다', async () => {
    const p = await pair()
    await p.both('Add Item')
    await p.both('Settings')
    await p.both('Theme')
    expect(p.originalItems()[0]).toMatchObject({ type: 'setting', subType: 'display.theme' })
    p.sameItems()
    expect(await p.diff()).toBe('')
  })

  it('Delete 단추는 그 항목을 지운다', async () => {
    const p = await pair({
      customSidebarItems: [
        { id: 'a', type: 'model', subType: 'none', label: 'Model' },
        { id: 'b', type: 'persona', subType: 'none', label: 'Persona' },
      ],
    })
    await p.both('Delete', { nth: 0 })
    expect(p.originalItems().map((i) => i.id)).toEqual(['b'])
    expect(p.mineItems().map((i) => i.id)).toEqual(['b'])
    expect(await p.diff()).toBe('')
  })

  it('Close 단추는 창을 끈다', async () => {
    const p = await pair()
    await p.both(CLOSE_TEXT)
    expect(p.originalOpen()).toBe(false)
    expect(p.mineOpen()).toBe(false)
  })

  it('배경을 누르면 창이 닫힌다', async () => {
    const p = await pair()
    await p.both((el) => el.tagName === 'DIV' && el.classList.contains('fixed'))
    expect(p.originalOpen()).toBe(false)
    expect(p.mineOpen()).toBe(false)
  })
})
