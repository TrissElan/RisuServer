// 원본 모듈 묶음을 새로 불러온다. 테스트 파일이 vi.mock 으로 바꿔 끼운 모듈(예: fflate)을 원본이 쓰게 하려면, setup.ts 가 이미 불러온 원본 모듈을 지우고 다시 불러와야 한다.
// 불러오는 순서와 queueMicrotask 를 붙잡았다 푸는 방식은 parity/setup.ts 의 마지막 블록과 같다(원본의 최상위 $effect.root 가 모듈이 다 불러와진 뒤 첫 실행을 해야 해서).
import { vi } from 'vitest'

export async function loadFreshOriginalGraph(): Promise<void> {
  vi.resetModules()
  const g = globalThis as any
  const real = g.queueMicrotask.bind(g) as (fn: () => void) => void
  const held: (() => void)[] = []
  let holding = true
  g.queueMicrotask = (fn: () => void) => {
    if (holding) held.push(fn)
    else real(fn)
  }
  try {
    await import('src/ts/polyfill')
    await import('src/ts/stores.svelte')
    await import('src/ts/storage/database.svelte')
    await import('src/ts/globalApi.svelte')
    await import('src/ts/parser/parser.svelte')
    await import('src/ts/characterCards')
    await import('src/ts/process/modules')
    await import('src/ts/util')
  } finally {
    holding = false
    g.queueMicrotask = real
    for (const f of held) real(f)
  }
}
