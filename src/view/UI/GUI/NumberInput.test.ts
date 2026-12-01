import { describe, expect, it } from 'vitest'
import { createTestView } from '../../core/view.testkit'
import { NumberInput } from './NumberInput'

// 기대 HTML 은 원본 NumberInput.svelte(1-25행)를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiGuiBasic.test.ts.
describe('NumberInput', () => {
    it('기본: sm, 숫자 칸', async () => {
        const { ctx } = createTestView()
        const got = (await NumberInput({ value: 3 }, ctx)).html
        expect(got).toBe('<input class="border border-darkborderc focus:border-borderc rounded-md shadow-xs bg-transparent numinput focus:ring-borderc focus:ring-2 focus:outline-hidden transition-colors duration-200 svelte-3d7er text-sm text-textcolor px-2 py-1" type="number" value="3">')
    })

    it('size 마다 글자 크기와 padding', async () => {
        const { ctx } = createTestView()
        const md = (await NumberInput({ size: 'md', value: 1 }, ctx)).html
        expect(md).toContain('text-md text-textcolor px-4 py-2')
        const lg = (await NumberInput({ size: 'lg', value: 1 }, ctx)).html
        expect(lg).toContain('text-lg text-textcolor px-6 py-3')
        const none = (await NumberInput({ size: 'lg', padding: false, value: 1 }, ctx)).html
        expect(none).not.toContain('px-6')
    })

    it('min, max, id, placeholder, disabled, 여백과 크기 class', async () => {
        const { ctx } = createTestView()
        const got = (await NumberInput({ value: 7, min: 1, max: 10, id: 'n"1', placeholder: 'Amount', disabled: true, marginBottom: true, fullwidth: true, fullh: true, className: 'flex-1' }, ctx)).html
        expect(got).toContain(' min="1" max="10" id="n&quot;1" disabled="" value="7" placeholder="Amount"')
        expect(got).toContain('duration-200 flex-1 svelte-3d7er text-sm text-textcolor2 px-2 py-1 mb-4 w-full h-full"')
    })

    it('값이 없으면 value 속성이 없다. 0 은 있다', async () => {
        const { ctx } = createTestView()
        expect((await NumberInput({}, ctx)).html).not.toContain('value=')
        expect((await NumberInput({ value: 0 }, ctx)).html).toContain(' value="0"')
    })

    it('bind 는 input, onChange 는 change 이벤트에 칸의 값을 실어 보낸다', async () => {
        const { ctx } = createTestView()
        const got = (await NumberInput({ value: 1, bind: { name: 'a/B.svelte#set' }, onChange: { name: 'a/B.svelte#done' } }, ctx)).html
        expect(got).toContain(' data-act-input="lib/UI/GUI/NumberInput.svelte#input"')
        expect(got).toContain(' data-val-input="self"')
        expect(got).toContain(' data-act-change="lib/UI/GUI/NumberInput.svelte#change"')
        expect(got).toContain(' data-val-change="self"')
        expect(got).toContain('data-args-input="{&quot;bind&quot;:{&quot;name&quot;:&quot;a/B.svelte#set&quot;}}"')
    })

    it('콜백이 없으면 동작 표시가 없다', async () => {
        const { ctx } = createTestView()
        expect((await NumberInput({ value: 1 }, ctx)).html).not.toContain('data-act')
    })
})
