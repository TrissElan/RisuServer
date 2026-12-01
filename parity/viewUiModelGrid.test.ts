// 화면의 원본 교차 확인: 모델 고르기 화면 가운데 ModelGrid, OpenrouterProviderList.
// 틀은 viewUiGuiSelect.test.ts 와 같다(원본 mount, 부모 값은 SvelteMap 접근자, 같은 조작을 양쪽에 한다).
// 이 두 컴포넌트는 목록을 props 로 받으므로 네트워크가 없다. 원본 쪽 값은 원본 컴포넌트 그대로 돈다.
import { SvelteMap } from 'svelte/reactivity'
import { afterEach, describe, expect, it } from 'vitest'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiModelActions } from '../src/app/actions/UI/model'
import type { ModelGridItem, ModelGridPinnedItem } from '../src/engine/llm/catalog/remote/modelGrid'
import { ModelGrid } from '../src/view/UI/ModelGrid'
import type { ModelGridProps } from '../src/view/UI/ModelGrid'
import { OpenrouterProviderList } from '../src/view/UI/OpenrouterProviderList'
import type { OpenrouterProviderListProps } from '../src/view/UI/OpenrouterProviderList'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressOptions, PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

// 부모가 bind:value 로 묶은 변수. 원본에는 접근자로 넘기고, 이쪽 부모 동작은 같은 변수를 고친다.
function parentState(initial: Record<string, unknown>) {
  const map = new SvelteMap<string, unknown>(Object.entries(initial))
  return {
    map,
    accessors(keys: string[], extra: Record<string, unknown> = {}) {
      const out: Record<string, unknown> = { ...extra }
      for (const key of keys) {
        Object.defineProperty(out, key, { enumerable: true, get: () => map.get(key), set: (v: unknown) => { map.set(key, v) } })
      }
      return out
    },
  }
}

interface Pair {
  original: MountedOriginal
  render: () => Promise<string>
  press: ReturnType<typeof createProjectPress>
  // 이쪽 부모 동작이 받은 입력(동작 이름 → 받은 값들)
  log: Record<string, unknown[]>
  diff: () => Promise<string>
}

async function pair(file: string, originalProps: Record<string, unknown>, view: (t: Awaited<ReturnType<typeof createProjectView>>) => Promise<{ html: string }>, onParent?: (name: string, input: unknown) => void): Promise<Pair> {
  const Original = await loadOriginalComponent(file)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
  mounted = await mountOriginal(Original, originalProps)
  const t = await createProjectView({ db, now: NOW })
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerUiModelActions(press.registry, {
    logger: t.logger,
    getDatabase: () => db,
    remote: {
      horde: { getHordeModels: async () => [] },
      nanoGPT: { getNanoGPTBalance: async () => null, getNanoGPTSubscription: async () => null, getNanoGPTModelProviders: async () => null },
    },
  })
  const log: Record<string, unknown[]> = {}
  for (const name of ['set', 'onselect', 'onChange', 'onclick']) {
    press.registry.register({ name: `test/Parent.svelte#${name}`, run: ({ input }) => { (log[name] ??= []).push(input); onParent?.(name, input) } })
  }
  const render = async () => (await view(t)).html
  return {
    original: mounted, render, press, log,
    diff: async () => formatDiffs(diffMounted(mounted!.host, await render())),
  }
}

async function pressBoth(p: Pair, target: PressTarget, original: Pick<PressOptions, 'event' | 'nth' | 'value'> = {}, mine: PressOptions = original) {
  pressOriginal(p.original, target, original)
  await p.original.settle()
  await pressProject(p.press, await p.render(), target, mine)
}

const button = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes(text)
const exactButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text

const pinned: ModelGridPinnedItem[] = [
  { id: 'risu/free', displayName: 'Free Auto', providerName: 'Risu' },
  { id: 'openrouter/auto', displayName: 'OpenRouter Auto', providerName: 'OpenRouter' },
]

const items: ModelGridItem[] = [
  { id: 'openai/gpt-4o', displayName: 'GPT-4o <fast>', providerName: 'OpenAI', description: 'Fast "multimodal" & cheap', context_length: 128000, sortPrice: 2.5, prices: [{ label: 'In', value: '$2.50' }, { label: 'Out', value: '$10.00' }] },
  { id: 'anthropic/claude-x', displayName: 'Claude X', providerName: 'Anthropic', description: '', context_length: 1_000_000, sortPrice: 3, prices: [{ label: 'In', value: '$3.00' }] },
  { id: 'free/model', displayName: 'Free Model', providerName: 'Zeta', description: 'Costs nothing', context_length: 0, sortPrice: 0, prices: [{ label: 'In', value: 'Free' }] },
  { id: 'unknown/price', displayName: 'Mystery', providerName: 'Anthropic', description: '', context_length: 8192, sortPrice: Infinity, prices: [] },
  { id: 'unknown/price2', displayName: 'Another Mystery', providerName: 'Beta', description: '', context_length: 32000, sortPrice: Infinity, prices: [] },
  { id: 'cheap/one', displayName: 'Cheap One', providerName: 'OpenAI', description: 'second', context_length: 4096, sortPrice: 0.15, prices: [{ label: 'In', value: '$0.15' }] },
]

describe('ModelGrid: 원본과 같다', () => {
  const cases: [string, Omit<ModelGridProps, 'bind' | 'onselect' | 'instance'>][] = [
    ['받는 중(loading)', { loading: true }],
    ['받는 중이고 고정 항목이 있다', { loading: true, pinnedItems: pinned }],
    ['목록이 비어 있다(받지 못함)', { items: [] }],
    ['목록이 비어 있고 고정 항목이 있다', { items: [], pinnedItems: pinned }],
    ['기본: value 없음', { items }],
    ['value 가 항목이다', { items, value: 'anthropic/claude-x' }],
    ['value 가 고정 항목이다', { items, pinnedItems: pinned, value: 'risu/free' }],
    ['value 가 목록에 없다', { items, value: 'custom/typed' }],
    ['showSubBadge', { items, value: 'free/model', showSubBadge: true }],
    ['showSubBadge, 목록에 없는 value', { items, value: 'custom/typed', showSubBadge: true }],
    ['selectedLabelOverride', { items, value: 'free/model', selectedLabelOverride: 'Cloud / Custom <name>' }],
    ['selectedLabelOverride + showSubBadge', { items, selectedLabelOverride: 'Sub model', showSubBadge: true }],
  ]
  for (const [name, props] of cases) {
    it(name, async () => {
      const parent = parentState({ value: props.value ?? '' })
      const p = await pair('lib/UI/ModelGrid.svelte', parent.accessors(['value'], { ...props, value: undefined }), (t) => ModelGrid({ ...props, bind: { name: 'test/Parent.svelte#set' } }, t.ctx))
      expect(await p.diff()).toBe('')
    })
  }

  // 한 쌍을 만들고 같은 조작을 하는 틀. 부모 변수는 두 쪽이 각자 가진다.
  async function gridPair(props: Omit<ModelGridProps, 'bind' | 'onselect' | 'instance'>) {
    const parent = parentState({ value: props.value ?? '' })
    const selected: unknown[][] = []
    let mine: string = props.value ?? ''
    const p = await pair(
      'lib/UI/ModelGrid.svelte',
      parent.accessors(['value'], { ...props, value: undefined, onselect: (id: string, name: string) => { selected.push([id, name]) } }),
      (t) => ModelGrid({ ...props, value: mine, bind: { name: 'test/Parent.svelte#set' }, onselect: { name: 'test/Parent.svelte#onselect' } }, t.ctx),
      (name, input) => { if (name === 'set') mine = input as string },
    )
    return { p, parent, selected, mine: () => mine }
  }

  it('항목을 고르면 부모의 값이 그 id 가 되고 onselect 가 (id, 이름)을 받는다', async () => {
    const { p, parent, selected, mine } = await gridPair({ items, pinnedItems: pinned })
    expect(await p.diff()).toBe('')
    for (const text of ['Claude X', 'Free Model', 'GPT-4o <fast>']) {
      await pressBoth(p, button(text))
      expect(mine()).toBe(parent.map.get('value'))
      expect(await p.diff(), text).toBe('')
    }
    expect(selected).toEqual([['anthropic/claude-x', 'Claude X'], ['free/model', 'Free Model'], ['openai/gpt-4o', 'GPT-4o <fast>']])
    expect(p.log.onselect).toEqual([{ id: 'anthropic/claude-x', displayName: 'Claude X' }, { id: 'free/model', displayName: 'Free Model' }, { id: 'openai/gpt-4o', displayName: 'GPT-4o <fast>' }])
    expect(p.log.set).toEqual(['anthropic/claude-x', 'free/model', 'openai/gpt-4o'])
  })

  it('고정 항목을 고르면 값만 바뀌고 onselect 는 부르지 않는다', async () => {
    const { p, parent, selected, mine } = await gridPair({ items, pinnedItems: pinned, value: 'free/model' })
    await pressBoth(p, button('Free Auto'))
    expect(parent.map.get('value')).toBe('risu/free')
    expect(mine()).toBe('risu/free')
    expect(selected).toEqual([])
    expect(p.log.onselect).toBeUndefined()
    expect(await p.diff()).toBe('')
    await pressBoth(p, button('OpenRouter Auto'))
    expect(mine()).toBe('openrouter/auto')
    expect(await p.diff()).toBe('')
  })

  it('정렬 기준과 방향을 바꾼 모습(이름, 가격, 공급자, 오름차순, 내림차순)', async () => {
    const { p } = await gridPair({ items })
    for (const label of ['Name', 'Asc', 'Desc', 'Provider', 'Desc', 'Asc', 'Price', 'Desc', 'Asc', 'Price']) {
      await pressBoth(p, exactButton(label))
      expect(await p.diff(), label).toBe('')
    }
  })

  it('검색어: 여러 낱말, 대소문자, 공급자와 id 도 찾는다, 맞는 것이 없으면 안내 글', async () => {
    const { p } = await gridPair({ items, pinnedItems: pinned })
    const box = (el: Element) => el.tagName === 'INPUT'
    for (const query of ['claude', 'OPENAI cheap', 'anthropic', 'free/model', '  gpt   4o  ', 'zzz-no-match "x" <b>', '', '   ', 'a']) {
      await pressBoth(p, box, { event: 'input', value: query })
      expect(await p.diff(), JSON.stringify(query)).toBe('')
    }
  })

  it('검색어와 정렬을 함께 쓰고, 검색 결과에서 고른다', async () => {
    const { p, parent, mine } = await gridPair({ items, showSubBadge: true })
    await pressBoth(p, exactButton('Name'))
    await pressBoth(p, (el) => el.tagName === 'INPUT', { event: 'input', value: 'o' })
    expect(await p.diff()).toBe('')
    await pressBoth(p, exactButton('Desc'))
    expect(await p.diff()).toBe('')
    await pressBoth(p, button('Cheap One'))
    expect(mine()).toBe(parent.map.get('value'))
    expect(mine()).toBe('cheap/one')
    expect(await p.diff()).toBe('')
  })

  it('받는 중에는 검색 칸과 정렬 단추가 없다', async () => {
    const { p } = await gridPair({ loading: true, items })
    expect(p.original.host.querySelector('input')).toBeNull()
    expect(await p.diff()).toBe('')
  })
})

describe('OpenrouterProviderList: 원본과 같다', () => {
  const options = [{ name: 'OpenAI', slug: 'openai' }, { name: 'Anthropic <b>', slug: 'anthropic' }, { name: 'Together', slug: 'together' }]
  const cases: [string, Omit<OpenrouterProviderListProps, 'bind' | 'onChange' | 'onclick' | 'instance'>][] = [
    ['value 가 있다, 닫힘', { value: 'openai', options }],
    ['value 가 비어 있다', { options }],
    ['options 가 없다', { value: 'x' }],
    ['값에 특수 문자', { value: 'a "b" <c> & d', options }],
  ]
  for (const [name, props] of cases) {
    it(name, async () => {
      const parent = parentState({ value: props.value ?? '' })
      const p = await pair('lib/UI/OpenrouterProviderList.svelte', parent.accessors(['value'], { ...props, value: undefined }), (t) => OpenrouterProviderList({ ...props, bind: { name: 'test/Parent.svelte#set' } }, t.ctx))
      expect(await p.diff()).toBe('')
    })
  }

  async function listPair(props: Omit<OpenrouterProviderListProps, 'bind' | 'onChange' | 'onclick' | 'instance'>, withOnclick = false) {
    const parent = parentState({ value: props.value ?? '' })
    const changed: string[] = []
    const clicked: number[] = []
    let mine: string = props.value ?? ''
    const p = await pair(
      'lib/UI/OpenrouterProviderList.svelte',
      parent.accessors(['value'], { ...props, value: undefined, onChange: (v: string) => { changed.push(v) }, ...(withOnclick ? { onclick: () => { clicked.push(1) } } : {}) }),
      (t) => OpenrouterProviderList({ ...props, value: mine, bind: { name: 'test/Parent.svelte#set' }, onChange: { name: 'test/Parent.svelte#onChange' }, ...(withOnclick ? { onclick: { name: 'test/Parent.svelte#onclick' } } : {}) }, t.ctx),
      (name, input) => { if (name === 'set') mine = input as string },
    )
    return { p, parent, changed, clicked, mine: () => mine }
  }

  it('열면 창이 나오고, 공급자를 고르면 값이 바뀌고 닫히고 onChange 가 불린다', async () => {
    const { p, parent, changed, mine } = await listPair({ value: 'openai', options })
    await pressBoth(p, (el) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'openai')
    expect(await p.diff()).toBe('')
    await pressBoth(p, button('Anthropic <b> (anthropic)'))
    expect(parent.map.get('value')).toBe('anthropic')
    expect(mine()).toBe('anthropic')
    expect(changed).toEqual(['anthropic'])
    expect(p.log.onChange).toEqual(['anthropic'])
    expect(await p.diff()).toBe('')
  })

  it('되돌아가기 단추와 바깥 배경을 누르면 값을 바꾸지 않고 닫힌다', async () => {
    const { p, parent, mine } = await listPair({ value: 'openai', options })
    const opener = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'openai'
    await pressBoth(p, opener)
    await pressBoth(p, (el) => el.tagName === 'BUTTON' && el.getAttribute('title') === 'Back')
    expect(await p.diff()).toBe('')
    await pressBoth(p, opener)
    expect(await p.diff()).toBe('')
    await pressBoth(p, (el) => el.getAttribute('role') === 'button' && el.className.includes('fixed'))
    expect(await p.diff()).toBe('')
    expect(parent.map.get('value')).toBe('openai')
    expect(mine()).toBe('openai')
  })

  it('창 안쪽(제목 칸)을 눌러도 닫히지 않고, onclick 은 안쪽 어디를 눌러도 불린다', async () => {
    const { p, clicked } = await listPair({ value: 'openai', options }, true)
    await pressBoth(p, (el) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'openai')
    await pressBoth(p, (el) => el.tagName === 'H1')
    expect(await p.diff()).toBe('')
    expect(clicked).toEqual([1])
    expect(p.log.onclick).toEqual([null])
    // 되돌아가기 단추를 눌러도 이벤트가 안쪽 칸까지 올라가 onclick 이 한 번 더 불린다
    await pressBoth(p, (el) => el.tagName === 'BUTTON' && el.getAttribute('title') === 'Back')
    expect(clicked).toEqual([1, 1])
    expect(p.log.onclick).toEqual([null, null])
    expect(await p.diff()).toBe('')
  })

  it('직접 입력: 글을 치면 값은 그대로이고, 변경이 끝나면 그 글로 고르고 닫힌다', async () => {
    const { p, parent, changed, mine } = await listPair({ value: 'openai', options })
    const opener = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'openai'
    const box = (el: Element) => el.tagName === 'INPUT'
    await pressBoth(p, opener)
    await pressBoth(p, box, { event: 'input', value: 'my-provider' })
    expect(await p.diff()).toBe('')
    expect(parent.map.get('value')).toBe('openai')
    expect(mine()).toBe('openai')
    await pressBoth(p, box, { event: 'change', value: 'my-provider' })
    expect(parent.map.get('value')).toBe('my-provider')
    expect(mine()).toBe('my-provider')
    expect(changed).toEqual(['my-provider'])
    expect(await p.diff()).toBe('')
    // 다시 열면 칸에는 방금 친 글이 남아 있다(원본의 custom 은 컴포넌트가 사는 동안 남는다)
    await pressBoth(p, (el) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'my-provider')
    expect(await p.diff()).toBe('')
  })

  it('직접 입력 칸을 비운 채 변경하면 빈 글로 고른다', async () => {
    const { p, parent, changed, mine } = await listPair({ value: 'openai', options })
    await pressBoth(p, (el) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'openai')
    await pressBoth(p, (el) => el.tagName === 'INPUT', { event: 'change', value: '' })
    expect(parent.map.get('value')).toBe('')
    expect(mine()).toBe('')
    expect(changed).toEqual([''])
    expect(await p.diff()).toBe('')
  })
})
