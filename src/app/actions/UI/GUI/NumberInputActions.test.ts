import { describe, expect, it } from 'vitest'
import { setupGuiActions } from './guiActions.testkit'
import { NUMBER_INPUT_ACTION } from './NumberInputActions'

describe('NumberInput input 동작(bind:value)', () => {
    it('글을 숫자로 바꿔 부모의 bind 에 준다', async () => {
        const t = setupGuiActions()
        for (const text of ['7', '12.5', '-3', '0', '1e3']) {
            await t.run(NUMBER_INPUT_ACTION.input, { bind: t.ref('bind') }, text)
        }
        expect(t.events.map((e) => e.input)).toEqual([7, 12.5, -3, 0, 1000])
    })

    it('빈 글은 null 이다(svelte 의 숫자 칸 바인딩)', async () => {
        const t = setupGuiActions()
        await t.run(NUMBER_INPUT_ACTION.input, { bind: t.ref('bind') }, '')
        expect(t.events).toEqual([{ name: 'bind', input: null }])
    })

    it('숫자가 될 수 없는 글은 부모에 넘기지 않는다', async () => {
        const t = setupGuiActions()
        await t.run(NUMBER_INPUT_ACTION.input, { bind: t.ref('bind') }, 'abc')
        expect(t.events).toEqual([])
    })

    it('글이 아닌 입력은 거절한다', () => {
        const t = setupGuiActions()
        expect(t.start(NUMBER_INPUT_ACTION.input, { bind: null }, 5)).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})

describe('NumberInput change 동작(onChange)', () => {
    it('칸의 글을 그대로 onChange 에 준다(원본의 e.currentTarget.value)', async () => {
        const t = setupGuiActions()
        await t.run(NUMBER_INPUT_ACTION.change, { onChange: t.ref('onChange') }, '12')
        await t.run(NUMBER_INPUT_ACTION.change, { onChange: t.ref('onChange') }, '')
        expect(t.events).toEqual([{ name: 'onChange', input: '12' }, { name: 'onChange', input: '' }])
    })

    it('onChange 가 없으면 아무것도 하지 않는다', async () => {
        const t = setupGuiActions()
        await t.run(NUMBER_INPUT_ACTION.change, { onChange: null }, '1')
        expect(t.events).toEqual([])
    })
})
