import { describe, expect, it } from 'vitest'
import { createTestView } from '../../core/view.testkit'
import { ColorInput } from './ColorInput'

// 기대 HTML 은 원본 ColorInput.svelte(32-39행)의 바깥 껍데기와 AGENTS.md 의 결정(<input type="color">)에서 구했다.
describe('ColorInput', () => {
    it('껍데기는 원본의 div.cl.rounded-full.bg-white 이고 안쪽은 기본 색 고르기이다', async () => {
        const { ctx } = createTestView()
        expect((await ColorInput({ value: '#8BE9FD' }, ctx)).html).toBe('<div class="cl rounded-full bg-white svelte-i7va47"><input type="color" value="#8be9fd"></div>')
    })

    it('값의 모양마다 칸에 보이는 색', async () => {
        const { ctx } = createTestView()
        const shown = async (value: string | null | undefined) => (await ColorInput({ value }, ctx)).html.match(/value="([^"]*)"/)?.[1]
        expect(await shown('#abc')).toBe('#aabbcc')
        expect(await shown('#abcd')).toBe('#aabbcc')
        expect(await shown('#112233ff')).toBe('#112233')
        expect(await shown('red')).toBe('#000000')
        expect(await shown('')).toBe('#000000')
        expect(await shown(null)).toBe('#000000')
        expect(await shown(undefined)).toBe('#000000')
        expect(await shown('#12345')).toBe('#000000')
    })

    it('bind 나 oninput 이 있으면 input 이벤트에 칸의 값을 실어 보낸다', async () => {
        const { ctx } = createTestView()
        const got = (await ColorInput({ value: '#112233', bind: { name: 'a/B.svelte#set', args: { id: 1 } }, oninput: { name: 'a/B.svelte#done' } }, ctx)).html
        expect(got).toContain(' data-act-input="lib/UI/GUI/ColorInput.svelte#input"')
        expect(got).toContain(' data-val-input="self"')
        expect(got).toContain('&quot;bind&quot;:{&quot;name&quot;:&quot;a/B.svelte#set&quot;,&quot;args&quot;:{&quot;id&quot;:1}}')
        expect(got).toContain('&quot;alpha&quot;:null')
    })

    it('투명도가 붙은 값은 그 두 자리를 인자로 싣는다', async () => {
        const { ctx } = createTestView()
        const bind = { name: 'a/B.svelte#set' }
        expect((await ColorInput({ value: '#112233cc', bind }, ctx)).html).toContain('&quot;alpha&quot;:&quot;cc&quot;')
        expect((await ColorInput({ value: '#1234', bind }, ctx)).html).toContain('&quot;alpha&quot;:&quot;44&quot;')
    })

    it('nullable 이 거짓이면 비우는 단추가 없다', async () => {
        const { ctx } = createTestView()
        const html = (await ColorInput({ value: '#112233', nullable: false, bind: { name: 'a/B.svelte#set' } }, ctx)).html
        expect(html).not.toContain('<button')
        expect((await ColorInput({ value: '#112233', bind: { name: 'a/B.svelte#set' } }, ctx)).html).not.toContain('<button')
    })

    it('nullable 이 참이면 input 다음에 비우는 단추가 있다', async () => {
        const { ctx } = createTestView()
        const html = (await ColorInput({ value: '#112233', nullable: true, bind: { name: 'a/B.svelte#set' } }, ctx)).html
        const inputAt = html.indexOf('<input')
        const buttonAt = html.indexOf('<button type="button"')
        expect(inputAt).toBeGreaterThan(-1)
        expect(buttonAt).toBeGreaterThan(inputAt)
        const button = html.slice(buttonAt, html.indexOf('</button>') + 9)
        expect(button).not.toContain('disabled')
        expect(button).toContain('data-act="lib/UI/GUI/ColorInput.svelte#clear"')
        expect(button).toContain('lucide-x')
        expect(button).toContain('<svg')
        expect(html.endsWith('</button></div>')).toBe(true)
    })

    it('값이 null 이면 nullColor 를 보이고 단추는 disabled 이다', async () => {
        const { ctx } = createTestView()
        const html = (await ColorInput({ value: null, nullable: true, nullColor: '#8BE9FD', bind: { name: 'a/B.svelte#set' } }, ctx)).html
        expect(html).toContain('<input type="color" value="#8be9fd"')
        expect(html).toContain('<button type="button" disabled')
    })

    it('값이 null 이고 nullColor 가 없거나 모양이 틀리면 #000000', async () => {
        const { ctx } = createTestView()
        const shown = async (nullColor?: string) => (await ColorInput({ value: null, nullable: true, nullColor }, ctx)).html.match(/value="([^"]*)"/)?.[1]
        expect(await shown()).toBe('#000000')
        expect(await shown('red')).toBe('#000000')
        expect(await shown('#abc')).toBe('#000000')
    })

    it('값이 undefined 이면 nullColor 를 쓰지 않고 단추는 disabled 가 아니다', async () => {
        const { ctx } = createTestView()
        const html = (await ColorInput({ value: undefined, nullable: true, nullColor: '#8BE9FD', bind: { name: 'a/B.svelte#set' } }, ctx)).html
        expect(html).toContain('<input type="color" value="#000000"')
        expect(html).toContain('<button type="button"')
        expect(html).not.toContain('disabled')
    })

    it('bind 와 oninput 이 모두 없으면 동작 속성이 없다', async () => {
        const { ctx } = createTestView()
        expect((await ColorInput({ value: '#000000' }, ctx)).html).not.toContain('data-act')
    })
})
