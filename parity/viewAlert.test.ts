// 화면의 원본 교차 확인: AlertComp. 원본 AlertComp.svelte 를 parity 의 DOM 에 mount 해 그린 HTML 과, src/view/Others/AlertComp.ts 가 같은 상태로 만든 HTML 을 견준다.
// 틀(원본 mount, 이쪽 화면, 단추 누르기)은 helpers/viewAlertCase.ts 에 있다(jsdom 파일과 함께 쓴다).
// 원본의 지역 상태($state)는 밖에서 바꿀 수 없으므로 양쪽 모두 같은 단추를 눌러 그 상태로 만든다. 이쪽에 지역 상태를 직접 넣지 않는다.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { diffMounted } from './helpers/viewCompare'
import { cleanupAlert, compareAlert, currentMounted, logs, prepareAlertCase, sameAlert as same } from './helpers/viewAlertCase'

// 원본 AlertComp.svelte:380 의 login 알림은 iframe(/hub-proxy/...)을 그린다. 시험용 DOM(happy-dom)은 iframe 을 그릴 때
// 그 주소를 실제로 가져오려 해 연결 오류(ECONNREFUSED)를 낸다. 이 파일에서만 iframe 페이지 불러오기를 끈다.
// happy-dom 설정 disableIframePageLoading(IBrowserSettings, 읽는 곳: HTMLIFrameElement).
type HappyDOMWindow = { happyDOM: { settings: { disableIframePageLoading: boolean } } }
beforeAll(() => {
  ;(window as unknown as HappyDOMWindow).happyDOM.settings.disableIframePageLoading = true
})
beforeAll(prepareAlertCase)
afterEach(cleanupAlert)

describe('AlertComp: alertStore.type 마다 원본을 mount 한 것과 같다', () => {
  it('none 은 아무것도 그리지 않는다', async () => {
    const r = await same({ alert: { type: 'none', msg: '' } })
    expect(r.original.replace(/<!---->/g, '')).toBe('')
  })

  it('error: 본문, submsg, OK(글이 길 때, 특수 글자)', async () => {
    await same({ alert: { type: 'error', msg: 'Boom <x> & y "q" \'s\'', submsg: 'sub' } })
    await same({ alert: { type: 'error', msg: 'long '.repeat(200) + '\n' + 'x'.repeat(500), submsg: 'sub <i>' } })
  })

  it('error: 스택 트레이스 접힘과 펼침', async () => {
    const alert = { type: 'error', msg: 'Boom', stackTrace: 'at a (x.js:1)\nat b (y.js:2)' }
    await same({ alert })
    const { language } = await import('src/lang')
    await same({ alert, click: [language.showErrorDetails] })
  })

  it('normal, wait, wait2, progress, ask 의 본문', async () => {
    await same({ alert: { type: 'normal', msg: 'line1\nline2 <b>&amp;', submsg: 'x' } })
    await same({ alert: { type: 'wait', msg: 'Wait', submsg: 'ss' } })
    await same({ alert: { type: 'wait2', msg: 'Wait2' } })
    await same({ alert: { type: 'progress', msg: 'Loading', submsg: '45' } })
    await same({ alert: { type: 'ask', msg: 'Sure? <y>' } })
  })

  it('markdown: 어두운/밝은 테마', async () => {
    await same({ alert: { type: 'markdown', msg: '# hi\n\n**bold** <script>x</script>' } })
    await same({ alert: { type: 'markdown', msg: '# hi' }, scheme: 'light' })
  })

  it('tos: Legal 설정 여부, 이전 약관 동의 기억(날짜 앞/뒤)', async () => {
    await same({ alert: { type: 'tos', msg: 'tos' }, legal: true })
    await same({ alert: { type: 'tos', msg: 'tos' }, legal: false })
    await same({ alert: { type: 'tos', msg: 'tos' }, legal: true, tos2: 'true' })
    await same({ alert: { type: 'tos', msg: 'tos' }, legal: true, tos2: 'true', now: Date.UTC(2026, 5, 1) })
  })

  it('pluginconfirm', async () => {
    await same({ alert: { type: 'pluginconfirm', msg: 'My Plugin\nwarn <1>\nwarn 2\n\nInstall it?' } })
    await same({ alert: { type: 'pluginconfirm', msg: 'Plain\n\nInstall?' } })
  })

  it('select: 일반과 __DISPLAY__', async () => {
    await same({ alert: { type: 'select', msg: 'A||B <c>||C' } })
    await same({ alert: { type: 'select', msg: '__DISPLAY__Pick one||X||Y' } })
  })

  it('input: 기본값, 목록', async () => {
    await same({ alert: { type: 'input', msg: 'Name?' } })
    await same({ alert: { type: 'input', msg: 'Name?', defaultValue: 'def "q" <x>' } })
    await same({ alert: { type: 'input', msg: 'Name?', defaultValue: 'def "q"', datalist: [['a', 'Alpha'], ['b', '']] } })
  })

  it('selectChar: 그림 있음/없음, 그룹 제외', async () => {
    await same({ alert: { type: 'selectChar', msg: '' } })
  })

  it('requestdata: 탭 0 ~ 3, 로그 없음/있음', async () => {
    const alert = { type: 'requestdata', msg: 'gen-1' }
    const { language } = await import('src/lang')
    await same({ alert, gen: true })
    await same({ alert, gen: true, click: [language.metaData] })
    await same({ alert, gen: true, click: [language.log] })
    await same({ alert: { type: 'requestdata', msg: 'chat-1' }, gen: true, fetchLogs: [{ ...logs[0], chatId: 'chat-1' }], click: [language.log] })
    await same({ alert, gen: true, click: [language.prompt] })
  })

  it('hypaV2: 첫 탭', async () => {
    await same({ alert: { type: 'hypaV2', msg: '' } })
  })

  it('addchar', async () => {
    await same({ alert: { type: 'addchar', msg: '' } })
  })

  it('chatOptions: 실험 기능 켬/끔', async () => {
    await same({ alert: { type: 'chatOptions', msg: '' } })
    await same({ alert: { type: 'chatOptions', msg: '' }, db: { useExperimental: true } })
  })

  it('cardexport: 캐릭터, 프리셋, 모듈', async () => {
    await same({ alert: { type: 'cardexport', msg: '', submsg: '' } })
    await same({ alert: { type: 'cardexport', msg: '', submsg: 'preset' } })
    await same({ alert: { type: 'cardexport', msg: '', submsg: 'module' } })
  })

  it('toast', async () => {
    await same({ alert: { type: 'toast', msg: 'Saved <ok>' } })
  })

  it('pukmakkurit', async () => {
    await same({ alert: { type: 'pukmakkurit', msg: '' } })
  })

  it('requestlogs: 없음, 있음', async () => {
    await same({ alert: { type: 'requestlogs', msg: '' } })
    await same({ alert: { type: 'requestlogs', msg: '' }, fetchLogs: logs })
  })

  it('branches', async () => {
    await same({ alert: { type: 'branches', msg: '' } })
  })

  it('hypaV2: 둘째 탭(Summarized)', async () => {
    await same({ alert: { type: 'hypaV2', msg: '' }, click: ['Summarized'] })
  })

  it('cardexport: 단추로 종류를 고른 뒤(Character Card V2, V3, RisuRealm)', async () => {
    const alert = { type: 'cardexport', msg: '', submsg: '' }
    await same({ alert, click: ['Character Card V2'] })
    await same({ alert, click: ['Character Card V3'] })
    await same({ alert, click: ['RisuRealm'] })
    await same({ alert: { ...alert, submsg: 'preset' }, click: ['Risupreset'] })
    await same({ alert: { ...alert, submsg: 'module' }, click: ['RisuM'] })
  })

  // 형식 목록(select)을 바꾸는 조작은 이 파일(happy-dom)에서는 비교하지 못한다: happy-dom 이 option 의 :checked 를 지원하지 않아(확인함) svelte 의 select 바인딩(svelte/src/internal/client/dom/elements/bindings/select.js:221)이 바뀐 값을 읽지 못한다.
  // 같은 조작(형식 select 를 charx, json, PNG 로 바꾸기)은 jsdom 에서는 원본이 바뀐 값을 읽으므로 viewAlertJsdom.test.ts 가 비교한다. 처음 값으로 고른 option 이 맞게 그려지는 것은 위 시험들(charxJpeg 선택 등)이 본다.

  it('branches: 상자에 마우스를 올린 뒤(설명 상자)', async () => {
    await same({
      alert: { type: 'branches', msg: '' },
      press: [{ target: (el) => el.getAttribute('role') === 'table', nth: 1, event: 'mouseenter' }],
    })
  })

  it('requestlogs: 모두 펼치기, 하나만 펼치기', async () => {
    const { language } = await import('src/lang')
    const alert = { type: 'requestlogs', msg: '' }
    await same({ alert, fetchLogs: logs, click: [language.expandAll] })
    await same({
      alert,
      fetchLogs: logs,
      press: [{ target: (el) => el.tagName === 'BUTTON' && el.className.includes('justify-between'), nth: 0 }],
    })
  })

  it('복사됨 표시: 오류의 스택 복사 단추, 요청 로그의 복사 단추', async () => {
    const { language } = await import('src/lang')
    // 원본 copyToClipboard(reference/src/lib/Others/AlertComp.svelte:94-110)는 clipboard 쓰기가 실패하면 execCommand 로 넘어가고, 어느 쪽이든 끝나면 복사됨 표시(CheckIcon)를 그린다(1.5초 뒤 사라진다. 그것은 견주지 않는다).
    // 이 환경(happy-dom)에서 원본이 복사됨 표시를 그리는 것을 아래 expect 가 확인한다. 이쪽은 sleep 이 1.5초를 기다리는 동안 그린 것을 견준다.
    const stack = { alert: { type: 'error', msg: 'Boom', stackTrace: 'at a (x.js:1)' }, click: [language.showErrorDetails] }
    const before = await same(stack)
    expect(before.original).not.toContain('lucide-check')
    const copied = await same({ ...stack, press: [{ target: (el) => el.classList.contains('stack-trace-copy') }] })
    expect(copied.original).toContain('lucide-check')
    const rowButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('justify-between')
    const logCopy = await same({
      alert: { type: 'requestlogs', msg: '' },
      fetchLogs: logs,
      press: [
        { target: rowButton, nth: 0 },
        { target: (el) => el.getAttribute('title') === 'Copy', nth: 0 },
      ],
    })
    expect(logCopy.original).toContain('lucide-check')
  })

  it('스택 번역 성공: 소스맵으로 되돌린 줄을 그린다', async () => {
    const { language } = await import('src/lang')
    // 바깥 세계(네트워크)인 fetch 만 이 사례 안에서 감싼다. setup.ts 의 parityFetch 를 지우지 않으려고 vi.unstubAllGlobals 를 쓰지 않는다.
    const prev = globalThis.fetch
    globalThis.fetch = (async (input: unknown, init?: unknown) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as { url: string }).url
      if (url === 'http://localhost:3000/assets/index-abc.js.map') {
        return new Response(JSON.stringify({ parityPositions: { '10:5': { source: 'src/a.ts', line: 3, column: 1, name: 'fa' } } }), { status: 200 })
      }
      return (prev as (a: unknown, b?: unknown) => Promise<Response>)(input, init)
    }) as typeof fetch
    try {
      const stackTrace = 'Error: x\n    at f (http://localhost:3000/assets/index-abc.js:10:5)\n    at g (http://localhost:3000/assets/index-abc.js:20:7)'
      const r = await same({ alert: { type: 'error', msg: 'x', stackTrace }, click: [language.showErrorDetails] })
      expect(r.original).toContain('at fa (src/a.ts:3:1)')
    } finally {
      globalThis.fetch = prev
    }
  })

  it('비교가 다른 것을 잡는다: 원본 DOM 에 이쪽과 다른 글자를 넣으면 차이로 나온다', async () => {
    const r = await compareAlert({ alert: { type: 'normal', msg: 'a', submsg: '' } })
    expect(r.result.same).toBe(true)
    const changed = r.mine.replace('text-gray-300', 'text-gray-400').replace('>OK<', '>Ok<')
    const result = diffMounted(currentMounted().host, changed)
    expect(result.same).toBe(false)
    expect(result.diffs.map((d) => d.kind).sort()).toEqual(['attribute', 'text'])
  })

  it('login: 본문만 그린다(iframe 은 제외 기능이라 비교에서 뺀다)', async () => {
    const r = await compareAlert({ alert: { type: 'login', msg: '' } })
    // 원본은 iframe 이 있는 상자를 더 그린다. AGENTS.md 제외 기능(Risu 계정 동기화).
    expect(r.original).toContain('<iframe')
    expect(r.mine).not.toContain('<iframe')
  })
})
