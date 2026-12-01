// 기대값은 원본 SliderInput.svelte 의 계산(111-144행)을 손으로 따라가 구했다.
import { describe, expect, it } from 'vitest'
import { setupGuiActions } from './guiActions.testkit'
import { SLIDER_INPUT_ACTION } from './SliderInputActions'

const base = (extra: Record<string, unknown> = {}) => ({ bind: { name: 'test/Parent.svelte#bind' }, min: 0, max: 10, step: 2, value: 4, ...extra })
const key = (k: string) => ({ value: null, fields: { key: k } })

describe('SliderInput key 동작(handleKeydown)', () => {
    it('방향키는 step 만큼, Home·End 는 끝으로', async () => {
        const t = setupGuiActions()
        const expected: [string, number][] = [['ArrowRight', 6], ['ArrowUp', 6], ['ArrowLeft', 2], ['ArrowDown', 2], ['Home', 0], ['End', 10]]
        for (const [k] of expected) {
            await t.run(SLIDER_INPUT_ACTION.key, base(), key(k))
        }
        expect(t.events.map((e) => e.input)).toEqual(expected.map(([, v]) => v))
    })

    it('범위 밖으로는 나가지 않는다', async () => {
        const t = setupGuiActions()
        await t.run(SLIDER_INPUT_ACTION.key, base({ value: 10 }), key('ArrowRight'))
        await t.run(SLIDER_INPUT_ACTION.key, base({ value: 0 }), key('ArrowLeft'))
        await t.run(SLIDER_INPUT_ACTION.key, base({ value: 9, step: 5 }), key('ArrowRight'))
        expect(t.events.map((e) => e.input)).toEqual([10, 0, 10])
    })

    it('끈 값(-1000)과 값 없음(undefined)에서는 min 에서 시작한다', async () => {
        const t = setupGuiActions()
        await t.run(SLIDER_INPUT_ACTION.key, base({ value: -1000, min: 1 }), key('ArrowRight'))
        const { value: _omit, ...noValue } = base({ min: 3 })
        await t.run(SLIDER_INPUT_ACTION.key, noValue, key('ArrowLeft'))
        expect(t.events.map((e) => e.input)).toEqual([3, 3])
    })

    it('null 값은 계산에서 0 이다(원본의 null - step)', async () => {
        const t = setupGuiActions()
        await t.run(SLIDER_INPUT_ACTION.key, base({ value: null, min: -10 }), key('ArrowRight'))
        expect(t.events.map((e) => e.input)).toEqual([2])
    })

    it('모르는 키는 아무것도 하지 않는다(원본의 default: return)', async () => {
        const t = setupGuiActions()
        await t.run(SLIDER_INPUT_ACTION.key, base(), key('a'))
        await t.run(SLIDER_INPUT_ACTION.key, base(), key('Enter'))
        expect(t.events).toEqual([])
    })

    it('min 이나 max 가 없어 NaN 이 되는 값은 부모에 넘기지 않는다', async () => {
        const t = setupGuiActions()
        const { min: _min, ...noMin } = base()
        await t.run(SLIDER_INPUT_ACTION.key, noMin, key('ArrowRight'))
        expect(t.events).toEqual([])
    })

    it('입력 모양이 틀리면 거절한다', () => {
        const t = setupGuiActions()
        expect(t.start(SLIDER_INPUT_ACTION.key, base(), 'ArrowRight')).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(t.start(SLIDER_INPUT_ACTION.key, { bind: null, min: 0, max: 1, value: 0 }, key('Home'))).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})

// 슬라이더 요소(left 100, width 200)에서 clientX 로 누른 입력. 브라우저가 data-fields="clientX", data-measure="self" 로 보내는 모양이다.
function pointer(clientX: number, rect: { left: number, width: number } = { left: 100, width: 200 }): unknown {
    const self = {
        clientWidth: rect.width, clientHeight: 32, scrollWidth: rect.width, scrollHeight: 32, scrollTop: 0, scrollLeft: 0,
        offsetWidth: rect.width, offsetHeight: 32, offsetTop: 0, offsetLeft: rect.left,
        left: rect.left, top: 0, right: rect.left + rect.width, bottom: 32, width: rect.width, height: 32,
    }
    return { value: null, fields: { clientX }, measures: { self } }
}

describe('SliderInput pointer 동작(changeValue)', () => {
    it('가로 위치를 값으로 바꿔 step 에 맞추고 범위에 가둔다', async () => {
        const t = setupGuiActions()
        // min 0 max 10 step 2, left 100 width 200: 비율 0.3 → 3 → 4, 0.5 → 5 → 6, 0.04 → 0.4 → 0, 1.2 → 12 → 10, -0.2 → -2 → 0
        for (const ratio of [0.3, 0.5, 0.04, 1.2, -0.2, 0, 1]) {
            await t.run(SLIDER_INPUT_ACTION.pointer, base(), pointer(100 + ratio * 200))
        }
        expect(t.events.map((e) => e.input)).toEqual([4, 6, 0, 10, 0, 0, 10])
    })

    it('min 이 0 이 아닐 때와 소수 step', async () => {
        const t = setupGuiActions()
        // min -5 max 5 step 0.5: 비율 0.25 → 2.5 + -5 = -2.5
        await t.run(SLIDER_INPUT_ACTION.pointer, base({ min: -5, max: 5, step: 0.5 }), pointer(150))
        expect(t.events.map((e) => e.input)).toEqual([-2.5])
    })

    it('너비가 0 이라 값이 정해지지 않으면 아무것도 하지 않는다', async () => {
        const t = setupGuiActions()
        await t.run(SLIDER_INPUT_ACTION.pointer, base(), pointer(100, { left: 100, width: 0 }))
        expect(t.events).toEqual([])
    })

    it('입력 모양이 틀리면 거절한다', () => {
        const t = setupGuiActions()
        expect(t.start(SLIDER_INPUT_ACTION.pointer, base(), 0.5)).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(t.start(SLIDER_INPUT_ACTION.pointer, base(), { value: null, fields: { clientX: 150 } })).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(t.start(SLIDER_INPUT_ACTION.pointer, base(), { value: null, fields: { clientX: '150' }, measures: {} })).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})

describe('SliderInput toggle 동작(끌 수 있게 하는 체크 칸)', () => {
    it('onchange 를 먼저 부르고 켜면 min, 끄면 -1000 을 bind 에 준다', async () => {
        const t = setupGuiActions()
        const args = { bind: t.ref('bind'), onchange: t.ref('onchange'), min: 3 }
        await t.run(SLIDER_INPUT_ACTION.toggle, args, true)
        await t.run(SLIDER_INPUT_ACTION.toggle, args, false)
        expect(t.events).toEqual([
            { name: 'onchange', input: null }, { name: 'bind', input: 3 },
            { name: 'onchange', input: null }, { name: 'bind', input: -1000 },
        ])
    })

    it('onchange 가 없어도 된다. min 이 없으면 값 없음(null)이다', async () => {
        const t = setupGuiActions()
        await t.run(SLIDER_INPUT_ACTION.toggle, { bind: t.ref('bind'), onchange: null }, true)
        expect(t.events).toEqual([{ name: 'bind', input: null }])
    })
})
