import { describe, expect, it } from 'vitest'
import { COLOR_INPUT_ACTION } from './ColorInputActions'
import { setupGuiActions } from './guiActions.testkit'

describe('ColorInput input 동작', () => {
    it('bind 를 새 색으로 먼저, 이어서 oninput 을 입력 없이 부른다(원본 ColorInput.svelte:24-28, 33-37)', async () => {
        const t = setupGuiActions()
        await t.run(COLOR_INPUT_ACTION.input, { bind: t.ref('bind'), oninput: t.ref('onInput'), alpha: null }, '#a1b2c3')
        expect(t.events).toEqual([{ name: 'bind', input: '#a1b2c3' }, { name: 'onInput', input: null }])
    })

    it('원래 값의 투명도가 있으면 새 색 뒤에 그대로 붙여 준다', async () => {
        const t = setupGuiActions()
        await t.run(COLOR_INPUT_ACTION.input, { bind: t.ref('bind'), oninput: null, alpha: 'cc' }, '#a1b2c3')
        expect(t.events).toEqual([{ name: 'bind', input: '#a1b2c3cc' }])
    })

    it('bind 나 oninput 이 없으면 있는 것만 부른다', async () => {
        const t = setupGuiActions()
        await t.run(COLOR_INPUT_ACTION.input, { oninput: t.ref('onInput') }, '#000000')
        expect(t.events).toEqual([{ name: 'onInput', input: null }])
    })

    it('# 과 16진수 6자리가 아닌 입력은 거절한다', async () => {
        const t = setupGuiActions()
        const args = { bind: null, oninput: null, alpha: null }
        for (const bad of ['#abc', '#a1b2c3cc', 'a1b2c3', '#gggggg', 'red', '', ' #a1b2c3']) {
            expect(t.start(COLOR_INPUT_ACTION.input, args, bad)).toEqual({ status: 'rejected', reason: 'invalid_input' })
        }
        expect(t.start(COLOR_INPUT_ACTION.input, args, null)).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(t.events).toEqual([])
    })

    it('clear 는 bind 를 null 로 먼저, 이어서 oninput 을 null 로 부른다', async () => {
        const t = setupGuiActions()
        await t.run(COLOR_INPUT_ACTION.clear, { bind: t.ref('bind'), oninput: t.ref('onInput') }, null)
        expect(t.events).toEqual([{ name: 'bind', input: null }, { name: 'onInput', input: null }])
    })

    it('clear 의 인자 모양이 틀리면 거절한다', async () => {
        const t = setupGuiActions()
        expect(t.start(COLOR_INPUT_ACTION.clear, 'x', null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.start(COLOR_INPUT_ACTION.clear, { bind: { name: 3 } }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.events).toEqual([])
    })

    it('모양이 틀린 인자는 거절한다', async () => {
        const t = setupGuiActions()
        expect(t.start(COLOR_INPUT_ACTION.input, 'x', '#000000')).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.start(COLOR_INPUT_ACTION.input, { alpha: 'zz' }, '#000000')).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.start(COLOR_INPUT_ACTION.input, { alpha: 5 }, '#000000')).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.start(COLOR_INPUT_ACTION.input, { bind: { name: 3 } }, '#000000')).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})
