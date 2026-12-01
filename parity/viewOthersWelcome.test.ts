// 화면의 원본 교차 확인: WelcomeRisu(처음 설정 화면)와 WelcomeBackground. 원본 WelcomeRisu.svelte 를 parity 의 DOM 에 mount 하고,
// 같은 단추를 눌러 같은 단계로 간 뒤 src/view/Others/WelcomeRisu.ts 가 같은 상태에서 만든 HTML 을 견준다.
// 원본의 지역 상태($state)는 밖에서 바꿀 수 없으므로 양쪽 모두 같은 단추와 입력칸을 눌러 그 상태로 만든다.
//
// 의도된 차이(AGENTS.md '제외하는 기능 > 자동 번역'): 원본 step 5 의 두 번째 선택(English Processing 이 아니라 자동 번역을 켜는 선택)은 그리지 않는다.
// 그래서 step 5 는 원본 mount 결과에서 그 단추를 지운 뒤 견준다(원본 DOM 을 바꾸는 것은 이 비교 안에서만이다).
import { afterEach, describe, expect, it, vi } from 'vitest'
import DOMPurify from 'dompurify'
import { JSDOM } from 'jsdom'
import { registerWelcomeRisuActions } from '../src/app/actions/Others/WelcomeRisuActions'
import { languageFor } from '../src/shared/lang'
import { WelcomeBackground } from '../src/view/Others/WelcomeBackground'
import { WelcomeRisu } from '../src/view/Others/WelcomeRisu'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { prepareOriginalDb } from './helpers/originalDb'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectView } from './helpers/viewProject'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'

const NOW = 1_700_000_000_000
const EN = languageFor('en')

let mounted: MountedOriginal | null = null

afterEach(() => {
  mounted?.destroy()
  mounted = null
  vi.restoreAllMocks()
  Reflect.deleteProperty(window.navigator as unknown as Record<string, unknown>, 'language')
})

function setBrowserLanguage(language: string): void {
  Object.defineProperty(window.navigator as unknown as Record<string, unknown>, 'language', { configurable: true, get: () => language })
}

interface Press {
  target: PressTarget
  event?: string
  value?: unknown
}

// 원본 단추 글로 고르는 것을 돕는다(영어 글). 글이 같은 것이 여럿이면 nth 를 쓴다.
const byText = (text: string): PressTarget => (el) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
// 선택 단추: 제목(font-semibold 글)으로 고른다. 설명 글이 붙어 있어도 된다.
const byTitle = (title: string): PressTarget => (el) => el.tagName === 'BUTTON' && (el.querySelector('.font-semibold')?.textContent ?? '').trim() === title
const isInput = (el: Element): boolean => el.tagName === 'INPUT' && el.getAttribute('type') === 'text'
const isPassword = (el: Element): boolean => el.tagName === 'INPUT' && el.getAttribute('type') === 'password'
const titleOf = (el: Element): string => (el.querySelector('.font-semibold')?.textContent ?? '').trim()

// 원본 WelcomeRisu 는 안내 글(markdown-it 결과)을 DOMPurify.sanitize 로 정화한다. happy-dom 위의 기본 인스턴스는 그 글의 첫 <ol>(과 끝의 </ol>)을 잃는다.
// 확인: 같은 글을 happy-dom 위에서 정화하면 <ol> 이 사라지고, jsdom 위에서 정화하면 남는다. 그래서 원본이 쓰는 DOMPurify.sanitize 를 jsdom 위의 인스턴스로 바꿔 부른다
// (parity/helpers/pluginApiWorld.ts:281-287 과 같은 방법). 이쪽 WelcomeRisu 는 DOMPurify 를 쓰지 않는다(src/view/Others/WelcomeRisu/guide.ts).
function useJsdomPurify(): void {
  const jsdomPurify = (DOMPurify as any)(new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window)
  vi.spyOn(DOMPurify, 'sanitize').mockImplementation(((html: string, config?: any) => jsdomPurify.sanitize(html, config)) as any)
}

// 원본 shortScreen 은 new MediaQuery('max-height: 32rem') 이다. 짧은 화면 분기를 견주려고 이 질의만 참으로 준다(다른 질의는 그대로).
// 이쪽은 같은 분기를 ClientInfo.screenHeight 로 받는다(SHORT_SCREEN_HEIGHT 는 512 이하 중 하나).
const SHORT_SCREEN_HEIGHT = 400
function useShortScreen(): void {
  // svelte 는 전역의 matchMedia 를 부른다(window 와 전역 객체가 다르면 둘 다 바꾼다)
  const real = globalThis.matchMedia.bind(globalThis)
  // svelte 의 MediaQuery 는 질의를 괄호로 감싸 window.matchMedia 를 부른다: '(max-height: 32rem)'
  const fake = ((query: string) => (query.includes('max-height: 32rem')
    ? { matches: true, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }
    : real(query))) as any
  vi.spyOn(globalThis, 'matchMedia').mockImplementation(fake)
  if ((window as unknown) !== globalThis) vi.spyOn(window, 'matchMedia').mockImplementation(fake)
}

// 같은 단추를 원본과 이쪽에 누른다. 단계마다 두 쪽을 견준다.
async function compareAfter(language: string, presses: Press[], opts: { removeTexts?: string[], shortScreen?: boolean } = {}): Promise<void> {
  setBrowserLanguage(language)
  useJsdomPurify()
  if (opts.shortScreen) useShortScreen()
  const db = await prepareOriginalDb({ username: '', language: 'en', didFirstSetup: false, aiModel: 'gpt4o', characters: [], hotkeys: [], botPresets: [{ image: '', regex: [] }], botPresetsId: 0 })
  const Original = await loadOriginalComponent('lib/Others/WelcomeRisu.svelte')
  mounted = await mountOriginal(Original)

  const t = await createProjectView({
    db: db as never,
    now: NOW,
    client: { screenWidth: window.innerWidth, screenHeight: opts.shortScreen ? SHORT_SCREEN_HEIGHT : window.innerHeight, language, timeZone: 'Asia/Seoul' },
  })
  const press = createProjectPress(t)
  registerWelcomeRisuActions(press.registry, {
    getDatabase: () => t.db,
    changeLanguage: () => {},
    sleep: async () => {},
    updateTextThemeAndCSS: () => {},
  })
  const render = async () => (await WelcomeRisu({}, t.ctx)).html

  for (const step of presses) {
    pressOriginal(mounted, step.target, { event: step.event, value: step.value })
    await mounted.settle()
    // 원본의 단계 전환은 in:fly(300ms)로 나타난다. 전환이 끝난 뒤의 모습을 견준다.
    await new Promise<void>((resolve) => setTimeout(resolve, 400))
    await mounted.settle()
    await pressProject(press, await render(), step.target, { event: step.event, value: step.value })
  }
  // 원본 mount 결과에서 제외 기능의 단추를 지운 뒤 견준다(위 주석)
  for (const text of opts.removeTexts ?? []) {
    for (const el of Array.from(mounted.host.querySelectorAll('button'))) {
      if (titleOf(el) === text) {
        el.remove()
      }
    }
  }
  // 원본 img 의 Airisu 주소는 빌드가 정하는 값이다(/reference/src/etc/Airisu.webp). 이쪽은 서버가 내려 주는 주소를 쓴다. 그 차이는 이 비교에서 같은 값으로 맞춘다(남은 일: resources/public 에 파일 복사).
  for (const img of Array.from(mounted.host.querySelectorAll('img'))) {
    if ((img.getAttribute('src') ?? '').endsWith('Airisu.webp')) {
      img.setAttribute('src', '/Airisu.webp')
    }
  }
  const mine = await render()
  const result = diffMounted(mounted.host, mine)
  expect(formatDiffs(result), `원본\n${mounted.html()}\n이쪽\n${mine}`).toBe('')
}

describe('WelcomeBackground: 원본 WelcomeBackground.svelte 를 mount 한 것과 같다', () => {
  it('그림 전체(난수 순서, 좌표, 경로 글자)가 같다', async () => {
    const Original = await loadOriginalComponent('lib/Others/WelcomeBackground.svelte')
    mounted = await mountOriginal(Original)
    const t = await createProjectView({ db: (await prepareOriginalDb({ username: '', language: 'en' })) as never, now: NOW })
    const mine = (await WelcomeBackground({}, t.ctx)).html
    const result = diffMounted(mounted.host, mine)
    expect(formatDiffs(result)).toBe('')
  })
})

describe('WelcomeRisu: 원본과 같은 단계에서 같은 HTML', () => {
  it('브라우저 언어를 쓸 수 없으면(ja) step 0 의 언어 단추를 그린다', async () => {
    await compareAfter('ja-JP', [])
  })

  it('브라우저 언어를 쓸 수 있으면(en) 처음부터 step 1 이다', async () => {
    await compareAfter('en-US', [])
  })

  it('이름을 치고 계속하면 step 2 다', async () => {
    await compareAfter('en-US', [
      { target: isInput, event: 'input', value: 'Alice' },
      { target: byText(EN.setup.welcomeContinue) },
    ])
  })

  it('step 2 의 첫 선택 뒤 step 3(제공자)이다', async () => {
    await compareAfter('en-US', [
      { target: isInput, event: 'input', value: 'Alice' },
      { target: byText(EN.setup.welcomeContinue) },
      { target: byTitle(EN.setup.setupMessageOption1) },
    ])
  })

  it('step 4(OpenAI)의 키 입력 전 화면이 같다', async () => {
    await compareAfter('en-US', [
      { target: isInput, event: 'input', value: 'Alice' },
      { target: byText(EN.setup.welcomeContinue) },
      { target: byTitle(EN.setup.setupMessageOption1) },
      { target: byTitle('OpenAI') },
    ])
  })

  it('step 5 는 자동 번역 선택을 뺀 것만 원본과 같다(제외 기능)', async () => {
    await compareAfter('en-US', [
      { target: isInput, event: 'input', value: 'Alice' },
      { target: byText(EN.setup.welcomeContinue) },
      { target: byTitle(EN.setup.setupMessageOption1) },
      { target: byTitle('OpenAI') },
      { target: isPassword, event: 'input', value: 'sk-test' },
      { target: byText(EN.setup.welcomeContinue) },
    ], { removeTexts: [EN.setup.chooseChatTypeOption2] })
  })

  it('step 4(Claude)의 안내(그림 세 장과 글)가 원본과 같다', async () => {
    await compareAfter('en-US', [
      { target: isInput, event: 'input', value: 'Alice' },
      { target: byText(EN.setup.welcomeContinue) },
      { target: byTitle(EN.setup.setupMessageOption1) },
      { target: byTitle('Claude') },
    ])
  })

  it('짧은 화면(max-height 32rem)의 step 4 는 키 입력칸이 안내 안에 든다', async () => {
    await compareAfter('en-US', [
      { target: isInput, event: 'input', value: 'Alice' },
      { target: byText(EN.setup.welcomeContinue) },
      { target: byTitle(EN.setup.setupMessageOption1) },
      { target: byTitle('OpenAI') },
    ], { shortScreen: true })
  })

  it('step 5 에서 채팅 언어를 고르면 step 6(기억 방식)이다', async () => {
    await compareAfter('en-US', [
      { target: isInput, event: 'input', value: 'Alice' },
      { target: byText(EN.setup.welcomeContinue) },
      { target: byTitle(EN.setup.setupMessageOption1) },
      { target: byTitle('OpenAI') },
      { target: isPassword, event: 'input', value: 'sk-test' },
      { target: byText(EN.setup.welcomeContinue) },
      { target: byTitle(EN.setup.chooseChatTypeOption1) },
    ])
  })

  it('step 2 에서 나중에를 고르면 step 10(완료 대기)이다', async () => {
    await compareAfter('en-US', [
      { target: isInput, event: 'input', value: 'Alice' },
      { target: byText(EN.setup.welcomeContinue) },
      { target: byTitle(EN.setup.setupMessageOption2) },
    ])
  })
})
