import { describe, expect, it } from 'vitest'
import { createTestView } from '../../core/view.testkit'
import { OptionalInput } from './OptionalInput'

// 기대 HTML 은 원본 OptionalInput.svelte(23-55행)를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiGuiBasic.test.ts.
describe('OptionalInput', () => {
    const bind = { name: 'a/B.svelte#set' }

    it('값이 없으면 체크가 꺼지고 비활성 글 칸이 "Using default" 를 보여 준다', async () => {
        const { ctx } = createTestView()
        for (const value of [null, undefined]) {
            const got = (await OptionalInput({ value, bind }, ctx)).html
            expect(got).not.toContain(' checked=""')
            expect(got).toContain('type="text"')
            expect(got).toContain(' value="Using default" disabled=""')
            expect(got).toContain('flex-1')
        }
    })

    it('글이면 글 칸, 숫자이면 숫자 칸, 불리언이면 True·False 단추', async () => {
        const { ctx } = createTestView()
        const text = (await OptionalInput({ value: 'abc', bind }, ctx)).html
        expect(text).toContain(' checked=""')
        expect(text).toContain('type="text"')
        expect(text).toContain(' value="abc"')
        expect(text).toContain(' data-act-input="a/B.svelte#set"')
        const num = (await OptionalInput({ value: 12, bind }, ctx)).html
        expect(num).toContain('type="number"')
        expect(num).toContain(' data-act-input="lib/UI/GUI/NumberInput.svelte#input"')
        const bool = (await OptionalInput({ value: true, bind }, ctx)).html
        expect(bool).toContain('<button class="px-2 py-2 border border-darkborderc flex-1" data-act="lib/UI/GUI/OptionalInput.svelte#valToggle"')
        expect(bool).toContain('>True</button>')
        expect(bool).toContain('flex-1 text-textcolor2" data-act=')
    })

    it('True·False 단추는 값에 따라 흐린 쪽이 다르다. 빈 글과 0 과 false 도 값이다', async () => {
        const { ctx } = createTestView()
        const t = (await OptionalInput({ value: true, bind }, ctx)).html
        const f = (await OptionalInput({ value: false, bind }, ctx)).html
        expect(t.match(/text-textcolor2/g)?.length).toBe(1)
        expect(f.match(/text-textcolor2/g)?.length).toBe(1)
        expect(t.indexOf('text-textcolor2')).toBeGreaterThan(t.indexOf('>True<'))
        expect(f.indexOf('text-textcolor2')).toBeLessThan(f.indexOf('>False<'))
        for (const value of ['', 0, false]) {
            expect((await OptionalInput({ value, bind }, ctx)).html).toContain(' checked=""')
        }
    })

    it('marginBottom', async () => {
        const { ctx } = createTestView()
        expect((await OptionalInput({ value: null, marginBottom: true }, ctx)).html.startsWith('<div class="flex items-center justify-center mb-4">')).toBe(true)
    })

    it('체크 칸은 값이 있는지·모드를 인자로 실은 toggleNull 동작을 단다', async () => {
        const { ctx } = createTestView()
        const got = (await OptionalInput({ value: null, bind, numberMode: true }, ctx)).html
        expect(got).toContain('lib/UI/GUI/OptionalInput.svelte#toggleNull')
        expect(got).toContain('&quot;numberMode&quot;:true,&quot;boolMode&quot;:false,&quot;isNull&quot;:true')
    })
})
