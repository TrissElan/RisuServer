import { describe, expect, it } from 'vitest'
import { accordionLocalState } from '../../app/actions/UI/AccordionActions'
import { MODEL_LIST, MODEL_LIST_ACTION, modelListHordeState, modelListLocalState } from '../../app/actions/UI/model/ModelListActions'
import { createTestView } from '../core/view.testkit'
import type { Database } from '../../domain/database'
import { ModelList } from './ModelList'

// 기대 HTML 은 원본 reference/src/lib/UI/ModelList.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiModelList*.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

function setup(db: Partial<Database> = {}) {
    const t = createTestView({ db })
    const open = (instance = 'a') => modelListLocalState(t.session.local, instance).openOptions.set(true)
    const openAccordion = (instance: string, name: string) => accordionLocalState(t.session.local, encodeURIComponent(`${instance}/${name}`)).open.set(true)
    const render = async (props: Partial<Parameters<typeof ModelList>[0]> = {}) => body((await ModelList({ instance: 'a', ...props }, t.ctx)).html)
    return { t, open, openAccordion, render }
}

describe('ModelList', () => {
    it('닫힘: 모델 단추 하나만. 글은 모델의 fullName, open 동작이 달린다', async () => {
        const { render } = setup()
        const got = await render({ value: 'reverse_proxy' })
        expect(got).toBe(`<button data-act="${MODEL_LIST_ACTION.open}" data-args="{&quot;instance&quot;:&quot;a&quot;}" class="drop-shadow-lg p-3 flex justify-center items-center ml-2 mr-2 rounded-lg bg-darkbutton border-darkborderc border my-4">Custom API</button>`)
    })

    it('noMargin 이면 my-4 가 없다', async () => {
        const { render } = setup()
        expect(await render({ value: 'reverse_proxy', noMargin: true })).toContain('border-darkborderc border">Custom API</button>')
    })

    it('value 가 모르는 id 이면 그 글 그대로, 비면 Unknown(원본 getModelInfo 의 빈 id 항목)', async () => {
        const { render } = setup()
        expect(await render({ value: 'weird-id' })).toContain('>weird-id</button>')
        expect(await render({})).toContain('>Unknown</button>')
    })

    it('사용자 모델의 이름이 단추 글이 되고 이스케이프된다', async () => {
        const { render } = setup({ customModels: [{ id: 'xcustom:::one', internalId: 'one', url: '', format: 0, tokenizer: 0, key: '', name: 'My <b>', params: '', flags: [] }] } as never)
        expect(await render({ value: 'xcustom:::one' })).toContain('>My &lt;b&gt;</button>')
    })

    it('열림: 제목, 되돌아가기 단추, 구분선, 닫기 동작(바깥 배경과 단추), 안쪽 칸은 stop', async () => {
        const { render, open } = setup()
        open()
        const got = await render({ value: 'reverse_proxy' })
        const close = `data-act="${MODEL_LIST_ACTION.close}" data-args="{&quot;instance&quot;:&quot;a&quot;}"`
        expect(got).toContain(`<div class="fixed top-0 w-full h-full left-0 bg-black/50 z-50 flex justify-center items-center" role="button" tabindex="0" ${close}>`)
        expect(got).toContain('<div class="w-96 max-w-full max-h-full overflow-y-auto overflow-x-hidden bg-bgcolor p-4 flex flex-col" role="button" tabindex="0" data-stop>')
        expect(got).toContain(`<button class="flex items-center justify-center p-2 rounded-lg hover:bg-selected transition-colors shrink-0" ${close} title="Back"><svg`)
        expect(got).toContain('<h1 class="font-bold text-xl flex-1">Model</h1></div><div class="border-t-1 border-y-selected mb-2"></div>')
    })

    it('onclick 이 있으면 안쪽 칸이 innerClick 동작을 달고 stop 한다', async () => {
        const { render, open } = setup()
        open()
        const got = await render({ value: 'reverse_proxy', onclick: { name: 'test/P.svelte#c' } })
        expect(got).toContain(`role="button" tabindex="0" data-act="${MODEL_LIST_ACTION.innerClick}" data-args="{&quot;onclick&quot;:{&quot;name&quot;:&quot;test/P.svelte#c&quot;}}" data-stop>`)
    })

    it('추천 목록: 공급자 칸은 닫혀 있고 @as-is 모델(OpenRouter 등)은 바로 단추로 나온다. hf::: 모델은 어디에도 없다', async () => {
        const { render, open } = setup()
        open()
        const got = await render({ value: 'reverse_proxy' })
        expect(got).toContain('class="hover:bg-selected px-6 py-2 text-lg">OpenAI</button>')
        expect(got).toContain('>OpenRouter</button>')
        expect(got).not.toContain('hf:::')
        expect(got).not.toContain('WebLLM')
    })

    it('추천하지 않는 모델 보기를 켜도 hf::: 모델은 없다', async () => {
        const { t, render, open, openAccordion } = setup()
        open()
        modelListLocalState(t.session.local, 'a').showUnrec.set(true)
        for (const name of ['OpenAI', 'Anthropic', 'AWS', 'MistralAI', 'DeepSeek']) {
            openAccordion('a', name)
        }
        const got = await render({ value: 'reverse_proxy' })
        expect(got).not.toContain('hf:::')
        expect(got).not.toContain('WebLLM')
        expect(got).toContain('Mistral Large 2411')
    })

    it('체크 칸: showUnrec 에 맞춰 체크되고, 바뀌면 setShowUnrec 동작을 보낸다', async () => {
        const { t, render, open } = setup()
        open()
        const off = await render({ value: 'reverse_proxy' })
        expect(off).toContain('data-act-change="lib/UI/GUI/CheckInput.svelte#change"')
        expect(off).toContain(`&quot;bind&quot;:{&quot;name&quot;:&quot;${MODEL_LIST_ACTION.setShowUnrec}&quot;,&quot;args&quot;:{&quot;instance&quot;:&quot;a&quot;}}`)
        expect(off).toContain('<div class="text-textcolor2 text-xs"><label class="flex items-center gap-2 cursor-pointer text-textcolor2 mr-2"')
        expect(off).not.toContain('checked=""')
        modelListLocalState(t.session.local, 'a').showUnrec.set(true)
        expect(await render({ value: 'reverse_proxy' })).toContain('checked=""')
    })

    it('추천하지 않는 것을 켜면 목록이 늘어난다', async () => {
        const { t, render, open, openAccordion } = setup()
        open()
        openAccordion('a', 'DeepSeek')
        const few = await render({ value: 'reverse_proxy' })
        modelListLocalState(t.session.local, 'a').showUnrec.set(true)
        const many = await render({ value: 'reverse_proxy' })
        expect(many.length).toBeGreaterThan(few.length)
        expect(few).not.toContain('Deepseek Reasoner')
        expect(many).toContain('Deepseek Reasoner')
    })

    it('excludesPrefix: 칸 안의 모델만 거른다(@as-is 는 거르지 않는다)', async () => {
        const { render, open, openAccordion } = setup()
        open()
        openAccordion('a', 'DeepSeek')
        const plain = await render({ value: 'reverse_proxy' })
        expect(plain).toContain('DeepSeek V4 Pro')
        const filtered = await render({ value: 'reverse_proxy', excludesPrefix: 'deepseek' })
        expect(filtered).not.toContain('DeepSeek V4 Pro')
        expect(filtered).toContain('>OpenRouter</button>')
        const asIs = await render({ value: 'reverse_proxy', excludesPrefix: 'openrouter' })
        expect(asIs).toContain('>OpenRouter</button>')
    })

    it('모델 단추: pick 동작에 instance, id, bind, onChange 가 실린다. 없는 것은 인자에서 빠진다', async () => {
        const { render, open } = setup()
        open()
        const got = await render({ value: 'reverse_proxy', bind: { name: 'test/P.svelte#set' }, onChange: { name: 'test/P.svelte#chg', args: { n: 1 } } })
        expect(got).toContain(`<button class="hover:bg-selected px-6 py-2 text-lg" data-act="${MODEL_LIST_ACTION.pick}" data-args="{&quot;instance&quot;:&quot;a&quot;,&quot;id&quot;:&quot;openrouter&quot;,&quot;bind&quot;:{&quot;name&quot;:&quot;test/P.svelte#set&quot;},&quot;onChange&quot;:{&quot;name&quot;:&quot;test/P.svelte#chg&quot;,&quot;args&quot;:{&quot;n&quot;:1}}}">OpenRouter</button>`)
        const bare = await render({ value: 'reverse_proxy' })
        expect(bare).toContain('data-args="{&quot;instance&quot;:&quot;a&quot;,&quot;id&quot;:&quot;openrouter&quot;}">OpenRouter</button>')
    })

    it('blankable 이면 None 단추(빈 id)가 있다', async () => {
        const { render, open } = setup()
        open()
        expect(await render({ value: 'reverse_proxy' })).not.toContain('>None</button>')
        const got = await render({ value: 'reverse_proxy', blankable: true })
        expect(got).toContain('data-args="{&quot;instance&quot;:&quot;a&quot;,&quot;id&quot;:&quot;&quot;}">None</button>')
    })

    it('Horde 칸: 받기 전과 받는 중에는 Loading..., 받은 뒤에는 Auto 와 모델 단추', async () => {
        const { t, render, open, openAccordion } = setup()
        open()
        openAccordion('a', 'Horde')
        expect(await render({ value: 'reverse_proxy' })).toContain('<button class="p-2">Loading...</button>')
        modelListHordeState(t.session.local, 'a').set({ status: 'loading', models: [] })
        expect(await render({ value: 'reverse_proxy' })).toContain('<button class="p-2">Loading...</button>')
        modelListHordeState(t.session.local, 'a').set({ status: 'done', models: [{ performance: 12.345, queued: 0, jobs: 0, eta: 1, type: 'text', name: ' kobold/<m> ', count: 1 }] })
        const got = await render({ value: 'reverse_proxy' })
        expect(got).not.toContain('Loading...')
        expect(got).toContain('class="p-2 hover:text-green-500">Auto Model <br><span class="text-textcolor2 text-sm">Performace: Auto</span></button>')
        expect(got).toContain('data-args="{&quot;instance&quot;:&quot;a&quot;,&quot;id&quot;:&quot;horde:::auto&quot;}"')
        // id 에는 자르지 않은 이름이, 글에는 자른 이름이 들어간다
        expect(got).toContain('&quot;id&quot;:&quot;horde::: kobold/&lt;m> &quot;')
        expect(got).toContain('>kobold/&lt;m&gt; <br><span class="text-textcolor2 text-sm">Performace: 12.3</span></button>')
    })

    it('Horde 칸 머리 단추에는 펼칠 때 목록을 받는 동작(loadHorde)이 달리고, 다른 칸에는 달리지 않는다', async () => {
        const { render, open } = setup()
        open()
        const got = await render({ value: 'reverse_proxy' })
        const onOpen = '&quot;onOpen&quot;:{&quot;name&quot;:&quot;' + MODEL_LIST_ACTION.loadHorde + '&quot;,&quot;args&quot;:{&quot;instance&quot;:&quot;a&quot;}}'
        expect(got).toContain('data-args="{&quot;instance&quot;:&quot;a%2FHorde&quot;,' + onOpen + '}"')
        expect(got.split('onOpen').length - 1).toBe(1)
    })

    it('모델 목록은 ctx.services 에서 받고 hf::: 로컬 모델은 목록에 없다(AGENTS.md 제외하는 기능)', async () => {
        const { t, render, open } = setup()
        open()
        const all = t.services.getModelList({ recommendedOnly: false, groupedByProvider: false })
        expect(all.some((m) => m.id.startsWith('hf:::'))).toBe(false)
        expect(all.length).toBeGreaterThan(0)
        expect(await render({ value: 'reverse_proxy' })).not.toContain('hf:::')
    })

    it('사용자 모델 칸은 모델이 있을 때만, 이름이 없으면 Unnamed', async () => {
        const none = setup({ customModels: [] })
        none.open()
        expect(await none.render({ value: 'reverse_proxy' })).not.toContain('Custom Models')
        const some = setup({ customModels: [{ id: 'xcustom:::a', internalId: 'a', url: '', format: 0, tokenizer: 0, key: '', name: undefined, params: '', flags: [] }] } as never)
        some.open()
        some.openAccordion('a', 'customModels')
        const got = await some.render({ value: 'reverse_proxy' })
        expect(got).toContain('Custom Models</button>')
        expect(got).toContain('&quot;id&quot;:&quot;xcustom:::a&quot;}">Unnamed</button>')
    })

    it('지역 상태는 창이 닫혀 있어도 남는다(그리기 구간이 끝나도 지워지지 않는다)', async () => {
        const { t, render } = setup()
        modelListLocalState(t.session.local, 'a').showUnrec.set(true)
        await render({ value: 'reverse_proxy' })
        await render({ value: 'reverse_proxy' })
        expect(modelListLocalState(t.session.local, 'a').showUnrec.get()).toBe(true)
    })

    it('닫힌 창은 Horde 상태를 읽지 않아 그리기 구간이 끝나면 지워진다', async () => {
        const { t, render, open } = setup()
        open()
        modelListHordeState(t.session.local, 'a').set({ status: 'done', models: [] })
        await render({ value: 'reverse_proxy' })
        expect(t.session.local.keys().some((k) => k.includes('"horde"'))).toBe(true)
        modelListLocalState(t.session.local, 'a').openOptions.set(false)
        await render({ value: 'reverse_proxy' })
        expect(t.session.local.keys().some((k) => k.includes('"horde"'))).toBe(false)
    })

    it('영역: 이 컴포넌트의 지역 상태와 사용자 모델이 바뀔 때 다시 그려진다. 영역은 instance 마다 따로이다', async () => {
        const { t, render } = setup()
        await render({ value: 'x' })
        await ModelList({ instance: 'b', value: 'y' }, t.ctx)
        expect(t.ctx.regions.ids().filter((id) => id.startsWith(`${MODEL_LIST}/`)).sort()).toEqual([`${MODEL_LIST}/a`, `${MODEL_LIST}/b`])
        expect(t.ctx.regions.affected([`local:["${MODEL_LIST}","openOptions","a"]`]).sort()).toEqual([`${MODEL_LIST}/a`, `${MODEL_LIST}/b`])
        expect(t.ctx.regions.affected(['DBState.customModels']).sort()).toEqual([`${MODEL_LIST}/a`, `${MODEL_LIST}/b`])
        expect(t.ctx.regions.affected(['alertStore'])).toEqual([])
    })

    it('instance 가 다르면 한 화면에 여럿 그려진다', async () => {
        const { t } = setup()
        const both = await Promise.all([ModelList({ instance: 'a' }, t.ctx), ModelList({ instance: 'b' }, t.ctx)])
        expect(both).toHaveLength(2)
    })
})
