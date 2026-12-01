import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { alertLocalState } from '../../app/session/alertCompActions'
import { isCharacterHasAssets } from '../../formats/card/common/isCharacterHasAssets'
import type { alertData } from '../../ports/userDialog'
import { languageFor } from '../../shared/lang'
import { cleanupSvelte, normalizeHtml, stripActionAttrs } from '../core/svelte.testkit'
import { createTestView } from '../core/view.testkit'
import type { FetchLog, RenderedBranch } from '../core'
import { AlertComp } from './AlertComp'
import { buildOriginalAlert, renderOriginalAlert, resetOriginalAlert } from './alertComp.original.testkit'
import type { OriginalEnv } from './alertComp.original.testkit'

// TextAreaInput 과 Help 는 자기 시험(gui.test.ts)이 따로 있다. 여기서는 원본 쪽 대역과 같은 표시로 바꿔 AlertComp 의 마크업만 비교한다.
vi.mock('../UI/GUI/TextAreaInput', async () => {
    const core = await import('../core')
    return { TextAreaInput: async (p: { value?: string }) => core.html`<i>[TextArea:${p.value}]</i>`, TEXTAREA_ACTION: {} }
})
vi.mock('./Help', async () => {
    const core = await import('../core')
    return { Help: async (p: { key: string }) => core.html`<i>[Help:${p.key}]</i>` }
})

const resolved = Intl.DateTimeFormat().resolvedOptions()
// 원본은 날짜·시각을 이 프로세스의 지역 설정으로 적는다. 같은 값이 나오게 브라우저 정보를 그것으로 둔다.
const client = { screenWidth: 1280, screenHeight: 800, language: resolved.locale, timeZone: resolved.timeZone }

const NOW = 1_700_000_000_000

const message = {
    role: 'char', data: 'hello <b>', chatId: 'm1', saying: 'Bob', time: 1_700_000_100_000,
    promptInfo: { promptName: 'Preset A', promptToggles: [{ key: 'tog1', value: 'on' }], promptText: [{ role: 'system', content: 'sys <x>' }, { role: 'user', content: 'hi' }] },
}
const character = {
    type: 'character', chaId: 'c1', image: '', chatPage: 0,
    chats: [{ message: [message, { role: 'user', data: 'second', time: 1_700_000_200_000 }], hypaV2Data: { chunks: [{ text: 'chunk one' }, { text: 'chunk <two>' }], mainChunks: [{ text: 'main one' }, { text: 'main two' }] } }],
}
const characters = [
    character,
    { type: 'character', chaId: 'c2', image: 'img.png', chatPage: 0, chats: [] },
    { type: 'group', chaId: 'g1', image: '', chatPage: 0, chats: [] },
    { type: 'character', chaId: 'c3', image: '', chatPage: 0, chats: [] },
]

const logs: FetchLog[] = [
    { body: '{"a":1}', header: '{"h":"x"}', response: '{"r":[1,2]}', success: true, date: '2026-01-02', url: 'https://x.invalid/a?b=1&c=2', status: 200 },
    { body: 'not json <', header: '{}', response: '{"e":true}', success: false, date: '2026-01-03', url: 'https://y.invalid/' },
]
const branches: RenderedBranch[] = [
    { x: 0, y: 0, connectX: -1, connectY: -1, content: 'a', multiChild: true, chatId: 0 },
    { x: 0, y: 1, connectX: 0, connectY: 0, content: 'b', multiChild: false, chatId: 0 },
    { x: 1, y: 1, connectX: 0, connectY: 0, content: 'c', multiChild: false, chatId: 0 },
    { x: 0, y: 2, connectX: 0, connectY: 1, content: 'd', multiChild: true, chatId: 0 },
]
const genInfo = { model: 'gpt-x', generationId: 'gen-1', inputTokens: 100, outputTokens: 50, maxContext: 400, stageTiming: { stage1: 1200, stage2: 300, stage3: 40, stage4: 5 } }

interface Scenario {
    alert: alertData
    // 지역 상태
    state?: OriginalEnv['state']
    db?: Record<string, unknown>
    legal?: boolean
    tos2?: string | null
    scheme?: 'dark' | 'light'
    gen?: boolean
    fetchData?: FetchLog | null
    logs?: FetchLog[]
    branches?: RenderedBranch[]
}

async function both(sc: Scenario) {
    const db = { characters, useExperimental: false, hotkeys: [], botPresets: [{ image: '', regex: [] }], botPresetsId: 0, ...sc.db }
    const fetchData = sc.fetchData ?? null
    const t = createTestView({
        db: db as never,
        client,
        config: { legalConfigured: sc.legal ?? true },
        services: {
            readLocalStorage: async (key) => (key === 'tos2' ? (sc.tos2 ?? null) : null),
            getFetchLogs: () => sc.logs ?? [],
            getFetchData: () => fetchData,
            getChatBranches: () => sc.branches ?? [],
            parseMarkdown: async () => '<p>md <b>ok</b></p>',
            getCharImage: async () => 'background: url("u");background-size: cover;',
            tokenize: async () => 77,
        },
    })
    const { session, ctx } = t
    t.clock.value = NOW
    session.stores.alertStore.set(sc.alert)
    if (sc.gen) {
        session.stores.alertGenerationInfoStore.set({ genInfo, idx: 0 })
    }
    session.stores.selectedCharID.set(0)
    t.shared.ColorSchemeTypeStore.set(sc.scheme ?? 'dark')
    const s = alertLocalState(session.local)
    const st = sc.state ?? {}
    if (st.showDetails !== undefined) s.showDetails.set(st.showDetails)
    if (st.translatedStackTrace !== undefined) s.translatedStackTrace.set(st.translatedStackTrace)
    if (st.stackTraceTranslationFailed !== undefined) s.stackTraceTranslationFailed.set(st.stackTraceTranslationFailed)
    if (st.isTranslating !== undefined) s.isTranslating.set(st.isTranslating)
    if (st.cardExportType !== undefined) s.cardExportType.set(st.cardExportType)
    if (st.cardExportType2 !== undefined) s.cardExportType2.set(st.cardExportType2)
    if (st.generationInfoMenuIndex !== undefined) s.generationInfoMenuIndex.set(st.generationInfoMenuIndex)
    if (st.branchHover !== undefined) s.branchHover.set(st.branchHover as never)
    if (st.expandedLogs !== undefined) s.expandedLogs.set(new Set(st.expandedLogs))
    if (st.allExpanded !== undefined) s.allExpanded.set(st.allExpanded)
    if (st.copiedKey !== undefined) s.copiedKey.set(st.copiedKey)

    const mine = await AlertComp({}, ctx)

    const env: OriginalEnv = {
        alert: sc.alert as never,
        gen: sc.gen ? { genInfo, idx: 0 } : null,
        selId: 0,
        scheme: sc.scheme ?? 'dark',
        db,
        language: languageFor('en'),
        legal: sc.legal ?? true,
        tos2: sc.tos2 ?? null,
        now: NOW,
        imageCss: 'background: url("u");background-size: cover;',
        markdown: '<p>md <b>ok</b></p>',
        tokens: 77,
        fetchData,
        logs: sc.logs ?? [],
        branches: sc.branches ?? [],
        hasAssets: isCharacterHasAssets((db.characters as never[])[0]),
        aiLaw: true,
        versionData: { version: '2026.10.295' },
        osLabel: 'TestOS',
        userAgent: 'test-agent',
        risuEnvironment: 'node',
        currentChar: character,
        state: st,
    }
    const original = await renderOriginalAlert(env)
    return { mine: normalizeHtml(stripActionAttrs(mine.html)), original: normalizeHtml(original), mineRaw: mine.html, n: session.alertNumber() }
}

async function same(sc: Scenario) {
    const r = await both(sc)
    expect(r.mine).toBe(r.original)
    return r
}

beforeAll(() => {
    buildOriginalAlert()
})
afterAll(() => {
    cleanupSvelte()
    resetOriginalAlert()
})

describe('AlertComp: alertStore.type 마다 원본 마크업과 같다', () => {
    it('none 은 아무것도 그리지 않는다', async () => {
        const r = await both({ alert: { type: 'none', msg: '' } })
        expect(r.mine).toBe('')
        expect(r.original).toBe('')
    })

    it('error: 본문, submsg, OK', async () => {
        await same({ alert: { type: 'error', msg: 'Boom <x> & y', submsg: 'sub' } })
    })

    it('error: 스택 트레이스 접힘 / 펼침(번역 전) / 번역됨 / 번역 실패 / 번역 중 / 복사됨', async () => {
        const alert: alertData = { type: 'error', msg: 'Boom', stackTrace: 'at a (x.js:1)\nat b (y.js:2)' }
        await same({ alert })
        await same({ alert, state: { showDetails: true } })
        await same({ alert, state: { showDetails: true, translatedStackTrace: 'at A (a.ts:10)' } })
        await same({ alert, state: { showDetails: true, stackTraceTranslationFailed: true } })
        await same({ alert, state: { showDetails: true, isTranslating: true } })
        await same({ alert, state: { showDetails: true, copiedKey: 'stack-trace' } })
    })

    it('normal, wait, wait2, progress, ask, login 의 본문', async () => {
        await same({ alert: { type: 'normal', msg: 'line1\nline2', submsg: 'x' } })
        await same({ alert: { type: 'wait', msg: 'Wait', submsg: 'ss' } })
        await same({ alert: { type: 'wait2', msg: 'Wait2' } })
        await same({ alert: { type: 'progress', msg: 'Loading', submsg: '45' } })
        await same({ alert: { type: 'ask', msg: 'Sure?' } })
    })

    it('markdown: 어두운/밝은 테마', async () => {
        await same({ alert: { type: 'markdown', msg: '# hi' } })
        await same({ alert: { type: 'markdown', msg: '# hi' }, scheme: 'light' })
    })

    it('tos: Legal 설정 여부, 이전 약관 동의 기억', async () => {
        await same({ alert: { type: 'tos', msg: 'tos' }, legal: true })
        await same({ alert: { type: 'tos', msg: 'tos' }, legal: false })
        await same({ alert: { type: 'tos', msg: 'tos' }, legal: true, tos2: 'true' })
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
        await same({ alert: { type: 'input', msg: 'Name?', defaultValue: 'def "q"', datalist: [['a', 'Alpha'], ['b', '']] } })
    })

    it('selectChar: 그림 있음/없음, 그룹 제외', async () => {
        await same({ alert: { type: 'selectChar', msg: '' } })
    })

    it('requestdata: 탭 0, 1(타이밍 포함), 2(로그 없음/있음), 3(프롬프트)', async () => {
        const alert: alertData = { type: 'requestdata', msg: 'gen-1' }
        await same({ alert, gen: true })
        await same({ alert, gen: true, state: { generationInfoMenuIndex: 1 } })
        await same({ alert, gen: true, state: { generationInfoMenuIndex: 2 } })
        await same({ alert, gen: true, state: { generationInfoMenuIndex: 2 }, fetchData: logs[0] })
        await same({ alert, gen: true, state: { generationInfoMenuIndex: 3 } })
    })

    it('requestdata: 프롬프트 정보가 비었을 때, 토글이 비었을 때, 글이 비었을 때', async () => {
        const alert: alertData = { type: 'requestdata', msg: 'gen-1' }
        const chars = (promptInfo: unknown) => [{ ...character, chats: [{ ...character.chats[0], message: [{ ...message, promptInfo }] }] }]
        await same({ alert, gen: true, state: { generationInfoMenuIndex: 3 }, db: { characters: chars(undefined) } })
        await same({ alert, gen: true, state: { generationInfoMenuIndex: 3 }, db: { characters: chars({ promptName: 'N', promptToggles: [], promptText: undefined }) } })
    })

    it('hypaV2: 두 탭', async () => {
        const alert: alertData = { type: 'hypaV2', msg: '' }
        await same({ alert })
        await same({ alert, state: { generationInfoMenuIndex: 1 } })
    })

    it('addchar', async () => {
        await same({ alert: { type: 'addchar', msg: '' } })
    })

    it('chatOptions: 실험 기능 켬/끔', async () => {
        await same({ alert: { type: 'chatOptions', msg: '' } })
        await same({ alert: { type: 'chatOptions', msg: '' }, db: { useExperimental: true } })
    })

    it('cardexport: 캐릭터(realm, V3 PNG, V3 형식 목록, CC V2, json), 프리셋, 모듈', async () => {
        const alert = (submsg: string): alertData => ({ type: 'cardexport', msg: '', submsg })
        await same({ alert: alert('') })
        await same({ alert: alert(''), state: { cardExportType: '', cardExportType2: 'charxJpeg' } })
        await same({ alert: alert(''), state: { cardExportType: '', cardExportType2: '' } })
        await same({ alert: alert(''), state: { cardExportType: '', cardExportType2: 'json' } })
        await same({ alert: alert(''), state: { cardExportType: 'ccv2' } })
        await same({ alert: alert(''), state: { cardExportType: 'json' } })
        await same({ alert: alert('preset') })
        await same({ alert: alert('preset'), state: { cardExportType: '', cardExportType2: 'preset' }, db: { botPresets: [{ image: 'x.png', regex: [] }] } })
        await same({ alert: alert('preset'), state: { cardExportType: '', cardExportType2: 'preset' }, db: { botPresets: [{ image: '', regex: [{}] }] } })
        await same({ alert: alert('preset'), state: { cardExportType: '', cardExportType2: 'preset' } })
        await same({ alert: alert('module') })
        await same({ alert: alert('module'), state: { cardExportType: '' } })
    })

    it('cardexport: 에셋이 있는 캐릭터는 charx 경고', async () => {
        const withAssets = { ...character, additionalAssets: [['a', 'a.png', 'png']], emotionImages: [] }
        await same({ alert: { type: 'cardexport', msg: '', submsg: '' }, state: { cardExportType: '', cardExportType2: '' }, db: { characters: [withAssets] } })
    })

    it('toast', async () => {
        await same({ alert: { type: 'toast', msg: 'Saved <ok>' } })
    })

    it('pukmakkurit', async () => {
        await same({ alert: { type: 'pukmakkurit', msg: '' } })
    })

    it('branches: 마우스를 올린 상자 없음/있음', async () => {
        await same({ alert: { type: 'branches', msg: '' }, branches })
        await same({ alert: { type: 'branches', msg: '' }, branches, state: { branchHover: { x: 1, y: 1, content: 'hover <text>' } } })
    })

    it('requestlogs: 없음, 접힘, 모두 펼침, 일부 펼침 + 복사됨', async () => {
        const alert: alertData = { type: 'requestlogs', msg: '' }
        await same({ alert })
        await same({ alert, logs })
        await same({ alert, logs, state: { expandedLogs: [0, 1], allExpanded: true } })
        await same({ alert, logs, state: { expandedLogs: [1], copiedKey: '1-body' } })
        await same({ alert, logs, state: { expandedLogs: [0], copiedKey: '0-url' } })
    })
})

describe('AlertComp: 동작 표시', () => {
    it('YES/NO 는 answer 동작에 알림 종류와 답을 싣는다', async () => {
        const r = await both({ alert: { type: 'ask', msg: 'Sure?' } })
        expect(r.mineRaw).toContain(` data-act="lib/Others/AlertComp.svelte#answer" data-args="{&quot;for&quot;:&quot;ask&quot;,&quot;msg&quot;:&quot;yes&quot;,&quot;n&quot;:${r.n}}"`)
        expect(r.mineRaw).toContain(`{&quot;for&quot;:&quot;ask&quot;,&quot;msg&quot;:&quot;no&quot;,&quot;n&quot;:${r.n}}`)
    })

    it('input 의 OK 는 #alert-input 의 값을 읽어 보낸다', async () => {
        const r = await both({ alert: { type: 'input', msg: 'Name?' } })
        expect(r.mineRaw).toContain(` data-act="lib/Others/AlertComp.svelte#inputOk" data-args="{&quot;n&quot;:${r.n}}" data-val="#alert-input"`)
    })

    it('select 는 항목 번호를 답으로 싣는다', async () => {
        const r = await both({ alert: { type: 'select', msg: 'A||B' } })
        expect(r.mineRaw).toContain(`{&quot;for&quot;:&quot;select&quot;,&quot;msg&quot;:&quot;0&quot;,&quot;n&quot;:${r.n}}`)
        expect(r.mineRaw).toContain(`{&quot;for&quot;:&quot;select&quot;,&quot;msg&quot;:&quot;1&quot;,&quot;n&quot;:${r.n}}`)
    })

    it('알림 단추(answer·inputOk·cardExportOk·cardExportCancel)의 인자에 그때의 알림 번호 n 이 있다', async () => {
        const toast = await both({ alert: { type: 'toast', msg: 't' } })
        expect(toast.mineRaw).toContain(`data-args-animationend="{&quot;for&quot;:&quot;toast&quot;,&quot;msg&quot;:&quot;&quot;,&quot;n&quot;:${toast.n}}"`)
        const card = await both({ alert: { type: 'cardexport', msg: '', submsg: '' } })
        expect(card.mineRaw).toContain(`#cardExportOk" data-args="{&quot;n&quot;:${card.n}}"`)
        expect(card.mineRaw).toContain(`#cardExportCancel" data-args="{&quot;n&quot;:${card.n}}"`)
        const rl = await both({ alert: { type: 'requestlogs', msg: '' } })
        expect(rl.mineRaw).toContain(`#answer" data-args="{&quot;for&quot;:&quot;requestlogs&quot;,&quot;msg&quot;:&quot;&quot;,&quot;n&quot;:${rl.n}}"`)
        expect(card.n).toBeGreaterThan(0)
    })

    it('tos 의 약관 링크는 브라우저가 연다', async () => {
        const r = await both({ alert: { type: 'tos', msg: 'tos' } })
        expect(r.mineRaw).toContain(' data-client="open-url" data-client-arg="https://account.sionyw.com/terms"')
        expect(r.mineRaw).toContain(' data-client="open-url" data-client-arg="https://account.sionyw.com/privacy"')
    })

    it('복사 단추는 브라우저가 클립보드에 쓰고, 서버가 복사됨 표시를 맡는다', async () => {
        const r = await both({ alert: { type: 'requestlogs', msg: '' }, logs, state: { expandedLogs: [0] } })
        expect(r.mineRaw).toContain(' data-act="lib/Others/AlertComp.svelte#copy" data-args="{&quot;key&quot;:&quot;0-url&quot;}" data-stop data-client="copy-text" data-client-arg="https://x.invalid/a?b=1&amp;c=2"')
    })

    it('cardexport 바깥 배경은 window.close(원본의 onclick={close}), 안쪽은 전달을 막는다', async () => {
        const r = await both({ alert: { type: 'cardexport', msg: '', submsg: '' } })
        expect(r.mineRaw).toContain(' data-client="window-close"')
        expect(r.mineRaw).toContain('role="button" tabindex="0" data-stop>')
    })

    it('addchar 의 단추는 preventDefault 와 stopPropagation 을 한다', async () => {
        const r = await both({ alert: { type: 'addchar', msg: '' } })
        expect(r.mineRaw.match(/ data-prevent data-stop/g)?.length).toBe(5)
    })

    it('branches 의 상자는 mouseenter, click, mouseleave 동작이 있다', async () => {
        const r = await both({ alert: { type: 'branches', msg: '' }, branches })
        expect(r.mineRaw).toContain(' data-act-mouseenter="lib/Others/AlertComp.svelte#branchHoverSet"')
        expect(r.mineRaw).toContain(' data-act="lib/Others/AlertComp.svelte#branchHoverSet"')
        expect(r.mineRaw).toContain(' data-act-mouseleave="lib/Others/AlertComp.svelte#branchHoverClear"')
    })

    it('toast 는 애니메이션이 끝나면 answer', async () => {
        const r = await both({ alert: { type: 'toast', msg: 'x' } })
        expect(r.mineRaw).toContain(' data-act-animationend="lib/Others/AlertComp.svelte#answer"')
    })
})

describe('AlertComp: 영역과 지역 상태', () => {
    it('영역 id 는 원본 경로이고 알림·지역 상태·DB 를 본다', async () => {
        const t = createTestView({ db: { characters } as never })
        t.session.stores.alertStore.set({ type: 'normal', msg: 'x' })
        const out = await AlertComp({}, t.ctx)
        expect(out.html.startsWith('<!--r:lib/Others/AlertComp.svelte-->')).toBe(true)
        expect(out.html.endsWith('<!--/r:lib/Others/AlertComp.svelte-->')).toBe(true)
        const record = t.ctx.regions.get('lib/Others/AlertComp.svelte')!
        expect(record.deps).toContain('alertStore')
        expect(t.ctx.regions.affected(['alertStore'])).toEqual(['lib/Others/AlertComp.svelte'])
        expect(t.ctx.regions.affected(['local:' + JSON.stringify(['lib/Others/AlertComp.svelte', 'showDetails', null])])).toEqual(['lib/Others/AlertComp.svelte'])
        expect(t.ctx.regions.affected(['DBState'])).toEqual(['lib/Others/AlertComp.svelte'])
    })

    it('selectModule 은 ModuleChatMenu 를 alertMode 로 그리고 닫기·고르기는 알림창의 answer 동작(for: selectModule)으로 간다', async () => {
        const t = createTestView({ db: { modules: [{ id: 'm1', name: 'Mod One' }], enabledModules: [], characters: [] } as never })
        t.session.stores.alertStore.set({ type: 'selectModule', msg: '' })
        const out = (await AlertComp({}, t.ctx)).html
        expect(out).toContain('<!--r:lib/Setting/Pages/Module/ModuleChatMenu.svelte-->')
        expect(out).toContain('Mod One')
        expect(out).toContain('&quot;for&quot;:&quot;selectModule&quot;')
    })
})
