import { describe, expect, it } from 'vitest'
import { languageFor } from '../../shared/lang'
import { createActionRegistry } from './actions'
import { ALERT_ACTION, alertLocalState, attachAlertCompEffects, registerAlertCompActions } from './alertCompActions'
import { createTestSession, flushMicrotasks } from './session.testkit'

function setup(opts: { logCount?: number } = {}) {
    const t = createTestSession()
    const registry = createActionRegistry({ logger: t.logger })
    const sleeps: { ms: number, resolve: () => void }[] = []
    const char = {
        chatPage: 0,
        chats: [{ message: [{ data: 'm0' }, { data: 'm1' }, { data: 'm2' }], hypaV2Data: { chunks: [{ text: 'a' }, { text: 'b' }], mainChunks: [{ text: 'x' }] } }],
    }
    t.db.characters = [char as never]
    registerAlertCompActions(registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        getCurrentCharacter: () => char,
        getFetchLogCount: () => opts.logCount ?? 3,
        sleep: (ms) => new Promise<void>((resolve) => sleeps.push({ ms, resolve })),
    })
    const run = async (name: string, args: unknown = null, input: unknown = null) => {
        const r = registry.start(t.session, name, args, input)
        if (r.status === 'started') {
            await r.done
        }
        return r
    }
    return { ...t, registry, run, sleeps, char }
}

describe('answer', () => {
    it('알림 종류가 맞으면 alertStore 에 답을 넣는다(원본 alertStore.set({type:none, msg}))', async () => {
        const t = setup()
        t.session.stores.alertStore.set({ type: 'ask', msg: 'Sure?' })
        await t.run(ALERT_ACTION.answer, { for: 'ask', msg: 'yes' })
        expect(t.session.stores.alertStore.get()).toEqual({ type: 'none', msg: 'yes' })
    })

    it('기다리던 묻는 창이 그 답을 받는다', async () => {
        const t = setup()
        const asked = t.session.dialog.alertConfirm('Sure?')
        await flushMicrotasks()
        await t.run(ALERT_ACTION.answer, { for: 'ask', msg: 'yes' })
        expect(await asked).toBe(true)
    })

    it('알림 종류가 다르면 무시한다(묵은 화면의 클릭)', async () => {
        const t = setup()
        t.session.stores.alertStore.set({ type: 'input', msg: 'Name?' })
        await t.run(ALERT_ACTION.answer, { for: 'ask', msg: 'yes' })
        expect(t.session.stores.alertStore.get().type).toBe('input')
    })

    it('msg 가 없으면 입력값을 쓴다(자식 컴포넌트의 close(d))', async () => {
        const t = setup()
        t.session.stores.alertStore.set({ type: 'selectModule', msg: '' })
        await t.run(ALERT_ACTION.answer, { for: 'selectModule' }, 'mod-1')
        expect(t.session.stores.alertStore.get()).toEqual({ type: 'none', msg: 'mod-1' })
    })

    it('인자가 틀리면 거절한다', async () => {
        const t = setup()
        expect((await t.run(ALERT_ACTION.answer, { for: 'nope' })).status).toBe('rejected')
        expect((await t.run(ALERT_ACTION.answer, { for: 'ask', msg: 3 })).status).toBe('rejected')
        expect((await t.run(ALERT_ACTION.answer, null)).status).toBe('rejected')
    })
})

describe('inputOk', () => {
    it('#alert-input 의 값이 답이 된다', async () => {
        const t = setup()
        const asked = t.session.dialog.alertInput('Name?')
        await flushMicrotasks()
        await t.run(ALERT_ACTION.inputOk, null, 'typed')
        expect(await asked).toBe('typed')
    })

    it('입력 알림이 아니면 무시한다', async () => {
        const t = setup()
        t.session.stores.alertStore.set({ type: 'ask', msg: '' })
        await t.run(ALERT_ACTION.inputOk, null, 'typed')
        expect(t.session.stores.alertStore.get().type).toBe('ask')
    })

    it('입력값이 null 이면 undefined 가 답이 된다(원본 querySelector(...)?.value)', async () => {
        const t = setup()
        t.session.stores.alertStore.set({ type: 'input', msg: 'Name?' })
        expect((await t.run(ALERT_ACTION.inputOk, null, null)).status).toBe('started')
        expect(t.session.stores.alertStore.get().type).toBe('none')
        expect(t.session.stores.alertStore.get().msg).toBeUndefined()
    })

    it('빈 글은 빈 글 그대로 답이 된다', async () => {
        const t = setup()
        t.session.stores.alertStore.set({ type: 'input', msg: 'Name?' })
        await t.run(ALERT_ACTION.inputOk, null, '')
        expect(t.session.stores.alertStore.get().msg).toBe('')
    })

    it('입력값이 글이 아니면 거절한다', async () => {
        const t = setup()
        t.session.stores.alertStore.set({ type: 'input', msg: 'Name?' })
        expect((await t.run(ALERT_ACTION.inputOk, null, 3)).status).toBe('rejected')
        expect(t.session.stores.alertStore.get().type).toBe('input')
    })
})

describe('알림 번호(어긋난 단추)', () => {
    it('종류가 바뀌거나 UserDialog 가 새 알림을 띄울 때 번호가 늘고, 같은 종류로 글만 바꾸는 직접 set 은 늘리지 않는다', () => {
        const t = setup()
        expect(t.session.alertNumber()).toBe(0)
        t.session.stores.alertStore.set({ type: 'ask', msg: 'a' })
        expect(t.session.alertNumber()).toBe(1)
        t.session.stores.alertStore.set({ type: 'ask', msg: 'b' })
        expect(t.session.alertNumber()).toBe(1)
        t.session.dialog.setAlert({ type: 'ask', msg: 'c' })
        expect(t.session.alertNumber()).toBe(2)
    })

    it('같은 종류의 새 알림이 뜬 뒤 옛 번호로 누르면 무시하고, 지금 번호면 처리한다', async () => {
        const t = setup()
        t.session.dialog.setAlert({ type: 'ask', msg: 'first' })
        const old = t.session.alertNumber()
        t.session.dialog.setAlert({ type: 'ask', msg: 'second' })
        await t.run(ALERT_ACTION.answer, { for: 'ask', msg: 'yes', n: old })
        expect(t.session.stores.alertStore.get()).toEqual({ type: 'ask', msg: 'second' })
        await t.run(ALERT_ACTION.answer, { for: 'ask', msg: 'yes', n: t.session.alertNumber() })
        expect(t.session.stores.alertStore.get()).toEqual({ type: 'none', msg: 'yes' })
    })

    it('n 이 없으면 종류만 비교한다', async () => {
        const t = setup()
        t.session.dialog.setAlert({ type: 'ask', msg: 'first' })
        t.session.dialog.setAlert({ type: 'ask', msg: 'second' })
        await t.run(ALERT_ACTION.answer, { for: 'ask', msg: 'yes' })
        expect(t.session.stores.alertStore.get()).toEqual({ type: 'none', msg: 'yes' })
    })

    it('inputOk 와 cardExportOk 도 옛 번호면 무시한다', async () => {
        const t = setup()
        t.session.dialog.setAlert({ type: 'input', msg: 'q' })
        const old = t.session.alertNumber()
        t.session.dialog.setAlert({ type: 'input', msg: 'q2' })
        await t.run(ALERT_ACTION.inputOk, { n: old }, 'typed')
        expect(t.session.stores.alertStore.get().type).toBe('input')
        await t.run(ALERT_ACTION.inputOk, { n: t.session.alertNumber() }, 'typed')
        expect(t.session.stores.alertStore.get()).toEqual({ type: 'none', msg: 'typed' })

        t.session.dialog.setAlert({ type: 'cardexport', msg: '' })
        const oldCard = t.session.alertNumber()
        t.session.dialog.setAlert({ type: 'cardexport', msg: '' })
        await t.run(ALERT_ACTION.cardExportOk, { n: oldCard })
        expect(t.session.stores.alertStore.get().type).toBe('cardexport')
        await t.run(ALERT_ACTION.cardExportOk, { n: t.session.alertNumber() })
        expect(t.session.stores.alertStore.get().type).toBe('none')
    })

    it('n 이 0 이상의 정수가 아니면 거절한다', async () => {
        const t = setup()
        expect((await t.run(ALERT_ACTION.answer, { for: 'ask', n: -1 })).status).toBe('rejected')
        expect((await t.run(ALERT_ACTION.answer, { for: 'ask', n: 1.5 })).status).toBe('rejected')
        expect((await t.run(ALERT_ACTION.inputOk, { n: 'x' }, 'a')).status).toBe('rejected')
    })
})

describe('지역 상태 동작', () => {
    it('toggleDetails', async () => {
        const t = setup()
        await t.run(ALERT_ACTION.toggleDetails)
        expect(alertLocalState(t.session.local).showDetails.get()).toBe(true)
        await t.run(ALERT_ACTION.toggleDetails)
        expect(alertLocalState(t.session.local).showDetails.get()).toBe(false)
    })

    it('copy: 복사됨 표시를 1.5초 뒤에 지운다(같은 키일 때만)', async () => {
        const t = setup()
        const s = alertLocalState(t.session.local)
        const first = t.run(ALERT_ACTION.copy, { key: 'k1' })
        await flushMicrotasks()
        expect(s.copiedKey.get()).toBe('k1')
        expect(t.sleeps[0].ms).toBe(1500)
        // 기다리는 사이 다른 키로 바뀌면 지우지 않는다
        s.copiedKey.set('k2')
        t.sleeps[0].resolve()
        await first
        expect(s.copiedKey.get()).toBe('k2')
        const second = t.run(ALERT_ACTION.copy, { key: 'k2' })
        await flushMicrotasks()
        t.sleeps[1].resolve()
        await second
        expect(s.copiedKey.get()).toBe(null)
    })

    it('setMenuIndex', async () => {
        const t = setup()
        await t.run(ALERT_ACTION.setMenuIndex, { index: 2 })
        expect(alertLocalState(t.session.local).generationInfoMenuIndex.get()).toBe(2)
        expect((await t.run(ALERT_ACTION.setMenuIndex, { index: -1 })).status).toBe('rejected')
    })

    it('setCardExportType 는 종류를 바꾸고 type2 가 오면 함께 바꾼다', async () => {
        const t = setup()
        const s = alertLocalState(t.session.local)
        await t.run(ALERT_ACTION.setCardExportType, { type: '', type2: 'charxJpeg' })
        expect([s.cardExportType.get(), s.cardExportType2.get()]).toEqual(['', 'charxJpeg'])
        await t.run(ALERT_ACTION.setCardExportType, { type: 'ccv2' })
        expect([s.cardExportType.get(), s.cardExportType2.get()]).toEqual(['ccv2', 'charxJpeg'])
        await t.run(ALERT_ACTION.setCardExportType2, null, 'json')
        expect(s.cardExportType2.get()).toBe('json')
    })

    it('cardExportOk 와 cardExportCancel 은 원본과 같은 JSON 을 답으로 넣는다', async () => {
        const t = setup()
        const asked = t.session.dialog.alertCardExport('')
        await flushMicrotasks()
        const s = alertLocalState(t.session.local)
        s.cardExportType.set('ccv2')
        s.cardExportType2.set('json')
        await t.run(ALERT_ACTION.cardExportOk)
        expect(await asked).toEqual({ type: 'ccv2', type2: 'json' })

        const second = t.session.dialog.alertCardExport('')
        await flushMicrotasks()
        s.cardExportType2.set('x')
        await t.run(ALERT_ACTION.cardExportCancel)
        expect(await second).toEqual({ type: 'cancel', type2: 'x' })
    })

    it('cardExport 동작은 다른 알림이 떠 있으면 무시한다', async () => {
        const t = setup()
        t.session.stores.alertStore.set({ type: 'ask', msg: '' })
        await t.run(ALERT_ACTION.cardExportOk)
        await t.run(ALERT_ACTION.cardExportCancel)
        expect(t.session.stores.alertStore.get().type).toBe('ask')
    })

    it('branchHoverSet 은 비어 있을 때만 채운다. branchHoverClear 가 비운다', async () => {
        const t = setup()
        const s = alertLocalState(t.session.local)
        await t.run(ALERT_ACTION.branchHoverSet, { x: 1, y: 2, chatId: 0 })
        expect(s.branchHover.get()).toEqual({ x: 1, y: 2, content: 'm1' })
        await t.run(ALERT_ACTION.branchHoverSet, { x: 5, y: 3, chatId: 0 })
        expect(s.branchHover.get()).toEqual({ x: 1, y: 2, content: 'm1' })
        await t.run(ALERT_ACTION.branchHoverClear)
        expect(s.branchHover.get()).toBe(null)
    })

    it('toggleAllLogs 와 toggleLog', async () => {
        const t = setup({ logCount: 3 })
        const s = alertLocalState(t.session.local)
        await t.run(ALERT_ACTION.toggleAllLogs)
        expect([...s.expandedLogs.get()]).toEqual([0, 1, 2])
        expect(s.allExpanded.get()).toBe(true)
        await t.run(ALERT_ACTION.toggleLog, { index: 1 })
        expect([...s.expandedLogs.get()]).toEqual([0, 2])
        await t.run(ALERT_ACTION.toggleLog, { index: 1 })
        expect([...s.expandedLogs.get()].sort()).toEqual([0, 1, 2])
        await t.run(ALERT_ACTION.toggleAllLogs)
        expect([...s.expandedLogs.get()]).toEqual([])
        expect(s.allExpanded.get()).toBe(false)
    })

    it('setHypaChunk 는 chunk.text 를 바꾸고 DB 가 바뀌었다고 알린다', async () => {
        const t = setup()
        t.session.stores.selectedCharID.set(0)
        await flushMicrotasks()
        const seen: string[] = []
        t.session.subscribe((c) => seen.push(...c.names))
        await t.run(ALERT_ACTION.setHypaChunk, { kind: 'chunks', index: 1 }, 'B2')
        await t.run(ALERT_ACTION.setHypaChunk, { kind: 'mainChunks', index: 0 }, 'X2')
        const hypa = (t.char.chats[0] as unknown as { hypaV2Data: { chunks: { text: string }[], mainChunks: { text: string }[] } }).hypaV2Data
        expect(hypa.chunks.map((c) => c.text)).toEqual(['a', 'B2'])
        expect(hypa.mainChunks[0].text).toBe('X2')
        await flushMicrotasks()
        expect(seen).toContain('DBState.characters')
    })

    it('helpShow 는 도움말을 마크다운 알림으로 띄운다', async () => {
        const t = setup()
        await t.run(ALERT_ACTION.helpShow, { key: 'experimental' })
        expect(t.session.stores.alertStore.get()).toEqual({ type: 'markdown', msg: languageFor('en').help.experimental })
    })
})

describe('attachAlertCompEffects (원본의 $effect.pre, $effect)', () => {
    function attach(translate: (s: string) => Promise<{ stackTrace: string, didTranslate: boolean }> = async () => ({ stackTrace: '', didTranslate: false })) {
        const t = setup()
        const calls: string[] = []
        const off = attachAlertCompEffects(t.session, {
            logger: t.logger,
            translateStackTrace: async (s) => {
                calls.push(s)
                return translate(s)
            },
        })
        // 컴포넌트가 사라졌다 나타나면 상태가 새로 만들어지므로 읽을 때마다 새로 얻는다
        return { ...t, off, calls, get s() { return alertLocalState(t.session.local) } }
    }

    it('알림이 바뀌면 자세히 보기·번역 상태를 처음으로 되돌린다', () => {
        const t = attach()
        t.session.stores.alertStore.set({ type: 'normal', msg: 'first' })
        t.s.showDetails.set(true)
        t.s.translatedStackTrace.set('x')
        t.s.stackTraceTranslationFailed.set(true)
        t.s.isTranslating.set(true)
        t.session.stores.alertStore.set({ type: 'normal', msg: 'a' })
        expect([t.s.showDetails.get(), t.s.translatedStackTrace.get(), t.s.stackTraceTranslationFailed.get(), t.s.isTranslating.get()]).toEqual([false, '', false, false])
    })

    it('type 에 따라 그 종류가 아닌 상태만 되돌린다', () => {
        const t = attach()
        t.session.stores.alertStore.set({ type: 'cardexport', msg: '' })
        t.s.cardExportType.set('json')
        t.s.cardExportType2.set('x')
        t.s.branchHover.set({ x: 1, y: 1, content: '' })
        t.s.expandedLogs.set(new Set([1]))
        t.s.allExpanded.set(true)
        t.session.stores.alertStore.set({ type: 'cardexport', msg: '', submsg: '1' })
        // cardexport 가 계속이므로 카드 내보내기 상태는 그대로이고, 나머지는 되돌아간다
        expect([t.s.cardExportType.get(), t.s.cardExportType2.get()]).toEqual(['json', 'x'])
        expect(t.s.branchHover.get()).toBe(null)
        expect([...t.s.expandedLogs.get()]).toEqual([])
        expect(t.s.allExpanded.get()).toBe(false)
        t.session.stores.alertStore.set({ type: 'normal', msg: '' })
        expect([t.s.cardExportType.get(), t.s.cardExportType2.get()]).toEqual(['realm', ''])
    })

    it('알림이 없다가 나타나면 이 컴포넌트의 상태를 전부 새로 시작한다', () => {
        const t = attach()
        t.s.generationInfoMenuIndex.set(3)
        t.s.copiedKey.set('k')
        t.session.stores.alertStore.set({ type: 'requestdata', msg: '' })
        expect(alertLocalState(t.session.local).generationInfoMenuIndex.get()).toBe(0)
        expect(alertLocalState(t.session.local).copiedKey.get()).toBe(null)
        // 떠 있는 동안 바뀐 값은 알림이 바뀌어도 지켜진다(원본의 $effect.pre 가 건드리지 않는 변수)
        alertLocalState(t.session.local).generationInfoMenuIndex.set(2)
        t.session.stores.alertStore.set({ type: 'requestdata', msg: 'again' })
        expect(alertLocalState(t.session.local).generationInfoMenuIndex.get()).toBe(2)
        // 닫혔다 다시 열리면 처음으로
        t.session.stores.alertStore.set({ type: 'none', msg: '' })
        t.session.stores.alertStore.set({ type: 'requestdata', msg: 'third' })
        expect(alertLocalState(t.session.local).generationInfoMenuIndex.get()).toBe(0)
    })

    it('오류 알림에 스택 트레이스가 있으면 번역을 부르고 결과를 넣는다', async () => {
        const t = attach(async () => ({ stackTrace: 'translated', didTranslate: true }))
        t.session.stores.alertStore.set({ type: 'error', msg: 'e', stackTrace: 'raw' })
        expect(t.s.isTranslating.get()).toBe(true)
        await flushMicrotasks()
        expect(t.calls).toEqual(['raw'])
        expect(t.s.translatedStackTrace.get()).toBe('translated')
        expect(t.s.isTranslating.get()).toBe(false)
    })

    it('번역이 안 됐거나 던지면 실패로 적는다', async () => {
        const a = attach(async () => ({ stackTrace: '', didTranslate: false }))
        a.session.stores.alertStore.set({ type: 'error', msg: 'e', stackTrace: 'raw' })
        await flushMicrotasks()
        expect(a.s.stackTraceTranslationFailed.get()).toBe(true)

        const b = attach(async () => { throw new Error('net') })
        b.session.stores.alertStore.set({ type: 'error', msg: 'e', stackTrace: 'raw' })
        await flushMicrotasks()
        expect(b.s.stackTraceTranslationFailed.get()).toBe(true)
        expect(b.logger.errors.length).toBe(1)
        expect(b.s.isTranslating.get()).toBe(false)
    })

    it('스택 트레이스가 없거나 오류가 아니면 번역하지 않는다', async () => {
        const t = attach()
        t.session.stores.alertStore.set({ type: 'error', msg: 'e' })
        t.session.stores.alertStore.set({ type: 'normal', msg: 'e', stackTrace: 'raw' })
        await flushMicrotasks()
        expect(t.calls).toEqual([])
    })

    it('떼면 더는 반응하지 않는다', () => {
        const t = attach()
        t.off()
        t.s.showDetails.set(true)
        t.session.stores.alertStore.set({ type: 'normal', msg: 'a' })
        expect(t.s.showDetails.get()).toBe(true)
    })
})
