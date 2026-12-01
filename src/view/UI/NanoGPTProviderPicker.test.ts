import { describe, expect, it } from 'vitest'
import { NANOGPT_PROVIDER_PICKER, NANOGPT_PROVIDER_PICKER_ACTION, nanoGPTProviderPickerLocalState } from '../../app/actions/UI/model/NanoGPTProviderPickerActions'
import type { NanoGPTProvidersState } from '../../app/actions/UI/model/NanoGPTProviderPickerActions'
import type { NanoGPTModelProviders } from '../../engine/llm/catalog/remote/nanogpt'
import { createTestView } from '../core/view.testkit'
import { NanoGPTProviderPicker } from './NanoGPTProviderPicker'

// 기대 HTML 은 원본 reference/src/lib/UI/NanoGPTProviderPicker.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiModelNano.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

const provider = (name: string, extra: Record<string, unknown> = {}) => ({
    provider: name,
    pricing: { inputPer1kTokens: 0.0015, outputPer1kTokens: 0.006 },
    available: true,
    supportsPromptCaching: true,
    quantization: 'fp8',
    ...extra,
})
const comparison = (inPct: number, outPct: number, inDir: 'less' | 'more', outDir: 'less' | 'more') => ({
    platformVsOfficial: { inputDiscountPct: inPct, outputDiscountPct: outPct, inputDirection: inDir, outputDirection: outDir },
    hasUserDiscount: false,
})
const data = (over: Partial<NanoGPTModelProviders> = {}): NanoGPTModelProviders => ({
    canonicalId: 'm', displayName: 'M', supportsProviderSelection: true,
    defaultPrice: { inputPer1kTokens: 0.002, outputPer1kTokens: 0 },
    providers: [provider('alpha')],
    ...over,
})

function setup() {
    const t = createTestView()
    const set = (state: Partial<NanoGPTProvidersState> | null) => nanoGPTProviderPickerLocalState(t.session.local, 'p').providers.set(state === null ? null : { status: 'done', apiKey: 'k', modelId: 'm', token: 1, data: data(), ...state })
    const render = async (props: Partial<Parameters<typeof NanoGPTProviderPicker>[0]> = {}) => body((await NanoGPTProviderPicker({ apiKey: 'k', modelId: 'm', value: '', instance: 'p', ...props }, t.ctx)).html)
    return { t, set, render }
}

describe('NanoGPTProviderPicker', () => {
    it('받은 것이 없거나 받는 중이거나 다른 apiKey·modelId 로 받은 것이면 아무것도 그리지 않는다', async () => {
        const { set, render } = setup()
        expect(await render()).toBe('')
        set({ status: 'loading' })
        expect(await render()).toBe('')
        set({ modelId: 'other' })
        expect(await render()).toBe('')
        set({ apiKey: 'other' })
        expect(await render()).toBe('')
    })

    it('apiKey 나 modelId 가 비면 받은 것이 있어도 아무것도 그리지 않는다', async () => {
        const { set, render } = setup()
        set({})
        expect(await render({ apiKey: '' })).toBe('')
        expect(await render({ modelId: '' })).toBe('')
    })

    it('받은 것이 없음(null)이거나 공급자 선택을 지원하지 않거나 공급자가 없으면 아무것도 그리지 않는다', async () => {
        const { set, render } = setup()
        set({ data: null })
        expect(await render()).toBe('')
        set({ data: data({ supportsProviderSelection: false }) })
        expect(await render()).toBe('')
        set({ data: data({ providers: [] }) })
        expect(await render()).toBe('')
    })

    it('머리 글과 Auto 단추, 공급자 단추. 사용할 수 없는 공급자는 뺀다', async () => {
        const { set, render } = setup()
        set({ data: data({ providers: [provider('alpha'), provider('beta', { available: false })] }) })
        const got = await render({ bind: { name: 'test/P.svelte#set' } })
        expect(got).toContain('<div class="mt-2 flex flex-col gap-1.5"><span class="text-textcolor mt-4">Provider <span class="text-sm opacity-60">(only available in pay-as-you-go mode)</span></span><div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">')
        expect(got).toContain(`data-act="${NANOGPT_PROVIDER_PICKER_ACTION.pick}" data-args="{&quot;bind&quot;:{&quot;name&quot;:&quot;test/P.svelte#set&quot;},&quot;provider&quot;:&quot;&quot;}"`)
        expect(got).toContain('&quot;provider&quot;:&quot;alpha&quot;}"')
        expect(got).not.toContain('beta')
    })

    it('고른 단추: value 가 빈 글이면 Auto, 아니면 그 공급자', async () => {
        const { set, render } = setup()
        set({ data: data({ providers: [provider('alpha'), provider('beta')] }) })
        const selected = 'border-selected bg-selected'
        const idle = 'border-darkborderc hover:bg-selected'
        const auto = (v: string) => `&quot;provider&quot;:&quot;&quot;}" class="flex cursor-pointer flex-col rounded-md border p-2.5 text-left transition-colors ${v}"`
        const prov = (name: string, v: string) => `&quot;provider&quot;:&quot;${name}&quot;}" class="flex cursor-pointer flex-col rounded-md border p-2.5 text-left transition-colors ${v}"`
        const a = await render({ value: '' })
        expect(a).toContain(auto(selected))
        expect(a).toContain(prov('alpha', idle))
        const b = await render({ value: 'beta' })
        expect(b).toContain(auto(idle))
        expect(b).toContain(prov('beta', selected))
        expect(b).toContain(prov('alpha', idle))
    })

    it('Auto 단추: 속도(t/s, ttft 가 1000ms 이상이면 초), 기본 가격(0 이면 Free)', async () => {
        const { set, render } = setup()
        set({ data: data({ autoTps: 41.6, autoTtftMs: 1234 }) })
        const got = await render()
        expect(got).toContain('<span>42 t/s · 1.2s TTFT</span>')
        expect(got).toContain('<span>Input: <span class="text-textcolor">$2.00</span>/1M · Output: <span class="text-textcolor">Free</span>/1M</span>')
        set({ data: data({ autoTps: 5, autoTtftMs: 640.4 }) })
        expect(await render()).toContain('<span>5 t/s · 640ms TTFT</span>')
        set({ data: data({ autoTps: 5 }) })
        expect(await render()).toContain('<span>5 t/s · 0ms TTFT</span>')
        set({ data: data() })
        expect(await render()).not.toContain('t/s')
    })

    it('공급자 단추: 양자화(없거나 unknown 이면 Undisclosed), 캐시 지원, 가격, 캐시 읽기 가격(0 이면 줄 없음)', async () => {
        const { set, render } = setup()
        set({ data: data({ providers: [
            provider('alpha', { pricing: { inputPer1kTokens: 0.0015, outputPer1kTokens: 0.006, cacheReadInputPer1kTokens: 0.0005 } }),
            provider('beta', { quantization: 'unknown', supportsPromptCaching: false, pricing: { inputPer1kTokens: 0, outputPer1kTokens: 0, cacheReadInputPer1kTokens: 0 } }),
            provider('gamma', { quantization: undefined, supportsPromptCaching: undefined }),
        ] }) })
        const got = await render()
        expect(got).toContain('<span>Quantization: <span class="text-textcolor">fp8</span></span><span>Cache: <span class="text-textcolor">Supported</span></span><span>Input: <span class="text-textcolor">$1.50</span>/1M · Output: <span class="text-textcolor">$6.00</span>/1M</span><span>Cache read: <span class="text-textcolor">$0.50</span>/1M</span>')
        expect(got).toContain('<span>Quantization: <span class="text-textcolor">Undisclosed</span></span><span>Cache: <span class="text-textcolor">Not supported</span></span><span>Input: <span class="text-textcolor">Free</span>/1M · Output: <span class="text-textcolor">Free</span>/1M</span></div>')
        expect(got.match(/Cache read:/g)).toHaveLength(1)
        expect(got.match(/Undisclosed/g)).toHaveLength(2)
    })

    it('할인 표시: 0.5% 미만이면 없다, 덜 내면 초록 ↓, 더 내면 빨강 ↑(절댓값)', async () => {
        const { set, render } = setup()
        set({ data: data({
            autoComparison: comparison(10.2, 0.4, 'less', 'more'),
            providers: [provider('alpha', { comparison: comparison(25.4, 3.2, 'less', 'more') }), provider('beta', { comparison: comparison(-12.6, 0.49, 'more', 'less') }), provider('gamma', { comparison: comparison(0.2, -0.3, 'less', 'less') })],
        }) })
        const got = await render()
        const less = (label: string) => `<span class="rounded px-1 text-xs font-bold leading-tight bg-green-700 text-white">${label}</span>`
        const more = (label: string) => `<span class="rounded px-1 text-xs font-bold leading-tight bg-red-700 text-white">${label}</span>`
        // Auto: 입력만(출력은 0.4 라 없음)
        expect(got).toContain(`<div class="flex gap-1 mt-1.5">${less('↓10% Input')}</div>`)
        expect(got).toContain(`<div class="flex gap-1 mt-1.5">${less('↓25% Input')}${more('↑3% Output')}</div>`)
        expect(got).toContain(`<div class="flex gap-1 mt-1.5">${more('↑13% Input')}</div>`)
        // gamma 는 둘 다 없어 줄이 없다: 할인 줄은 세 개
        expect(got.match(/<div class="flex gap-1 mt-1.5">/g)).toHaveLength(3)
    })

    it('공급자 이름은 이스케이프된다', async () => {
        const { set, render } = setup()
        set({ data: data({ providers: [provider('a <b> "q"')] }) })
        const got = await render()
        expect(got).toContain('>a &lt;b&gt; &quot;q&quot;</span>')
        expect(got).toContain('&quot;provider&quot;:&quot;a &lt;b> \\&quot;q\\&quot;&quot;')
    })

    it('영역은 instance 마다 따로이고, 이 컴포넌트의 지역 상태가 바뀔 때 다시 그려진다', async () => {
        const { t, set, render } = setup()
        set({})
        await render()
        expect(t.ctx.regions.ids()).toEqual([`${NANOGPT_PROVIDER_PICKER}/p`])
        expect(t.ctx.regions.affected([`local:["${NANOGPT_PROVIDER_PICKER}","providers","p"]`])).toEqual([`${NANOGPT_PROVIDER_PICKER}/p`])
        expect(t.ctx.regions.affected(['DBState'])).toEqual([])
    })
})
