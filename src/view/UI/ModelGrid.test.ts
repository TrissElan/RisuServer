import { describe, expect, it } from 'vitest'
import { MODEL_GRID, MODEL_GRID_ACTION, modelGridLocalState } from '../../app/actions/UI/model/ModelGridActions'
import type { ModelGridItem } from '../../engine/llm/catalog/remote/modelGrid'
import { createTestView } from '../core/view.testkit'
import { ModelGrid } from './ModelGrid'

// 기대 HTML 은 원본 reference/src/lib/UI/ModelGrid.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiModelGrid.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

const item = (id: string, displayName: string, providerName: string, sortPrice: number, extra: Partial<ModelGridItem> = {}): ModelGridItem => ({
    id, displayName, providerName, description: '', context_length: 0, sortPrice, prices: [], ...extra,
})

const items = [
    item('c', 'Charlie', 'Zeta', 3, { description: 'desc <b>', context_length: 128000, prices: [{ label: 'In', value: '$3.00' }, { label: 'Out', value: '$9.00' }] }),
    item('a', 'Alpha', 'Beta', 1, { context_length: 1_000_000 }),
    item('b', 'Bravo', 'Alpha', Infinity),
]

function setup() {
    const t = createTestView()
    const render = async (props: Parameters<typeof ModelGrid>[0] = {}) => body((await ModelGrid({ instance: 'g', ...props }, t.ctx)).html)
    const state = () => modelGridLocalState(t.session.local, 'g')
    // 카드 글 순서(목록의 displayName 이 나오는 차례)
    const order = (h: string) => [...h.matchAll(/leading-snug text-textcolor">([^<]*)<\/span>/g)].map((m) => m[1])
    return { t, render, state, order }
}

describe('ModelGrid', () => {
    it('받는 중: 고른 모델 줄과 도구 줄이 없고 돌아가는 표시만 있다', async () => {
        const { render } = setup()
        const got = await render({ loading: true, items })
        expect(got).toBe('<div class="mt-2 mb-4 flex flex-col gap-2"><div class="h-80 overflow-y-auto rounded-lg border border-darkborderc bg-bgcolor"><div class="flex h-full items-center justify-center"><div class="h-8 w-8 rounded-full border-2 border-blue-500 border-t-transparent animate-spin"></div></div></div></div>')
    })

    it('목록이 비면 불러오지 못했다는 안내가 나오고 도구 줄은 없다(고정 항목은 그대로 나온다)', async () => {
        const { render } = setup()
        const got = await render({ items: [], pinnedItems: [{ id: 'p', displayName: 'Pin', providerName: 'Risu' }] })
        expect(got).toContain('<p class="col-span-full py-4 text-center text-sm text-textcolor2">Could not load model list. Check your API key.</p>')
        expect(got).toContain('<span class="text-xs text-textcolor2">Risu</span><span class="text-sm font-semibold leading-tight text-textcolor">Pin</span>')
        expect(got).not.toContain('<input')
    })

    it('고른 모델 줄: 고정 항목, 목록 항목, SUB 표시, 덮어쓰는 글, 모르는 값, 값 없음', async () => {
        const { render } = setup()
        const pinnedItems = [{ id: 'p', displayName: 'Pin', providerName: 'Risu' }]
        const label = (h: string) => /Model: <span class="font-semibold text-base text-textcolor">([^<]*)<\/span>/.exec(h)![1]
        expect(label(await render({ items, pinnedItems, value: 'p' }))).toBe('Risu / Pin')
        expect(label(await render({ items, pinnedItems, value: 'a' }))).toBe('Beta / Alpha')
        expect(label(await render({ items, value: 'a', showSubBadge: true }))).toBe('Beta / Alpha [SUB]')
        expect(label(await render({ items, value: 'a', selectedLabelOverride: 'Cloud / X' }))).toBe('Cloud / X')
        expect(label(await render({ items, value: 'a', selectedLabelOverride: 'Cloud / X', showSubBadge: true }))).toBe('Cloud / X [SUB]')
        expect(label(await render({ items, value: 'zzz' }))).toBe('zzz')
        expect(label(await render({ items }))).toBe('–')
    })

    it('기본 정렬은 가격 오름차순(값을 모르는 Infinity 는 맨 뒤)', async () => {
        const { render, order } = setup()
        expect(order(await render({ items }))).toEqual(['Alpha', 'Charlie', 'Bravo'])
    })

    it('정렬 기준과 방향을 바꾸면 순서가 바뀐다(이름, 공급자, 내림차순)', async () => {
        const { render, state, order } = setup()
        state().sortField.set('name')
        expect(order(await render({ items }))).toEqual(['Alpha', 'Bravo', 'Charlie'])
        state().sortDir.set('desc')
        expect(order(await render({ items }))).toEqual(['Charlie', 'Bravo', 'Alpha'])
        state().sortField.set('provider')
        // 공급자 Alpha(Bravo) < Beta(Alpha) < Zeta(Charlie) 의 내림차순
        expect(order(await render({ items }))).toEqual(['Charlie', 'Alpha', 'Bravo'])
    })

    it('정렬 단추: 지금 고른 것만 진하게, 단추마다 동작과 키가 달린다', async () => {
        const { render } = setup()
        const got = await render({ items })
        const selected = 'bg-selected text-textcolor font-bold ring-2 ring-textcolor/30 ring-offset-1 ring-offset-bgcolor shadow-md'
        const idle = 'bg-darkbutton text-textcolor2 font-medium hover:bg-darkbutton hover:text-textcolor'
        const btn = (action: string, key: string, cls: string, text: string) => `<button data-act="${action}" data-args="{&quot;instance&quot;:&quot;g&quot;,&quot;key&quot;:&quot;${key}&quot;}" class="rounded px-3 py-1 text-sm transition-colors ${cls}">${text}</button>`
        expect(got).toContain(btn(MODEL_GRID_ACTION.setSortField, 'name', idle, 'Name') + btn(MODEL_GRID_ACTION.setSortField, 'price', selected, 'Price') + btn(MODEL_GRID_ACTION.setSortField, 'provider', idle, 'Provider'))
        expect(got).toContain(btn(MODEL_GRID_ACTION.setSortDir, 'asc', selected, 'Asc') + btn(MODEL_GRID_ACTION.setSortDir, 'desc', idle, 'Desc'))
    })

    it('검색: 낱말 모두가 이름·공급자·id 의 어디엔가 있어야 한다(대소문자 무시). 맞는 것이 없으면 안내 글', async () => {
        const { render, state, order } = setup()
        state().searchQuery.set('  BETA   alp ')
        expect(order(await render({ items }))).toEqual(['Alpha'])
        state().searchQuery.set('b')
        expect(order(await render({ items }))).toEqual(['Alpha', 'Bravo'])
        state().searchQuery.set('zzz <x>')
        const none = await render({ items })
        expect(none).toContain('No models match &quot;zzz &lt;x&gt;&quot;')
    })

    it('검색 칸은 현재 검색어를 value 로 갖고 입력이 setSearch 동작으로 간다', async () => {
        const { render, state } = setup()
        state().searchQuery.set('hi "x"')
        const got = await render({ items })
        expect(got).toContain('placeholder="Search models..."')
        expect(got).toContain('value="hi &quot;x&quot;"')
        expect(got).toContain(`data-act-input="${MODEL_GRID_ACTION.setSearch}" data-args-input="{&quot;instance&quot;:&quot;g&quot;}" data-val-input="self"`)
    })

    it('카드: 설명, 가격 줄, 맥락 길이(k, M), SUB 표시가 값에 따라 나온다', async () => {
        const { render } = setup()
        const got = await render({ items, showSubBadge: true })
        expect(got).toContain('<span class="mt-1 line-clamp-2 text-xs leading-snug text-textcolor2">desc &lt;b&gt;</span>')
        expect(got).toContain('<div class="mt-1.5 flex flex-col gap-0.5 text-xs text-textcolor2"><span>In: <span class="text-textcolor">$3.00</span>/1M</span><span>Out: <span class="text-textcolor">$9.00</span>/1M</span></div>')
        expect(got).toContain('<span class="mt-1 text-xs text-textcolor2">Context: 128k</span>')
        expect(got).toContain('<span class="mt-1 text-xs text-textcolor2">Context: 1M</span>')
        expect(got).toContain('<span class="rounded px-1 text-[0.6rem] font-bold leading-tight bg-selected text-textcolor">SUB</span>')
        const plain = await render({ items })
        expect(plain).not.toContain('>SUB</span>')
        // 맥락 길이가 0 이면 그 줄이 없다(Bravo 카드만 보면 없다)
        const bravo = /<button[^>]*>(?:(?!<\/button>).)*Bravo(?:(?!<\/button>).)*<\/button>/.exec(plain)![0]
        expect(bravo).not.toContain('Context:')
    })

    it('카드 단추: pickItem 에 bind, onselect, id, 이름이 실리고 고른 카드는 border-selected', async () => {
        const { render } = setup()
        const got = await render({ items, value: 'a', bind: { name: 'test/P.svelte#set' }, onselect: { name: 'test/P.svelte#sel' } })
        expect(got).toContain('data-act="lib/UI/ModelGrid.svelte#pickItem" data-args="{&quot;bind&quot;:{&quot;name&quot;:&quot;test/P.svelte#set&quot;},&quot;onselect&quot;:{&quot;name&quot;:&quot;test/P.svelte#sel&quot;},&quot;id&quot;:&quot;a&quot;,&quot;displayName&quot;:&quot;Alpha&quot;}" class="flex cursor-pointer flex-col rounded-md border p-2.5 text-left transition-colors border-selected bg-selected"')
        expect(got).toContain('&quot;id&quot;:&quot;c&quot;,&quot;displayName&quot;:&quot;Charlie&quot;}" class="flex cursor-pointer flex-col rounded-md border p-2.5 text-left transition-colors border-darkborderc hover:bg-selected"')
    })

    it('고정 항목은 검색·정렬과 상관없이 항상 먼저 나오고 pickPinned 를 단다', async () => {
        const { render, state } = setup()
        state().searchQuery.set('zzz')
        const got = await render({ items, pinnedItems: [{ id: 'p', displayName: 'Pin', providerName: 'Risu' }], value: 'p', bind: { name: 'test/P.svelte#set' } })
        expect(got).toContain('data-act="lib/UI/ModelGrid.svelte#pickPinned" data-args="{&quot;bind&quot;:{&quot;name&quot;:&quot;test/P.svelte#set&quot;},&quot;id&quot;:&quot;p&quot;}" class="flex cursor-pointer flex-col rounded-md border p-2.5 text-left transition-colors border-selected bg-selected"')
        expect(got.indexOf('Pin</span>')).toBeLessThan(got.indexOf('No models match'))
    })

    it('지역 상태는 영역이 다시 그려져도 남고, 영역은 instance 마다 따로이다', async () => {
        const { t, render, state } = setup()
        state().sortField.set('name')
        await render({ items })
        await render({ items })
        expect(state().sortField.get()).toBe('name')
        expect(t.ctx.regions.ids()).toEqual([`${MODEL_GRID}/g`])
        expect(t.ctx.regions.affected([`local:["${MODEL_GRID}","sortField","g"]`])).toEqual([`${MODEL_GRID}/g`])
        expect(t.ctx.regions.affected(['DBState'])).toEqual([])
    })

    it('언어 이름이 잘못돼도 던지지 않고 정렬한다', async () => {
        const t = createTestView({ client: { screenWidth: 1, screenHeight: 1, language: 'not a language!!', timeZone: 'UTC' } })
        const got = await ModelGrid({ items, instance: 'g' }, t.ctx)
        expect(got.html).toContain('Alpha')
    })
})
