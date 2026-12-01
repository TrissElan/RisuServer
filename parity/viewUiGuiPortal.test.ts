// 화면의 원본 교차 확인: 공용 위젯(UI/GUI) 가운데 Portal, LazyPortal, PortalConsumer.
// 원본 Portal·LazyPortal 은 자기 자리에는 아무것도 그리지 않고 PortalConsumer 를 target 요소의 끝에 mount 한다. 시험은 target 에 빈 <div> 를 만들어 주고
// 그 안의 모습(mount 뒤)을 이쪽 화면과 견준다. 이쪽은 내용을 data-portal 요소에 그리고 브라우저 JS 가 그 요소를 body 의 끝으로 옮긴다(src/view/core/clientElements.ts).
// 옮긴 뒤의 모습은 data-portal 요소의 안쪽이다. 견주는 것은 그 안쪽(원본 target 안의 내용)과, 제자리에 아무것도 남지 않는 것이다.
// 원본 LazyPortal 은 IntersectionObserver 가 절반 넘게 보인다고 알려야 그린다. happy-dom 의 관찰자는 알리지 않으므로 바깥 세계(브라우저 보임 관찰)만 가짜로 바꾼다.
// 이쪽은 보였다는 알림(visible 이벤트)이 seen 동작이 되어 서버에 온 뒤 그린다.
import { createRawSnippet } from 'svelte'
import { afterEach, describe, expect, it } from 'vitest'
import { LAZY_PORTAL_ACTION, registerLazyPortalActions } from '../src/app/actions/UI/GUI/LazyPortalActions'
import { LazyPortal } from '../src/view/UI/GUI/LazyPortal'
import { Portal } from '../src/view/UI/GUI/Portal'
import { portalId } from '../src/view/core/clientElements'
import { PortalConsumer } from '../src/view/UI/GUI/PortalConsumer'
import { raw } from '../src/view/core'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const g = globalThis as Record<string, unknown>
const realObserver = g.IntersectionObserver

let mounted: MountedOriginal | null = null
let target: HTMLElement | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
  target?.remove()
  target = null
  g.IntersectionObserver = realObserver
})

const KIDS = '<div class="text-textcolor absolute top-0 bottom-0 bg-black/50 z-40"><span>menu <b>1</b></span></div>'
const snippet = (text: string) => createRawSnippet(() => ({ render: () => text }))

// 이쪽이 그린 글에서 옮겨 그리는 요소(data-portal)를 꺼낸다. 브라우저가 body 의 끝으로 옮긴 뒤의 모습은 이 요소의 안쪽이고, 제자리에는 아무것도 남지 않는다.
function movedOut(html: string): { id: string, inner: string, rest: string } {
  const host = document.createElement('div')
  host.innerHTML = html
  const el = host.querySelector('[data-portal]')
  if (!el) {
    throw new Error('data-portal 요소가 없다: ' + html)
  }
  expect(el.getAttribute('style')).toBe('display: contents')
  const out = { id: el.getAttribute('data-portal')!, inner: el.innerHTML, rest: '' }
  el.remove()
  out.rest = host.innerHTML.replace(/<!--.*?-->/g, '').trim()
  return out
}

async function view() {
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
  return createProjectView({ db, now: NOW })
}

function newTarget(): HTMLElement {
  target = document.createElement('div')
  document.body.appendChild(target)
  return target
}

// 보이는 것으로 알리는 관찰자(원본 LazyPortal 의 threshold 0.5 를 넘는 경우)
class VisibleObserver {
  constructor(private readonly callback: (entries: { intersectionRatio: number }[]) => void) {}
  observe() { this.callback([{ intersectionRatio: 1 }]) }
  disconnect() {}
}
// 알리지 않는 관찰자(보이지 않는 경우)
class HiddenObserver {
  observe() {}
  disconnect() {}
}

describe('Portal: 원본과 같다', () => {
  it('children 을 target 에 그린다(자기 자리는 비어 있다)', async () => {
    const Original = await loadOriginalComponent('lib/UI/GUI/Portal.svelte')
    const t = await view()
    mounted = await mountOriginal(Original, { target: newTarget(), children: snippet(KIDS) })
    expect(mounted.html().replace(/<!---->|<!>/g, '').trim()).toBe('')
    const mine = movedOut((await Portal({ id: portalId('lib/UI/GUI/Portal.svelte', 1), children: raw(KIDS) }, t.ctx)).html)
    expect(mine.id).toBe('lib_UI_GUI_Portal.svelte:1')
    expect(mine.rest).toBe('')
    expect(formatDiffs(diffMounted(target!, mine.inner))).toBe('')
  })

})

describe('PortalConsumer: 원본과 같다', () => {
  it('children 이 있으면 그 내용', async () => {
    const Original = await loadOriginalComponent('lib/UI/GUI/PortalConsumer.svelte')
    const t = await view()
    mounted = await mountOriginal(Original, { children: snippet(KIDS) })
    const mine = await PortalConsumer({ children: raw(KIDS) }, t.ctx)
    expect(formatDiffs(diffMounted(mounted.host, mine.html))).toBe('')
  })

  it('children 이 없으면 빈 자리 표시', async () => {
    const Original = await loadOriginalComponent('lib/UI/GUI/PortalConsumer.svelte')
    const t = await view()
    mounted = await mountOriginal(Original, {})
    const mine = await PortalConsumer({}, t.ctx)
    expect(mine.html).toBe('<div class="empty-portal"></div>')
    expect(formatDiffs(diffMounted(mounted.host, mine.html))).toBe('')
  })
})

describe('LazyPortal: 원본과 같다(보이는 경우)', () => {
  it('보이면 children 을 target 에 그린다', async () => {
    g.IntersectionObserver = VisibleObserver
    const Original = await loadOriginalComponent('lib/UI/GUI/LazyPortal.svelte')
    const t = await view()
    mounted = await mountOriginal(Original, { target: newTarget(), children: snippet(KIDS) })
    const press = createProjectPress(t)
    registerLazyPortalActions(press.registry)
    // 보기 전: 내용이 없고(고정 1px 요소만), 그 요소의 visible 이벤트가 seen 동작을 보낸다
    const before = (await LazyPortal({ id: 'lp', children: raw(KIDS) }, t.ctx)).html
    expect(before).not.toContain('menu')
    const args = JSON.parse(/data-args-visible="([^"]*)"/.exec(before)![1].replace(/&quot;/g, '"'))
    await press.run(LAZY_PORTAL_ACTION.seen, args)
    const mine = movedOut((await LazyPortal({ id: 'lp', children: raw(KIDS) }, t.ctx)).html)
    expect(mine.rest).toBe('')
    expect(formatDiffs(diffMounted(target!, mine.inner))).toBe('')
  })

  it('알려진 차이: 보이지 않으면 원본은 아무것도 그리지 않고 서버판은 관찰 요소(고정 1px)만 그린다', async () => {
    g.IntersectionObserver = HiddenObserver
    const Original = await loadOriginalComponent('lib/UI/GUI/LazyPortal.svelte')
    const t = await view()
    mounted = await mountOriginal(Original, { target: newTarget(), children: snippet(KIDS) })
    expect(target!.textContent).toBe('')
    expect(target!.children.length).toBe(0)
    const mine = (await LazyPortal({ id: 'lp', children: raw(KIDS) }, t.ctx)).html
    expect(mine).not.toContain('menu')
    expect(mine).not.toContain('data-portal')
    expect(mine).toContain('data-act-visible="lib/UI/GUI/LazyPortal.svelte#seen"')
  })
})
