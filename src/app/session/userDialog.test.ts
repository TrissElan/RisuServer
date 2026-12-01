import { describe, expect, it } from 'vitest'
import { languageFor } from '../../shared/lang'
import { createFakeDb, createTestSession, yieldTurn } from './session.testkit'
import { TOS2_GRACE_END } from './userDialog'

const en = languageFor('en')

function setup(db = createFakeDb(), blobData?: Record<string, string>) {
    const t = createTestSession({ db, blobData })
    const { alertStore } = t.session.stores
    const answer = (msg: string) => alertStore.set({ type: 'none', msg })
    const settle = async () => {
        for (let i = 0; i < 6; i++) {
            await yieldTurn()
        }
    }
    return { ...t, dialog: t.session.dialog, stores: t.session.stores, alertStore, answer, settle }
}

describe('알림을 띄우기만 하는 함수', () => {
    it('alertStore 에 원본과 같은 값을 넣는다', () => {
        const { dialog, alertStore } = setup()
        dialog.alertNormal('a')
        expect(alertStore.get()).toEqual({ type: 'normal', msg: 'a' })
        dialog.alertMd('# m')
        expect(alertStore.get()).toEqual({ type: 'markdown', msg: '# m' })
        dialog.alertToast('t')
        expect(alertStore.get()).toEqual({ type: 'toast', msg: 't' })
        dialog.alertWait('w')
        expect(alertStore.get()).toEqual({ type: 'wait', msg: 'w' })
        dialog.showHypaV2Alert()
        expect(alertStore.get()).toEqual({ type: 'hypaV2', msg: '' })
        dialog.alertRequestLogs()
        expect(alertStore.get()).toEqual({ type: 'requestlogs', msg: '' })
        dialog.alertClear()
        expect(alertStore.get()).toEqual({ type: 'none', msg: '' })
        dialog.setAlert({ type: 'progress', msg: 'p', submsg: '50' })
        expect(alertStore.get()).toEqual({ type: 'progress', msg: 'p', submsg: '50' })
    })

    it('처음 alertStore 는 {type:none, msg:n} 이다', () => {
        const { alertStore } = setup()
        expect(alertStore.get()).toEqual({ type: 'none', msg: 'n' })
    })

    it('alertRequestData 는 정보 스토어와 알림을 함께 채운다', () => {
        const { dialog, alertStore, stores } = setup()
        const info = { genInfo: { generationId: 'g1' }, idx: 4 } as any
        dialog.alertRequestData(info)
        expect(stores.alertGenerationInfoStore.get()).toBe(info)
        expect(alertStore.get()).toEqual({ type: 'requestdata', msg: 'g1' })
        dialog.alertRequestData({ genInfo: {}, idx: 0 } as any)
        expect(alertStore.get()).toEqual({ type: 'requestdata', msg: 'none' })
    })

    it('doingAlert 는 none·toast·wait 가 아니면 참이다', () => {
        const { dialog } = setup()
        const table: [string, boolean][] = [
            ['none', false], ['toast', false], ['wait', false],
            ['normal', true], ['error', true], ['ask', true], ['wait2', true], ['input', true], ['markdown', true],
        ]
        for (const [type, expected] of table) {
            dialog.setAlert({ type: type as any, msg: '' })
            expect(dialog.doingAlert(), type).toBe(expected)
        }
    })
})

describe('alertError', () => {
    it('문자열은 앞뒤 공백을 지운다', () => {
        const { dialog, alertStore, logger } = setup()
        dialog.alertError('  boom \n')
        expect(alertStore.get()).toEqual({ type: 'error', msg: 'boom', submsg: '', stackTrace: undefined })
        expect(logger.errors[0]).toEqual(['  boom \n'])
    })

    it('Error 는 message 와 stack 을 쓴다', () => {
        const { dialog, alertStore } = setup()
        const e = new Error('bad')
        dialog.alertError(e)
        expect(alertStore.get()).toEqual({ type: 'error', msg: 'bad', submsg: '', stackTrace: e.stack })
    })

    it('문자열이 아닌 값은 JSON 글자로 바꾼다', () => {
        const { dialog, alertStore } = setup()
        dialog.alertError({ a: 1 } as any)
        expect(alertStore.get().msg).toBe('{"a":1}')
        dialog.alertError(5 as any)
        expect(alertStore.get().msg).toBe('5')
    })

    it('JSON 으로 바꿀 수 없으면 `${값}` 을 쓴다', () => {
        const { dialog, alertStore } = setup()
        const o: any = {}
        o.self = o
        dialog.alertError(o)
        expect(alertStore.get().msg).toBe('[object Object]')
    })

    it("'{}' 는 무시한다", () => {
        const { dialog, alertStore } = setup()
        dialog.alertError({} as any)
        dialog.alertError(' {} ')
        expect(alertStore.get()).toEqual({ type: 'none', msg: 'n' })
    })

    it('JSON.stringify 가 undefined 를 주는 값은 원본처럼 TypeError 가 난다', () => {
        const { dialog } = setup()
        expect(() => dialog.alertError(undefined as any)).toThrow(TypeError)
    })

    it('네트워크 오류 글이면 설명을 붙인다', () => {
        const { dialog, alertStore } = setup()
        dialog.alertError('TypeError: Failed to fetch')
        expect(alertStore.get().submsg).toBe(en.errors.networkFetch)
        dialog.alertError('NetworkError when attempting to fetch resource.')
        expect(alertStore.get().submsg).toBe(en.errors.networkFetch)
    })

    it('usePlainFetch 이면 다른 설명을 붙인다', () => {
        const { dialog, alertStore } = setup(createFakeDb({ usePlainFetch: true }))
        dialog.alertError('Failed to fetch')
        expect(alertStore.get().submsg).toBe(en.errors.networkFetchPlain)
    })
})

describe('답을 기다리는 함수', () => {
    it('alertConfirm 은 yes 일 때만 참이다', async () => {
        const { dialog, alertStore, answer } = setup()
        const p = dialog.alertConfirm('sure?')
        expect(alertStore.get()).toEqual({ type: 'ask', msg: 'sure?' })
        answer('yes')
        expect(await p).toBe(true)
        const q = dialog.alertConfirm('sure?')
        answer('no')
        expect(await q).toBe(false)
    })

    it('alertPluginConfirm', async () => {
        const { dialog, alertStore, answer } = setup()
        const p = dialog.alertPluginConfirm('plug')
        expect(alertStore.get()).toEqual({ type: 'pluginconfirm', msg: 'plug' })
        answer('yes')
        expect(await p).toBe(true)
    })

    it('alertNormalWait·alertErrorWait 은 닫힐 때까지 기다린다', async () => {
        const { dialog, alertStore, answer, settle } = setup()
        let done = 0
        const p = dialog.alertNormalWait('n').then(() => done++)
        expect(alertStore.get()).toEqual({ type: 'normal', msg: 'n' })
        await settle()
        expect(done).toBe(0)
        answer('')
        await p
        expect(done).toBe(1)
        const q = dialog.alertErrorWait('e')
        expect(alertStore.get()).toEqual({ type: 'wait2', msg: 'e' })
        answer('')
        await q
    })

    it('alertInput 은 datalist 와 기본값을 채우고 넣은 글을 돌려준다', async () => {
        const { dialog, alertStore, answer } = setup()
        const p = dialog.alertInput('name?')
        expect(alertStore.get()).toEqual({ type: 'input', msg: 'name?', datalist: [], defaultValue: '' })
        answer('Bob')
        expect(await p).toBe('Bob')
        const q = dialog.alertInput('pick', [['a', 'b']], 'x')
        expect(alertStore.get()).toEqual({ type: 'input', msg: 'pick', datalist: [['a', 'b']], defaultValue: 'x' })
        answer('')
        expect(await q).toBe('')
    })

    it('alertSelect 는 항목을 || 로 잇는다', async () => {
        const { dialog, alertStore, answer } = setup()
        const p = dialog.alertSelect(['a', 'b', 'c'])
        expect(alertStore.get()).toEqual({ type: 'select', msg: 'a||b||c' })
        answer('1')
        expect(await p).toBe('1')
        const q = dialog.alertSelect(['a', 'b'], 'D')
        expect(alertStore.get()).toEqual({ type: 'select', msg: '__DISPLAY__D||a||b' })
        answer('0')
        expect(await q).toBe('0')
        const r = dialog.alertSelect([], '')
        expect(alertStore.get().msg).toBe('__DISPLAY__||')
        answer('')
        await r
    })

    it('alertAddCharacter·alertChatOptions·alertSelectChar·alertModuleSelect', async () => {
        const { dialog, alertStore, answer } = setup()
        const a = dialog.alertAddCharacter()
        expect(alertStore.get()).toEqual({ type: 'addchar', msg: en.addCharacter })
        answer('normal')
        expect(await a).toBe('normal')

        const c = dialog.alertChatOptions()
        expect(alertStore.get()).toEqual({ type: 'chatOptions', msg: en.chatOptions })
        answer('3')
        expect(await c).toBe(3)
        const c2 = dialog.alertChatOptions()
        answer('x')
        expect(await c2).toBeNaN()

        const s = dialog.alertSelectChar()
        expect(alertStore.get()).toEqual({ type: 'selectChar', msg: '' })
        answer('7')
        expect(await s).toBe('7')

        const m = dialog.alertModuleSelect()
        expect(alertStore.get()).toEqual({ type: 'selectModule', msg: '' })
        answer('m1')
        expect(await m).toBe('m1')
    })

    it('alertCardExport 는 JSON 을 풀어 돌려준다', async () => {
        const { dialog, alertStore, answer } = setup()
        const p = dialog.alertCardExport()
        expect(alertStore.get()).toEqual({ type: 'cardexport', msg: '', submsg: '' })
        answer('{"type":"png","type2":"v3"}')
        expect(await p).toEqual({ type: 'png', type2: 'v3' })
        const q = dialog.alertCardExport('char')
        expect(alertStore.get()).toEqual({ type: 'cardexport', msg: '', submsg: 'char' })
        answer('')
        await expect(q).rejects.toThrow(SyntaxError)
    })

    it('이미 none 이면 기다리지 않고 지금의 msg 를 읽는다', async () => {
        const { dialog, alertStore } = setup()
        // 처음 값 {none, 'n'} 에서는 알림을 띄우지 않았다면 즉시 끝난다
        await dialog.waitAlert()
        expect(alertStore.get().type).toBe('none')
    })
})

describe('alertTOS', () => {
    it('tos4 가 저장돼 있으면 묻지 않고 참이다', async () => {
        const { dialog, alertStore } = setup(undefined, { 'localStorage/tos4': 'true' })
        expect(await dialog.alertTOS()).toBe(true)
        expect(alertStore.get()).toEqual({ type: 'none', msg: 'n' })
    })

    it('yes 로 답하면 tos4 를 저장한다', async () => {
        const { dialog, blobStore, alertStore, answer, settle } = setup()
        const p = dialog.alertTOS()
        await settle()
        expect(alertStore.get()).toEqual({ type: 'tos', msg: 'tos' })
        answer('yes')
        expect(await p).toBe(true)
        expect(new TextDecoder().decode((await blobStore.get('localStorage/tos4'))!)).toBe('true')
    })

    it('아니라고 하면 거짓이고 저장하지 않는다', async () => {
        const { dialog, blobStore, answer, settle } = setup()
        const p = dialog.alertTOS()
        await settle()
        answer('no')
        expect(await p).toBe(false)
        expect(await blobStore.get('localStorage/tos4')).toBeNull()
    })

    it('tos2 에 동의한 적이 있고 2026-05-15 전이면 거절해도 참이다', async () => {
        const { dialog, clock, answer, settle } = setup(undefined, { 'localStorage/tos2': 'true' })
        clock.value = new Date('2026-05-14T00:00:00Z').getTime()
        const p = dialog.alertTOS()
        await settle()
        answer('no')
        expect(await p).toBe(true)
    })

    it('유예 기간이 지나면 tos2 만으로는 거짓이다', async () => {
        const { dialog, clock, answer, settle } = setup(undefined, { 'localStorage/tos2': 'true' })
        clock.value = new Date('2026-05-15T00:00:00Z').getTime()
        const p = dialog.alertTOS()
        await settle()
        answer('no')
        expect(await p).toBe(false)
    })

    it('미리 읽은 값이 준비된 뒤에는 alertTOS 를 부른 같은 동기 차례에 alertStore 가 tos 가 된다', async () => {
        const { dialog, alertStore, settle } = setup()
        await settle()
        void dialog.alertTOS()
        expect(alertStore.get()).toEqual({ type: 'tos', msg: 'tos' })
    })

    it('미리 읽은 tos4 가 참이면 참을 돌려주고 alertStore 는 그대로이다', async () => {
        const { dialog, alertStore, settle } = setup(undefined, { 'localStorage/tos4': 'true' })
        await settle()
        expect(await dialog.alertTOS()).toBe(true)
        expect(alertStore.get()).toEqual({ type: 'none', msg: 'n' })
    })

    it('준비되기 전에 부르면 준비를 기다린 뒤 같은 결과이다', async () => {
        const { dialog, alertStore } = setup(undefined, { 'localStorage/tos4': 'true' })
        expect(await dialog.alertTOS()).toBe(true)
        expect(alertStore.get()).toEqual({ type: 'none', msg: 'n' })
    })

    it('yes 로 답한 뒤에는 미리 읽은 값도 고쳐져 다시 묻지 않는다', async () => {
        const { dialog, alertStore, answer, settle } = setup()
        await settle()
        const p = dialog.alertTOS()
        answer('yes')
        expect(await p).toBe(true)
        expect(await dialog.alertTOS()).toBe(true)
        expect(alertStore.get().type).toBe('none')
    })

    it('TOS2_GRACE_END 는 원본의 2026-05-15 이다', () => {
        expect(TOS2_GRACE_END).toBe(new Date('2026-05-15').getTime())
    })
})

describe('겹친 알림', () => {
    it('알림 B 를 덮어 띄우면 보이는 것은 B 이고, 답은 둘 다에게 간다', async () => {
        const { dialog, alertStore, answer } = setup()
        const a = dialog.alertConfirm('A')
        const b = dialog.alertInput('B')
        expect(alertStore.get().type).toBe('input')
        answer('yes')
        // A 는 B 에 한 답 'yes' 를 받는다. B 도 같은 답을 받는다.
        expect(await a).toBe(true)
        expect(await b).toBe('yes')
    })

    it('toast 를 띄워도 기다리던 묻는 창의 기다림은 계속된다', async () => {
        const { dialog, alertStore, answer, settle } = setup()
        let result: boolean | null = null
        const p = dialog.alertConfirm('A').then((v) => { result = v })
        dialog.alertToast('잠깐')
        expect(alertStore.get()).toEqual({ type: 'toast', msg: '잠깐' })
        expect(dialog.doingAlert()).toBe(false)
        await settle()
        expect(result).toBeNull()
        answer('yes')
        await p
        expect(result).toBe(true)
    })

    it('앞 호출이 끝난 뒤 곧바로 새 알림을 띄우면 뒤 호출은 계속 기다린다', async () => {
        const { dialog, alertStore, answer, settle } = setup()
        const log: string[] = []
        const first = (async () => {
            const r = await dialog.alertConfirm('1')
            log.push(`first:${r}`)
            dialog.alertNormal('after')
        })()
        let secondDone = false
        const second = dialog.alertConfirm('2').then((v) => { secondDone = true; log.push(`second:${v}`) })
        answer('yes')
        await first
        await settle()
        expect(log).toEqual(['first:true'])
        expect(secondDone).toBe(false)
        expect(alertStore.get()).toEqual({ type: 'normal', msg: 'after' })
        // 새 알림에 답하면 뒤 호출도 끝난다(그 답을 받는다)
        answer('no')
        await second
        expect(log).toEqual(['first:true', 'second:false'])
    })

    it('기다리는 호출 수를 센다', async () => {
        const { dialog, answer } = setup()
        expect(dialog.pendingWaits()).toBe(0)
        const a = dialog.alertConfirm('A')
        const b = dialog.alertConfirm('B')
        expect(dialog.pendingWaits()).toBe(2)
        answer('yes')
        await Promise.all([a, b])
        expect(dialog.pendingWaits()).toBe(0)
    })

    it('alertClear 는 기다리는 호출을 모두 끝낸다', async () => {
        const { dialog } = setup()
        const a = dialog.alertConfirm('A')
        const b = dialog.alertSelectChar()
        dialog.alertClear()
        expect(await a).toBe(false)
        expect(await b).toBe('')
    })
})

// 알림 번호 규칙(세션이 매긴다): (가) alertStore 의 종류가 바로 앞 값과 다른 'none' 이 아닌 종류로 바뀔 때,
// (나) UserDialog 가 'wait'·'progress'·'none' 이 아닌 새 알림을 띄울 때(같은 종류여도). 근거: 원본 alert.ts 의 알림 함수는 같은 종류가 떠 있어도 새 알림으로 덮어쓴다.
describe('알림 번호', () => {
    it('none 에서 normal 로 바뀌면 올린다', () => {
        const { dialog, session } = setup()
        const before = session.alertNumber()
        dialog.alertNormal('a')
        expect(session.alertNumber()).toBeGreaterThan(before)
    })

    it('normal 을 연달아 두 번 alertNormal 하면 두 번 올린다(번호가 달라진다)', () => {
        const { dialog, session } = setup()
        dialog.alertNormal('a')
        const first = session.alertNumber()
        dialog.alertNormal('b')
        const second = session.alertNumber()
        expect(second).toBeGreaterThan(first)
        expect(session.alertNumber()).toBe(second)
        // 모든 종류의 같은 종류 연속 알림도 그렇다
        dialog.alertError('e1')
        const e1 = session.alertNumber()
        dialog.alertError('e2')
        expect(session.alertNumber()).toBeGreaterThan(e1)
    })

    it('같은 종류로 글만 바꾸는 직접 set 은 올리지 않는다', () => {
        const { alertStore, session } = setup()
        alertStore.set({ type: 'normal', msg: 'a' })
        const n = session.alertNumber()
        expect(n).toBeGreaterThan(0)
        alertStore.set({ type: 'normal', msg: 'b' })
        alertStore.set({ type: 'normal', msg: '' })
        expect(session.alertNumber()).toBe(n)
    })

    it('alertWait 를 글을 바꿔 세 번 불러도 처음 한 번(none 에서 wait 로 종류가 바뀔 때)만 올린다', () => {
        const { dialog, session } = setup()
        const before = session.alertNumber()
        dialog.alertWait('Loading... (Adding Assets 0 / 3)')
        const first = session.alertNumber()
        expect(first).toBe(before + 1)
        dialog.alertWait('Loading... (Adding Assets 1 / 3)')
        dialog.alertWait('Loading... (Adding Assets 2 / 3)')
        expect(session.alertNumber()).toBe(first)
    })

    it('progress 진행 글도 setAlert 로 여러 번 바꿔도 처음 한 번만 올린다', () => {
        const { dialog, session } = setup()
        dialog.setAlert({ type: 'progress', msg: 'p', submsg: '10' })
        const first = session.alertNumber()
        dialog.setAlert({ type: 'progress', msg: 'p', submsg: '20' })
        dialog.setAlert({ type: 'progress', msg: 'p', submsg: '30' })
        expect(session.alertNumber()).toBe(first)
    })

    it('alertClear 는 올리지 않고, 비운 뒤 다시 띄운 알림은 올린다', () => {
        const { dialog, session } = setup()
        dialog.alertNormal('a')
        const n = session.alertNumber()
        dialog.alertClear()
        expect(session.alertNumber()).toBe(n)
        dialog.alertNormal('b')
        expect(session.alertNumber()).toBeGreaterThan(n)
    })

    it('wait 가 떠 있는 중에 새 알림을 띄우면 종류가 바뀐 것과 새 알림 둘 다로 올라 번호가 달라진다', () => {
        const { dialog, session } = setup()
        dialog.alertWait('w')
        const waitNumber = session.alertNumber()
        dialog.alertNormal('done')
        expect(session.alertNumber()).toBeGreaterThan(waitNumber)
    })
})
