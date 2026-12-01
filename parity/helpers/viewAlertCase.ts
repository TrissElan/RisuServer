// 화면의 원본 교차 확인: AlertComp 사례 틀. happy-dom 파일(viewAlert.test.ts)과 jsdom 파일(viewAlertJsdom.test.ts)이 함께 쓴다.
// 원본 AlertComp.svelte 를 parity 의 DOM 에 mount 해 그린 HTML 과, src/view/Others/AlertComp.ts 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 지역 상태($state)는 밖에서 바꿀 수 없으므로 양쪽 모두 같은 단추를 눌러 그 상태로 만든다(원본: 핸들러를 일으킨다, 이쪽: 화면이 단 동작 표시를 서버에 보낸다).
// 이쪽에 지역 상태를 직접 넣지 않으므로, 이쪽 동작이 원본 핸들러와 다른 상태를 만들면 차이로 나온다.
// 아래 모듈 변수 mounted·Original 은 시험 시설의 값이다(앱 데이터가 아니다).
import { expect, vi } from 'vitest'
import { attachAlertCompEffects } from '../../src/app/session/alertCompActions'
import { yieldTurn } from '../../src/app/session/session.testkit'
import { AlertComp } from '../../src/view/Others/AlertComp'
import { MemoryAssetStore } from './assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './originalDb'
import { diffMounted, formatDiffs } from './viewCompare'
import { loadOriginalComponent, mountOriginal } from './viewOriginal'
import type { MountedOriginal } from './viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './viewPress'
import type { PressTarget } from './viewPress'
import { createProjectView } from './viewProject'

const NOW = 1_700_000_000_000

const message = {
  role: 'char', data: 'hello <b>', chatId: 'm1', saying: 'Bob', time: 1_700_000_100_000,
  promptInfo: { promptName: 'Preset A', promptToggles: [{ key: 'tog1', value: 'on' }], promptText: [{ role: 'system', content: 'sys <x>' }, { role: 'user', content: 'hi' }] },
}
const character = {
  type: 'character', chaId: 'c1', image: '', chatPage: 0, firstMessage: 'Hi', alternateGreetings: [],
  chats: [{ fmIndex: -1, message: [message, { role: 'user', data: 'second', time: 1_700_000_200_000 }], hypaV2Data: { chunks: [{ text: 'chunk one' }, { text: 'chunk <two>' }], mainChunks: [{ text: 'main one' }, { text: 'main two' }] } }],
}
const characters = [
  character,
  { type: 'character', chaId: 'c2', image: 'assets/c2.png', chatPage: 0, chats: [] },
  { type: 'group', chaId: 'g1', image: '', chatPage: 0, chats: [] },
  { type: 'character', chaId: 'c3', image: '', chatPage: 0, chats: [] },
]
export const logs = [
  { body: '{"a":1}', header: '{"h":"x"}', response: '{"r":[1,2]}', success: true, date: '2026-01-02', url: 'https://x.invalid/a?b=1&c=2', status: 200 },
  { body: 'not json <', header: '{}', response: '{"e":true}', success: false, date: '2026-01-03', url: 'https://y.invalid/' },
]
const genInfo = { model: 'gpt-x', generationId: 'gen-1', inputTokens: 100, outputTokens: 50, maxContext: 400, stageTiming: { stage1: 1200, stage2: 300, stage3: 40, stage4: 5 } }

// 누르는 한 번. 원본과 이쪽 모두 같은 요소 고르기를 쓴다(helpers/viewPress.ts).
export interface PressStep {
  target: PressTarget
  event?: string
  nth?: number
  value?: unknown
}

export interface Scenario {
  alert: Record<string, unknown>
  db?: Record<string, unknown>
  legal?: boolean
  tos2?: string | null
  scheme?: 'dark' | 'light'
  gen?: boolean
  fetchLogs?: Record<string, unknown>[]
  // 같은 글의 단추를 양쪽에서 차례로 누른다
  click?: string[]
  // click 다음에 누를 요소(양쪽 같은 고르기)
  press?: PressStep[]
  now?: number
}

const g = globalThis as Record<string, unknown>
let Original: unknown
let mounted: MountedOriginal | null = null

export async function prepareAlertCase(): Promise<void> {
  // 원본 getCharImage 가 파일 주소를 얻으려고 저장소를 읽는다. 바깥 세계(저장소)만 가짜로 바꾼다.
  const store = new MemoryAssetStore()
  await installOriginalAssetStore(store)
  // 계정 저장소일 때 원본 getFileSrc 는 허브 주소로 돌려준다(원본 globalApi.svelte.ts:135-137). happy-dom 의 style 해석이 data: 주소의 ; 에서 잘리므로 이 경로를 쓴다.
  ;(await import('src/ts/globalApi.svelte')).forageStorage.isAccount = true
  Original = await loadOriginalComponent('lib/Others/AlertComp.svelte')
}

export function cleanupAlert(): void {
  mounted?.destroy()
  mounted = null
  vi.useRealTimers()
  localStorage.clear()
}

// 지금 mount 된 원본
export function currentMounted(): MountedOriginal {
  if (!mounted) {
    throw new Error('지금 mount 된 원본이 없다')
  }
  return mounted
}

export async function compareAlert(sc: Scenario) {
  const { alertStore, selectedCharID } = await import('src/ts/stores.svelte')
  const { alertGenerationInfoStore } = await import('src/ts/alert')
  const { ColorSchemeTypeStore } = await import('src/ts/gui/colorscheme')
  const api = await import('src/ts/globalApi.svelte')

  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(sc.now ?? NOW)
  g.__RISU_LEGAL_CONFIGURED__ = sc.legal ?? true
  if (sc.tos2 != null) {
    localStorage.setItem('tos2', sc.tos2)
  }
  const db = await prepareOriginalDb({ aiModel: 'gpt4o', characters, useExperimental: false, hotkeys: [], botPresets: [{ image: '', regex: [] }], botPresetsId: 0, ...sc.db })
  alertStore.set(sc.alert as never)
  alertGenerationInfoStore.set((sc.gen ? { genInfo, idx: 0 } : null) as never)
  selectedCharID.set(0)
  ColorSchemeTypeStore.set(sc.scheme ?? 'dark')
  const fetchLogs = api.getFetchLogs() as unknown[]
  fetchLogs.length = 0
  fetchLogs.push(...(sc.fetchLogs ?? []))

  const steps: PressStep[] = [...(sc.click ?? []).map((text) => ({ target: text })), ...(sc.press ?? [])]
  mounted = await mountOriginal(Original)
  for (const step of steps) {
    pressOriginal(mounted, step.target, step)
    await mounted.settle()
  }
  const original = mounted.html()
  const { translateStackTrace } = await import('src/ts/sourcemap')

  const t = await createProjectView({ db: db as never, now: sc.now ?? NOW, config: { legalConfigured: sc.legal ?? true } })
  // 원본의 $effect 가 하던 일(스택 번역 등)은 이 프로젝트에서는 효과 함수가 한다. 번역 함수는 원본 것을 그대로 넘긴다.
  attachAlertCompEffects(t.session, { logger: t.logger, translateStackTrace })
  t.session.stores.alertStore.set(sc.alert as never)
  if (sc.gen) {
    t.session.stores.alertGenerationInfoStore.set({ genInfo, idx: 0 } as never)
  }
  t.session.stores.selectedCharID.set(0)
  t.shared.ColorSchemeTypeStore.set(sc.scheme ?? 'dark')
  for (let i = 0; i < 4; i++) {
    await yieldTurn()
  }
  const press = createProjectPress(t)
  const render = async () => (await AlertComp({}, t.ctx)).html
  for (const step of steps) {
    await pressProject(press, await render(), step.target, step)
  }
  const mine = await render()

  const result = diffMounted(mounted.host, mine)
  return { result, original, mine }
}

export async function sameAlert(sc: Scenario) {
  const r = await compareAlert(sc)
  expect(formatDiffs(r.result), `원본\n${r.original}\n이쪽\n${r.mine}`).toBe('')
  return r
}
