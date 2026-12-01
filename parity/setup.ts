// 모든 parity 테스트 파일보다 먼저 실행된다.
import { afterEach, vi } from 'vitest'
import { parityFetch } from './helpers/fetch'
import { installDomFakes, resetUi, unanswered } from './helpers/ui'

const g = globalThis as any
if (typeof g.window !== 'undefined' && typeof g.window.matchMedia !== 'function') g.window.matchMedia = (query: string) => ({ matches: false, media: query })

// 원본 platform.ts:18-19 의 isNodeServer 를 참으로(AGENTS.md: Node 서버판 경로를 따른다). isTauri 는 __TAURI_INTERNALS__ 가 없어 거짓.
g.__NODE__ = true

// 원본 polyfill.ts 가 globalThis.Buffer 를 바꿀 수 있으므로 Node 의 Buffer 를 보관한다.
g.__parityNodeBuffer = g.Buffer

// 원본 polyfill.ts 는 globalThis.Buffer 를 'buffer' 패키지(브라우저용)로 바꾼다(reference/src/ts/polyfill.ts:2,43). 확인한 결과 vitest 에서도 실제로 바뀐다.
// 바뀌면 msgpackr 가 불러올 때 고른 Node Buffer 방식과 어긋나 'target.utf8Write is not a function' 이 나므로, 전역은 msgpackr 때문에 Node 의 Buffer 로 둔다(이 프로젝트의 전역도 Node 것).
// 원본 코드가 브라우저처럼 npm 'buffer' 로 돌게 하는 일은 plugins/referenceBrowserBuffer.ts 가 한다: 원본 파일의 전역 Buffer 참조를 npm 'buffer' 로 바꿔 준다.
// 대입 시도 횟수는 __parityBufferSetAttempts 에 세고, 대입하려던 npm 'buffer' 는 __parityBrowserBuffer 에 보관한다.
g.__parityBufferSetAttempts = 0
Object.defineProperty(globalThis, 'Buffer', {
  configurable: true,
  enumerable: false,
  get: () => g.__parityNodeBuffer,
  set: (v) => {
    g.__parityBufferSetAttempts += 1
    if (v !== g.__parityNodeBuffer && g.__parityBrowserBuffer === undefined) g.__parityBrowserBuffer = v
  },
})

// 식별자 고정. 원본은 `import { v4 as uuidv4, v4 } from 'uuid'`.
vi.mock('uuid', async (orig) => {
  const actual: any = await orig()
  const { parityIds } = await import('./helpers/ids')
  return { ...actual, v4: () => parityIds.next() }
})

vi.stubGlobal('fetch', parityFetch)
installDomFakes()

afterEach(() => {
  const left = [...unanswered]
  resetUi()
  if (left.length > 0) {
    throw new Error(`답이 준비되지 않은 묻는 창이 떴다: ${left.join(' | ')}`)
  }
})

// 원본의 최상위 `$effect.root(...)` 는 모듈 그래프가 다 불러와진 뒤 첫 실행을 해야 한다(브라우저는 모듈을 동기로 평가한다).
// vite 의 모듈 실행기는 의존 모듈을 비동기로 평가해 그 사이에 Svelte 의 queueMicrotask 가 돌아, 아직 평가되지 않은 모듈의 값(selIdState 등)을 읽고 터진다.
// 그래서 원본 그래프를 한 번에 불러오는 동안만 queueMicrotask 를 붙잡았다가, 다 불러온 뒤 풀어 준다.
{
  const origQueueMicrotask = g.queueMicrotask.bind(g)
  g.__parityQueueMicrotask = origQueueMicrotask
  const held: (() => void)[] = []
  g.queueMicrotask = (fn: () => void) => {
    held.push(fn)
  }
  try {
    // 원본 앱이 맨 처음 불러오는 polyfill 을 먼저 불러온다.
    // safeStructuredClone 등 전역도 여기서 정해진다.
    await import('src/ts/polyfill')
    await import("src/ts/stores.svelte")
    await import('src/ts/storage/database.svelte')
    await import('src/ts/globalApi.svelte')
    await import('src/ts/parser/parser.svelte')
    await import('src/ts/characterCards')
    await import('src/ts/process/modules')
    await import('src/ts/util')
  } finally {
    g.queueMicrotask = origQueueMicrotask
    for (const f of held) origQueueMicrotask(f)
  }
}
