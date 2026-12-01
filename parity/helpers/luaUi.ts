// Lua 교차 확인용 알림 도우미.
// ui.ts 의 installAlertFake 는 'ask'·'input' 에만 답한다. 여기서는 'select' 에 답을 넣고, 입력창의 기본값을 기록한다.
// 원본 alertStore: reference/src/ts/stores.svelte.ts:54, 원본 alertSelect: reference/src/ts/alert.ts:130-140, alertInput: 261-273
import { unanswered } from './ui'

const selectAnswers: string[] = []
// 입력창이 뜰 때 원본이 담은 defaultValue (ui.ts 의 alertHistory 는 type, msg 만 담는다)
export const inputDefaults: string[] = []
let selectInstalled = false

export function queueSelectAnswer(a: string): void {
  selectAnswers.push(a)
}

export function leftoverSelectAnswers(): number {
  return selectAnswers.length
}

// installAlertFake 를 먼저 불러야 한다(알림 기록은 그쪽이 한다).
export async function installSelectAnswerFake(): Promise<void> {
  if (selectInstalled) return
  const { alertStore } = await import('src/ts/stores.svelte')
  alertStore.subscribe((v: any) => {
    if (v.type === 'input') {
      inputDefaults.push(v.defaultValue ?? '')
      return
    }
    if (v.type !== 'select') return
    queueMicrotask(() => {
      if (selectAnswers.length === 0) {
        unanswered.push(`${v.type}: ${v.msg}`)
        alertStore.set({ type: 'none', msg: '' } as any)
        return
      }
      const answer = selectAnswers.shift() as string
      alertStore.set({ type: 'none', msg: answer } as any)
    })
  })
  selectInstalled = true
}

export function resetLuaUi(): void {
  selectAnswers.length = 0
  inputDefaults.length = 0
}

// wasmoon 의 emscripten 은 happy-dom 의 document.baseURI 로 경로를 만들다 실패한다.
// 첫 팩토리를 만드는 동안만 document·location 을 숨기면 브라우저로 보지 않고 패키지 안의 glue.wasm 을 읽는다.
export async function withoutBrowserGlobals<T>(fn: () => Promise<T>): Promise<T> {
  const g = globalThis as any
  const names = ['document', 'location']
  const saved = names.map((k) => [k, Object.getOwnPropertyDescriptor(g, k)] as const)
  for (const k of names) {
    Object.defineProperty(g, k, { value: undefined, configurable: true, writable: true })
  }
  try {
    return await fn()
  } finally {
    for (const [k, d] of saved) {
      if (d) Object.defineProperty(g, k, d)
      else delete g[k]
    }
  }
}
