import { describe, expect, it } from 'vitest'
import { createTestView } from '../../core/view.testkit'
import { SegmentedControl } from './SegmentedControl'

// 기대 HTML 은 원본 SegmentedControl.svelte(65-96행)를 읽어 구했다. 범위 class(svelte-1ya4ehj)는 scopeClass 의 표 값이다. 원본 mount 와의 견주기는 parity/viewUiGuiSelect.test.ts.
const options = [{ value: 'a', label: 'A <1>' }, { value: 'b', label: 'B' }]

describe('SegmentedControl', () => {
    it('컨테이너(그려질 때 밝은 칸을 맞추는 client), 밝은 칸, 단추들', async () => {
        const { ctx } = createTestView()
        const got = (await SegmentedControl({ value: 'b', options }, ctx)).html
        expect(got.startsWith('<div class="segmented-control-container  svelte-1ya4ehj" data-client-render="segmented-indicator"><div class="segmented-indicator svelte-1ya4ehj"></div>')).toBe(true)
        expect(got).toContain('<button data-item="a" data-segment-btn="" type="button" class="segmented-btn svelte-1ya4ehj text-sm px-4 py-2">A &lt;1&gt;</button>')
        expect(got).toContain('class="segmented-btn svelte-1ya4ehj segmented-btn-active text-sm px-4 py-2">B</button>')
    })

    it('size 마다 class', async () => {
        const { ctx } = createTestView()
        expect((await SegmentedControl({ value: 'a', options, size: 'sm' }, ctx)).html).toContain('class="segmented-btn svelte-1ya4ehj segmented-btn-active text-xs px-2 py-1"')
        expect((await SegmentedControl({ value: 'a', options, size: 'lg' }, ctx)).html).toContain('class="segmented-btn svelte-1ya4ehj segmented-btn-active text-base px-6 py-3"')
    })

    it('className 은 컨테이너에', async () => {
        const { ctx } = createTestView()
        expect((await SegmentedControl({ value: 'a', options, className: 'mt-2 "x"' }, ctx)).html).toContain('<div class="segmented-control-container mt-2 &quot;x&quot; svelte-1ya4ehj"')
    })

    it('숫자 값 0 도 활성이 된다(엄격 비교)', async () => {
        const { ctx } = createTestView()
        const got = (await SegmentedControl({ value: 0, options: [{ value: 0, label: 'Zero' }, { value: '0', label: 'Str' }] }, ctx)).html
        expect(got).toContain('segmented-btn-active text-sm px-4 py-2">Zero')
        expect(got).not.toContain('segmented-btn-active text-sm px-4 py-2">Str')
    })

    it('bind 가 있으면 단추마다 value 를 실은 동작이 달린다', async () => {
        const { ctx } = createTestView()
        const got = (await SegmentedControl({ value: 'a', options, bind: { name: 'a/B.svelte#set', args: 1 } }, ctx)).html
        expect(got).toContain('data-act="lib/UI/GUI/SegmentedControl.svelte#select" data-args="{&quot;bind&quot;:{&quot;name&quot;:&quot;a/B.svelte#set&quot;,&quot;args&quot;:1},&quot;value&quot;:&quot;a&quot;}"')
        expect(got).toContain('&quot;value&quot;:&quot;b&quot;}"')
    })

    it('bind 가 없으면 동작 표시가 없다. options 가 없으면 단추가 없다', async () => {
        const { ctx } = createTestView()
        expect((await SegmentedControl({ value: 'a', options }, ctx)).html).not.toContain('data-act')
        expect((await SegmentedControl({ value: 'a' }, ctx)).html).not.toContain('<button')
    })
})
