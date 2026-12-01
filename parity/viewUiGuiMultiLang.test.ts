// 화면의 원본 교차 확인: 공용 위젯(UI/GUI) 가운데 MultiLangDisplay, MultiLangInput.
// 틀은 viewUiGuiBasic.test.ts 와 같다(원본 mount, 부모 값은 SvelteMap 접근자, 같은 조작을 양쪽에 한다).
// 원본 MultiLangInput 은 만들어질 때 부모의 value 를 정리한 글로 다시 쓴다(MultiLangInput.svelte:34). 서버판은 그리는 중에 부모의 값을 쓰지 못하므로
// 부모의 value 를 원본이 쓴 글로 바꾸지 않고 정리된 모습으로 그린다. 그래서 이 파일은 '그려진 모습'과 '조작 뒤 부모가 받은 글'을 견주고,
// 만들어질 때 부모에 쓰는 일은 시험 안에서 확인만 한다(차이로 보고한 항목).
import { SvelteMap } from 'svelte/reactivity'
import { afterEach, describe, expect, it } from 'vitest'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { initialMultiLangValue } from '../src/app/actions/UI/GUI/multiLangModel'
import { toLangName } from '../src/shared/multilang'
import { MultiLangDisplay } from '../src/view/UI/GUI/MultiLangDisplay'
import { MultiLangInput } from '../src/view/UI/GUI/MultiLangInput'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

function parentState(initial: Record<string, unknown>) {
  const map = new SvelteMap<string, unknown>(Object.entries(initial))
  return {
    map,
    accessors(keys: string[], extra: Record<string, unknown> = {}) {
      // 펼침(...)은 접근자를 값으로 바꿔 버리므로 한 객체에 접근자를 정의하고 나머지 props 를 그 위에 얹는다.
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
  diff: () => Promise<string>
}

async function pair(file: string, originalProps: Record<string, unknown>, view: (t: Awaited<ReturnType<typeof createProjectView>>) => Promise<{ html: string }>, db: Record<string, unknown> = {}): Promise<Pair> {
  const Original = await loadOriginalComponent(file)
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...db })
  mounted = await mountOriginal(Original, originalProps)
  const t = await createProjectView({ db: originalDb, now: NOW })
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  const render = async () => (await view(t)).html
  return {
    original: mounted, render, press,
    diff: async () => formatDiffs(diffMounted(mounted!.host, await render())),
  }
}

async function pressBoth(p: Pair, target: PressTarget, original: { event?: string, value?: unknown, nth?: number } = {}, mine: { event?: string, value?: unknown, nth?: number } = original) {
  pressOriginal(p.original, target, original)
  await p.original.settle()
  await pressProject(p.press, await p.render(), target, mine)
}

const MULTI = 'x\n# `en`\nEnglish <b>\n# `ko`\n안녕\n# `ja`\nこんにちは'
const KO_ONLY = '# `ko`\n안녕'
const EN_DE = '# `en`\nHi\n# `de`\nHallo'

describe('MultiLangDisplay: 원본과 같다', () => {
  const cases: [string, string, string, boolean][] = [
    ['언어 표시 없는 글(xx 하나)', 'hello <i>', 'en', false],
    ['여러 언어, 사용자 언어 en', MULTI, 'en', false],
    ['여러 언어, 사용자 언어 ko(맨 앞)', MULTI, 'ko', false],
    ['여러 언어, 사용자 언어가 글에 없다(de)', MULTI, 'de', false],
    ['ko 만 있고 사용자 언어는 en(기본 xx)', KO_ONLY, 'en', false],
    ['빈 글', '', 'en', false],
    ['markdown', MULTI, 'ko', true],
    ['markdown, 언어 표시 없는 글', '# title\n\n**bold**', 'en', true],
  ]
  for (const [name, value, language, markdown] of cases) {
    it(name, async () => {
      const p = await pair('lib/UI/GUI/MultiLangDisplay.svelte', { value, markdown }, (t) => MultiLangDisplay({ value, markdown }, t.ctx), { language })
      expect(await p.diff()).toBe('')
    })
  }

  it('언어 단추를 차례로 누르면 고른 언어의 글이 바뀐다', async () => {
    const p = await pair('lib/UI/GUI/MultiLangDisplay.svelte', { value: MULTI, markdown: false }, (t) => MultiLangDisplay({ value: MULTI }, t.ctx), { language: 'ko' })
    for (const lang of ['en', 'ja', 'ko', 'ja', 'ja']) {
      await pressBoth(p, toLangName(lang))
      expect(await p.diff(), lang).toBe('')
    }
  })

  it('markdown 으로 그리면서 언어 단추를 누른다', async () => {
    const value = '# `en`\n# E\n\n*e*\n# `ko`\n## K\n\n**k**'
    const p = await pair('lib/UI/GUI/MultiLangDisplay.svelte', { value, markdown: true }, (t) => MultiLangDisplay({ value, markdown: true }, t.ctx), { language: 'en' })
    await pressBoth(p, toLangName('ko'))
    expect(await p.diff()).toBe('')
  })

  it('xx 하나뿐일 때만 xx 단추가 나온다(원본 조건)', async () => {
    const p = await pair('lib/UI/GUI/MultiLangDisplay.svelte', { value: 'plain', markdown: false }, (t) => MultiLangDisplay({ value: 'plain' }, t.ctx))
    expect(p.original.host.querySelectorAll('button').length).toBe(1)
    expect(await p.diff()).toBe('')
  })
})

describe('MultiLangInput: 원본과 같다', () => {
  const values: [string, string][] = [
    ['언어 표시 없는 글', 'hello'],
    ['빈 글', ''],
    ['en 하나', '\n# `en`\nHi'],
    ['여러 언어', MULTI],
    ['en 이 없고 ko 만 있다', KO_ONLY],
    ['en 과 de', EN_DE],
  ]
  for (const [name, value] of values) {
    it(name, async () => {
      const orig = parentState({ value })
      const p = await pair('lib/UI/GUI/MultiLangInput.svelte', orig.accessors(['value'], { className: 'mt-2' }), (t) => MultiLangInput({ value, bind: { name: 'test/Parent.svelte#set' }, className: 'mt-2' }, t.ctx))
      // 원본은 만들어질 때 부모의 value 를 정리한 글로 다시 쓴다. 서버판은 같은 글을 계산해 그린다.
      expect(orig.map.get('value')).toBe(initialMultiLangValue(value))
      expect(await p.diff()).toBe('')
    })
  }

  // 부모. 원본은 SvelteMap 접근자, 이쪽은 부모 동작이 적는 변수.
  async function scenario(start: string, steps: ((p: Pair, parent: { value: string }, orig: ReturnType<typeof parentState>) => Promise<void>)[]) {
    const orig = parentState({ value: start })
    const parent = { value: start }
    const inputDone: unknown[] = []
    const p = await pair('lib/UI/GUI/MultiLangInput.svelte', orig.accessors(['value'], { onInput: () => { inputDone.push('orig') } }), (t) => MultiLangInput({ value: parent.value, bind: { name: 'test/Parent.svelte#set' }, onInput: { name: 'test/Parent.svelte#done' } }, t.ctx))
    p.press.registry.register({ name: 'test/Parent.svelte#set', run: ({ input }) => { parent.value = input as string } })
    p.press.registry.register({ name: 'test/Parent.svelte#done', run: () => { inputDone.push('mine') } })
    expect(await p.diff()).toBe('')
    for (const step of steps) {
      await step(p, parent, orig)
      // 부모의 글이 아직 처음 글이면 원본은 만들어질 때 정리한 글로 이미 바꿔 놓았다(서버판은 그리는 쪽이 같은 글로 본다).
      const parentSeen = parent.value === start ? initialMultiLangValue(start) : parent.value
      expect(parentSeen, '부모가 받은 글').toBe(orig.map.get('value'))
      expect(await p.diff()).toBe('')
    }
    return { p, parent, orig, inputDone }
  }
  const typeText = (text: string) => async (p: Pair) => {
    const area = (el: Element) => el.tagName === 'TEXTAREA'
    await pressBoth(p, area, { event: 'change', value: text })
  }
  const clickLang = (lang: string, nth?: number) => async (p: Pair) => {
    await pressBoth(p, toLangName(lang), { nth })
  }
  const click = (text: string, nth?: number) => async (p: Pair) => {
    await pressBoth(p, text, { nth })
  }

  it('언어 단추를 누르면 고른 언어가 바뀌고 부모의 글이 정리된다', async () => {
    await scenario(MULTI, [clickLang('ko'), clickLang('ja'), clickLang('en'), clickLang('en')])
  })

  it('글을 입력하면 부모에 새 글이 가고 onInput 이 불린다', async () => {
    const { inputDone } = await scenario('hello', [typeText('hello world'), clickLang('en'), typeText('')])
    expect(inputDone.filter((d) => d === 'orig').length).toBe(2)
    expect(inputDone.filter((d) => d === 'mine').length).toBe(2)
  })

  it('+ 단추로 언어를 더하고 글을 쓴다', async () => {
    await scenario(EN_DE, [click('+'), click('+'), click('+'), click(toLangName('zu')), typeText('Sawubona'), clickLang('de'), clickLang('zu')])
  })

  it('고른 언어의 글을 비우면 그 언어는 다른 언어를 고를 때 사라진다', async () => {
    await scenario(EN_DE, [clickLang('de'), typeText(''), clickLang('en'), clickLang('en')])
  })

  it('en 을 비우면 공백 하나가 된다', async () => {
    await scenario('\n# `en`\nHi', [typeText(''), clickLang('en')])
  })

  it('언어 표시 없는 글에서 시작해 입력하고 언어를 더한다', async () => {
    await scenario('plain text', [typeText('plain text!'), click('+'), click(toLangName('ko')), typeText('안녕')])
  })
})
