import { describe, expect, it } from 'vitest'
import { createTestView } from '../../core/view.testkit'
import { SliderInput } from './SliderInput'

// 기대값은 원본 SliderInput.svelte(12-71, 106-109행)를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiGuiSelect.test.ts.
describe('SliderInput', () => {
    it('aria 값, 글자, 채움 비율', async () => {
        const { ctx } = createTestView()
        const got = (await SliderInput({ min: 0, max: 10, value: 4 }, ctx)).html
        expect(got).toContain('role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="10" aria-valuenow="4" aria-valuetext="4"')
        expect(got).toContain('style="background: linear-gradient(to right, var(--risu-theme-darkbutton) 0%, var(--risu-theme-darkbutton) 40%, var(--risu-theme-darkbg) 40%, var(--risu-theme-darkbg) 100%);"')
        expect(got).toContain('<span class="absolute top-0 left-4 h-8 rounded-full items-center justify-center flex text-textcolor text-sm">4</span>')
    })

    it('글자는 (value * multiple).toFixed(fixed)', async () => {
        const { ctx } = createTestView()
        const got = (await SliderInput({ min: 0, max: 1, value: 0.25, step: 0.05, fixed: 2, multiple: 100 }, ctx)).html
        expect(got).toContain('aria-valuenow="0.25" aria-valuetext="25.00"')
        expect(got).toContain('>25.00</span>')
        expect(got).toContain('darkbutton) 25%')
    })

    it('끈 값(-1000)과 값 없음은 min 자리에 놓고 Disabled 라고 쓴다', async () => {
        const { ctx } = createTestView()
        for (const value of [-1000, undefined]) {
            const got = (await SliderInput({ min: 2, max: 10, value }, ctx)).html
            expect(got).toContain('aria-valuenow="2" aria-valuetext="Disabled"')
            expect(got).toContain('darkbutton) 0%')
            expect(got).toContain('>Disabled</span>')
        }
    })

    it('customText 가 있으면 그 글(빈 글도)', async () => {
        const { ctx } = createTestView()
        expect((await SliderInput({ min: 0, max: 10, value: 5, customText: 'A <b>' }, ctx)).html).toContain('aria-valuetext="A &lt;b&gt;"')
        expect((await SliderInput({ min: 0, max: 10, value: 5, customText: '' }, ctx)).html).toContain('aria-valuetext=""')
    })

    it('marginBottom, disableable 이면 왼쪽에 체크 칸과 rounded-l-none', async () => {
        const { ctx } = createTestView()
        const plain = (await SliderInput({ min: 0, max: 10, value: 5, marginBottom: true }, ctx)).html
        expect(plain.startsWith('<div class="w-full flex mb-4">')).toBe(true)
        expect(plain).not.toContain('checkbox')
        const withCheck = (await SliderInput({ min: 0, max: 10, value: 5, disableable: true, bind: { name: 'a/B.svelte#set' }, onchange: { name: 'a/B.svelte#c' } }, ctx)).html
        expect(withCheck).toContain('<div class="relative h-8 border-darkborderc border rounded-full cursor-pointer rounded-r-none border-r-0 flex justify-center items-center pl-2">')
        expect(withCheck).toContain('type="checkbox"')
        expect(withCheck).toContain(' checked=""')
        expect(withCheck).toContain('rounded-full cursor-pointer rounded-l-none')
        // 체크 칸은 슬라이더의 toggle 동작을 onChange 로 쓴다(bind 는 CheckInput 에 주지 않는다)
        expect(withCheck).toContain('data-act-change="lib/UI/GUI/CheckInput.svelte#change"')
        expect(withCheck).toContain('lib/UI/GUI/SliderInput.svelte#toggle')
    })

    it('끈 값이면 체크 칸이 꺼져 있다', async () => {
        const { ctx } = createTestView()
        const got = (await SliderInput({ min: 0, max: 10, value: -1000, disableable: true }, ctx)).html
        expect(got).not.toContain(' checked=""')
    })

    it('bind 가 있으면 방향키·Home·End 의 keydown 만 보낸다(prevent 는 그 키일 때만)', async () => {
        const { ctx } = createTestView()
        const got = (await SliderInput({ min: 0, max: 10, value: 4, step: 2, bind: { name: 'a/B.svelte#set' } }, ctx)).html
        expect(got).toContain(' data-act-keydown="lib/UI/GUI/SliderInput.svelte#key"')
        expect(got).toContain(' data-fields-keydown="key"')
        expect(got).toContain(' data-key-keydown="ArrowLeft,ArrowDown,ArrowRight,ArrowUp,Home,End"')
        expect(got).toContain(' data-prevent-keydown')
        expect(got).toContain('data-args-keydown="{&quot;bind&quot;:{&quot;name&quot;:&quot;a/B.svelte#set&quot;},&quot;min&quot;:0,&quot;max&quot;:10,&quot;step&quot;:2,&quot;value&quot;:4}"')
    })

    it('값 없음은 인자에서 키가 빠진다', async () => {
        const { ctx } = createTestView()
        const got = (await SliderInput({ min: 0, max: 10, bind: { name: 'a/B.svelte#set' } }, ctx)).html
        expect(got).not.toContain('value&quot;')
    })

    it('bind 가 있으면 누르거나(pointerdown) 누른 채 움직일 때(pointermove, 왼쪽 단추) clientX 와 슬라이더의 위치·너비를 보낸다', async () => {
        const { ctx } = createTestView()
        const got = (await SliderInput({ min: 0, max: 10, value: 4, step: 2, bind: { name: 'a/B.svelte#set' } }, ctx)).html
        const args = 'data-args-pointerdown="{&quot;bind&quot;:{&quot;name&quot;:&quot;a/B.svelte#set&quot;},&quot;min&quot;:0,&quot;max&quot;:10,&quot;step&quot;:2,&quot;value&quot;:4}"'
        expect(got).toContain(' data-act-pointerdown="lib/UI/GUI/SliderInput.svelte#pointer"')
        expect(got).toContain(args)
        expect(got).toContain(' data-fields-pointerdown="clientX" data-measure-pointerdown="self"')
        expect(got).toContain(' data-act-pointermove="lib/UI/GUI/SliderInput.svelte#pointer"')
        expect(got).toContain(args.replace('pointerdown', 'pointermove'))
        expect(got).toContain(' data-fields-pointermove="clientX" data-measure-pointermove="self" data-buttons-pointermove="1"')
        expect(got).not.toContain('data-buttons-pointerdown')
    })

    it('bind 가 없으면 끌어도 보내지 않는다', async () => {
        const { ctx } = createTestView()
        expect((await SliderInput({ min: 0, max: 10, value: 4 }, ctx)).html).not.toContain('data-act-pointer')
    })

    it('bind 가 없으면 동작은 보내지 않고 그 키의 prevent 만 단다(원본 SliderInput.svelte:142)', async () => {
        const { ctx } = createTestView()
        const got = (await SliderInput({ min: 0, max: 10, value: 1 }, ctx)).html
        expect(got).not.toContain('data-act')
        expect(got).toContain(' data-key-keydown="ArrowLeft,ArrowDown,ArrowRight,ArrowUp,Home,End"')
        expect(got).toContain(' data-prevent-keydown')
    })

    it('min, max 가 없으면 원본처럼 NaN 이 그대로 나온다', async () => {
        const { ctx } = createTestView()
        const got = (await SliderInput({ value: 1 }, ctx)).html
        expect(got).toContain('darkbutton) NaN%')
        expect(got).not.toContain('aria-valuemin')
    })
})
