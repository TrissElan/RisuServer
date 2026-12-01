// 화면의 원본 교차 확인: CustomSidebar(reference/src/lib/SideBars/CustomSidebar.svelte).
// 원본 svelte 컴포넌트를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과 src/view/SideBars/CustomSidebar 가 같은 상태로 만든 HTML 을 견준다.
// 원본은 DBState.db 와 $selectedCharID 스토어를 읽는다. 원본 DB 는 prepareOriginalDb 로, 이쪽 DB 는 그 깊은 복사본으로 채운다.
// 원본의 ModelList·SettingRenderer 는 진짜 원본 컴포넌트를 그린다(이쪽은 옮긴 화면 함수를 그린다).
import { describe, expect, it } from 'vitest'
import { registerCustomSidebarActions } from '../src/app/actions/SideBars/CustomSidebarActions'
import { CustomSidebar } from '../src/view/SideBars/CustomSidebar'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null))

const character = { chatPage: 0, chats: [{ bindedPersona: '' }] }
const persona = { name: 'Persona A', personaPrompt: '', icon: '', id: 'pid', note: 'a note' }

async function pair(dbExtra: Record<string, unknown>) {
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], characters: [character], personas: [persona], selectedPersona: 0, username: 'User', ...dbExtra })
  const pre = plain(originalDb)
  const stores = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(0)
  const Original = await loadOriginalComponent('lib/SideBars/CustomSidebar.svelte')
  const mounted = await mountOriginal(Original, {})
  const t = await createProjectView({ db: pre, now: NOW })
  t.session.stores.selectedCharID.set(0)
  const press = createProjectPress(t)
  registerCustomSidebarActions(press.registry, { getDatabase: () => t.db, ids: { uuid: () => 'new-id' } })
  const render = async () => (await CustomSidebar({}, t.ctx)).html
  const diff = async () => formatDiffs(diffMounted(mounted.host, await render()))
  return { originalDb, mounted, t, press, render, diff }
}

describe('CustomSidebar: 원본과 같다', () => {
  const cases: [string, Record<string, unknown>][] = [
    ['항목 없음', { customSidebarItems: [] }],
    ['preset(이름 있음)', { customSidebarItems: [{ id: 'p1', type: 'preset', subType: '', label: '' }], botPresets: [{ name: 'My Preset' }], botPresetsId: 0 }],
    ['preset(이름 없음)', { customSidebarItems: [{ id: 'p1', type: 'preset', subType: '', label: '' }], botPresets: [{ name: '' }], botPresetsId: 0 }],
    ['loadout(이름 있음)', { customSidebarItems: [{ id: 'l1', type: 'loadout', subType: '', label: '' }], lastLoadedLoadoutName: 'Loadout A' }],
    ['loadout(이름 없음)', { customSidebarItems: [{ id: 'l1', type: 'loadout', subType: '', label: '' }], lastLoadedLoadoutName: '' }],
    ['persona(묶이지 않음)', { customSidebarItems: [{ id: 'pe1', type: 'persona', subType: '', label: '' }] }],
    ['persona(묶임 + note)', { customSidebarItems: [{ id: 'pe1', type: 'persona', subType: '', label: '' }], characters: [{ chatPage: 0, chats: [{ bindedPersona: 'pid' }] }] }],
    ['model', { customSidebarItems: [{ id: 'm1', type: 'model', subType: '', label: '' }], aiModel: 'reverse_proxy' }],
    ['setting(display.zoomsize)', { customSidebarItems: [{ id: 's1', type: 'setting', subType: 'display.zoomsize', label: '' }] }],
  ]
  for (const [name, dbExtra] of cases) {
    it(name, async () => {
      const p = await pair(dbExtra)
      try {
        expect(await p.diff()).toBe('')
      } finally {
        p.mounted.destroy()
      }
    })
  }

  it('persona 핀 단추를 누르면 양쪽 모두 묶인 모습이 된다', async () => {
    const p = await pair({ customSidebarItems: [{ id: 'pe1', type: 'persona', subType: '', label: '' }] })
    try {
      expect(await p.diff()).toBe('')
      const pin = (el: Element) => el.tagName === 'BUTTON' && el.classList.contains('ml-2')
      pressOriginal(p.mounted, pin, { event: 'click' })
      await p.mounted.settle()
      await pressProject(p.press, await p.render(), pin, { event: 'click' })
      expect(await p.diff()).toBe('')
    } finally {
      p.mounted.destroy()
    }
  })

  it('preset 단추를 누르면 양쪽 모두 openPresetList 가 뒤집힌다', async () => {
    const p = await pair({ customSidebarItems: [{ id: 'p1', type: 'preset', subType: '', label: '' }], botPresets: [{ name: 'My Preset' }], botPresetsId: 0 })
    try {
      const stores = await import('src/ts/stores.svelte')
      const { get } = await import('svelte/store')
      expect(get(stores.openPresetList)).toBe(false)
      expect(p.t.session.stores.openPresetList.get()).toBe(false)
      pressOriginal(p.mounted, 'My Preset', { event: 'click' })
      await p.mounted.settle()
      await pressProject(p.press, await p.render(), 'My Preset', { event: 'click' })
      expect(get(stores.openPresetList)).toBe(true)
      expect(p.t.session.stores.openPresetList.get()).toBe(true)
    } finally {
      p.mounted.destroy()
    }
  })
})
