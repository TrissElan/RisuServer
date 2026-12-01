// 화면의 원본 교차 확인: PlaygroundMenu.
// 다중 사용자 방은 제외 기능이므로 원본의 그 단추만 비교에서 뺀다. 다음 작업 네 컴포넌트는 원본도 표시 대역으로 둔다.
import { get } from 'svelte/store'
import { afterEach, describe, expect, it } from 'vitest'
import { registerPlaygroundDocsActions } from '../src/app/actions/Playground/PlaygroundDocsActions'
import { registerPlaygroundMenuActions } from '../src/app/actions/Playground/PlaygroundMenuActions'
import { createIds } from '../src/app/session/session.testkit'
import { PlaygroundMenu } from '../src/view/Playground/PlaygroundMenu'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const KEEP = [
  'PlaygroundEmbedding', 'PlaygroundTokenizer', 'PlaygroundJinja', 'PlaygroundSyntax', 'PlaygroundImageGen',
  'PlaygroundParser', 'ToolConversion', 'PlaygroundMcp', 'PlaygroundDocs',
]
let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

async function pair(width = 800) {
  const { component: Original } = await loadOriginalWithStubChildren('lib/Playground/PlaygroundMenu.svelte', KEEP)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], characters: [] })
  const originalStores = await import('src/ts/stores.svelte')
  originalStores.PlaygroundStore.set(1)
  originalStores.SizeStore.set({ w: width, h: 600 })
  originalStores.selectedCharID.set(-1)
  mounted = await mountOriginal(Original)
  const t = await createProjectView({ db, now: 1_700_000_000_000 })
  t.session.stores.PlaygroundStore.set(1)
  t.session.stores.SizeStore.set({ w: width, h: 600 })
  const press = createProjectPress(t)
  const parser = await import('src/ts/parser/parser.svelte')
  registerPlaygroundDocsActions(press.registry, { parseMarkdownSafe: parser.parseMarkdownSafe })
  registerPlaygroundMenuActions(press.registry, {
    logger: t.logger,
    getDatabase: () => db,
    clock: t.clock,
    ids: createIds(),
  })
  const render = async () => (await PlaygroundMenu({}, t.ctx)).html
  const diff = async () => {
    for (const button of Array.from(mounted!.host.querySelectorAll('button'))) {
      if ((button.textContent ?? '').trim() === 'Join MultiUser Room') button.remove()
    }
    return formatDiffs(diffMounted(mounted!.host, await render()))
  }
  return { original: mounted, originalStores, db, t, press, render, diff }
}

type Pair = Awaited<ReturnType<typeof pair>>
async function pressBoth(p: Pair, target: PressTarget) {
  pressOriginal(p.original, target)
  await p.original.settle()
  await pressProject(p.press, await p.render(), target)
}

describe('PlaygroundMenu', () => {
  it('메뉴와 이스터에그 문구가 원본과 같다', async () => {
    const p = await pair()
    expect(await p.diff()).toBe('')
    for (let i = 0; i < 11; i++) {
      await pressBoth(p, '🤗 Coming soon')
    }
    expect(await p.diff()).toBe('')
  })

  it('Tokenizer 를 열면 작은 화면 여백과 되돌아가기가 원본과 같다', async () => {
    const p = await pair()
    await pressBoth(p, 'Tokenizer')
    expect(await p.diff()).toBe('')
  })

  it('CBS 문서를 열고 되돌아가기 단추로 메뉴에 돌아온다', async () => {
    const p = await pair()
    await pressBoth(p, 'CBS Doc')
    expect(await p.diff()).toBe('')
    const back = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg') !== null
    await pressBoth(p, back)
    expect(await p.diff()).toBe('')
  })

  it('화면 폭 1024 에서는 작은 화면 여백을 두지 않는다', async () => {
    const p = await pair(1024)
    await pressBoth(p, 'Tokenizer')
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('.mt-14')).toBeNull()
    expect(await p.render()).not.toContain('mt-14')
  })

  it('Chat 은 놀이터 캐릭터를 만들어 고르고 2페이지를 연다', async () => {
    const p = await pair()
    await pressBoth(p, 'Chat')
    expect(p.db.characters).toHaveLength(1)
    expect(p.db.characters[0]).toMatchObject({ chaId: '§playground', utilityBot: true, name: 'assistant', firstMessage: '{{none}}' })
    expect(get(p.originalStores.selectedCharID)).toBe(0)
    expect(p.t.session.stores.selectedCharID.get()).toBe(0)
    expect(p.t.session.stores.PlaygroundStore.get()).toBe(2)
    expect(await p.diff()).toBe('')
  })
})
