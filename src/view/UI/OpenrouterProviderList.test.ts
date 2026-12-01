import { describe, expect, it } from 'vitest'
import { OPENROUTER_PROVIDER_LIST, OPENROUTER_PROVIDER_LIST_ACTION, openrouterProviderListLocalState } from '../../app/actions/UI/model/OpenrouterProviderListActions'
import { createTestView } from '../core/view.testkit'
import { OpenrouterProviderList } from './OpenrouterProviderList'

// 기대 HTML 은 원본 reference/src/lib/UI/OpenrouterProviderList.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiModelGrid.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

const options = [{ name: 'OpenAI', slug: 'openai' }, { name: 'A <b>', slug: 'a-b' }]

function setup() {
    const t = createTestView()
    const state = () => openrouterProviderListLocalState(t.session.local, 'o')
    const render = async (props: Parameters<typeof OpenrouterProviderList>[0] = {}) => body((await OpenrouterProviderList({ instance: 'o', ...props }, t.ctx)).html)
    return { t, state, render }
}

describe('OpenrouterProviderList', () => {
    it('닫힘: 단추 하나, 글은 value 이고 open 동작이 달린다', async () => {
        const { render } = setup()
        expect(await render({ value: 'openai', options })).toBe(`<button data-act="${OPENROUTER_PROVIDER_LIST_ACTION.open}" data-args="{&quot;instance&quot;:&quot;o&quot;}" class="mt-4 drop-shadow-lg p-3 flex justify-center items-center ml-2 mr-2 rounded-lg bg-darkbutton mb-4 border-darkborderc border">openai</button>`)
        expect(await render({ value: 'a "b" <c>' })).toContain('>a &quot;b&quot; &lt;c&gt;</button>')
        expect(await render()).toContain('border">')
    })

    it('열림: 제목은 Provider, 되돌아가기 단추, 직접 입력 칸, 공급자 단추(이름과 slug)', async () => {
        const { render, state } = setup()
        state().openOptions.set(true)
        const got = await render({ value: 'openai', options, bind: { name: 'test/P.svelte#set' }, onChange: { name: 'test/P.svelte#chg' } })
        const close = `data-act="${OPENROUTER_PROVIDER_LIST_ACTION.close}" data-args="{&quot;instance&quot;:&quot;o&quot;}"`
        expect(got).toContain(`role="button" tabindex="0" ${close}>`)
        expect(got).toContain('role="button" tabindex="0" data-stop>')
        expect(got).toContain(`shrink-0" ${close} title="Back"><svg`)
        expect(got).toContain('<h1 class="font-bold text-xl flex-1">Provider</h1></div><div class="border-t-1 border-y-selected mb-2"></div><input')
        const refs = '&quot;instance&quot;:&quot;o&quot;,&quot;bind&quot;:{&quot;name&quot;:&quot;test/P.svelte#set&quot;},&quot;onChange&quot;:{&quot;name&quot;:&quot;test/P.svelte#chg&quot;}'
        expect(got).toContain(`<button class="hover:bg-selected px-6 py-2 text-lg" data-act="${OPENROUTER_PROVIDER_LIST_ACTION.pick}" data-args="{${refs},&quot;slug&quot;:&quot;openai&quot;}">OpenAI (openai)</button>`)
        expect(got).toContain('>A &lt;b&gt; (a-b)</button>')
    })

    it('직접 입력 칸: 친 글이 value, input 은 setCustom, change 는 changeCustom 으로 간다', async () => {
        const { render, state } = setup()
        state().openOptions.set(true)
        state().custom.set('my "prov"')
        const got = await render({ value: 'openai', bind: { name: 'test/P.svelte#set' } })
        expect(got).toContain('value="my &quot;prov&quot;"')
        expect(got).toContain(`data-act-input="${OPENROUTER_PROVIDER_LIST_ACTION.setCustom}" data-args-input="{&quot;instance&quot;:&quot;o&quot;}" data-val-input="self"`)
        expect(got).toContain(`data-act-change="${OPENROUTER_PROVIDER_LIST_ACTION.changeCustom}" data-args-change="{&quot;instance&quot;:&quot;o&quot;,&quot;bind&quot;:{&quot;name&quot;:&quot;test/P.svelte#set&quot;}}" data-val-change="self"`)
    })

    it('onclick 이 있으면 안쪽 칸이 innerClick 동작을 달고 stop 한다', async () => {
        const { render, state } = setup()
        state().openOptions.set(true)
        const got = await render({ value: 'x', onclick: { name: 'test/P.svelte#c' } })
        expect(got).toContain(`role="button" tabindex="0" data-act="${OPENROUTER_PROVIDER_LIST_ACTION.innerClick}" data-args="{&quot;onclick&quot;:{&quot;name&quot;:&quot;test/P.svelte#c&quot;}}" data-stop>`)
    })

    it('options 가 없어도 열린다(직접 입력 칸만)', async () => {
        const { render, state } = setup()
        state().openOptions.set(true)
        const got = await render({ value: 'x' })
        expect(got).toContain('<input')
        expect(got).not.toContain('hover:bg-selected px-6 py-2 text-lg')
    })

    it('지역 상태(custom)는 창이 닫혀 있어도 그리기 구간이 끝나면 지워지지 않는다', async () => {
        const { t, render, state } = setup()
        state().custom.set('kept')
        await render({ value: 'x' })
        await render({ value: 'x' })
        expect(state().custom.get()).toBe('kept')
        expect(t.session.local.keys().some((k) => k.includes('"custom"'))).toBe(true)
    })

    it('영역은 instance 마다 따로이고, 이 컴포넌트의 지역 상태가 바뀔 때 다시 그려진다', async () => {
        const { t, render } = setup()
        await render({ value: 'x' })
        expect(t.ctx.regions.ids()).toEqual([`${OPENROUTER_PROVIDER_LIST}/o`])
        expect(t.ctx.regions.affected([`local:["${OPENROUTER_PROVIDER_LIST}","openOptions","o"]`])).toEqual([`${OPENROUTER_PROVIDER_LIST}/o`])
        expect(t.ctx.regions.affected(['DBState'])).toEqual([])
    })
})
