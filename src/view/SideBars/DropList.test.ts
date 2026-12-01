import { describe, expect, it } from 'vitest'
import { DROP_LIST_ACTION } from '../../app/actions/SideBars/DropListActions'
import { createTestView } from '../core/view.testkit'
import { DropList } from './DropList'

// 기대 HTML 은 원본 reference/src/lib/SideBars/DropList.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarDropList.test.ts.
async function render(props: Parameters<typeof DropList>[0]): Promise<string> {
    const t = createTestView()
    return (await DropList(props, t.ctx)).html
}

describe('DropList', () => {
    it('목록 항목마다 줄과 위·아래 단추를 그리고, 마지막 앞에만 구분선을 둔다', async () => {
        const got = await render({ list: ['main', 'jailbreak'] })
        expect(got.startsWith('<div class="list flex flex-col rounded-md border border-selected">')).toBe(true)
        expect(got).toContain('<span class="ml-2 grow">Main Prompt</span>')
        expect(got).toContain('<span class="ml-2 grow">Jailbreak Prompt</span>')
        expect(got.match(/class="w-full h-10 flex items-center"/g)?.length).toBe(2)
        expect(got.match(/class="border-t w-full border-selected"/g)?.length).toBe(1)
        expect(got).toContain(`data-act="${DROP_LIST_ACTION.moveUp}"`)
        expect(got).toContain(`data-act="${DROP_LIST_ACTION.moveDown}"`)
    })

    it('위 단추의 인자에 번호·목록·bind 가 실린다', async () => {
        const got = await render({ list: ['main', 'jailbreak'], bind: { name: 'test/P.svelte#setList' } })
        expect(got).toContain('data-args="{&quot;index&quot;:0,&quot;list&quot;:[&quot;main&quot;,&quot;jailbreak&quot;],&quot;bind&quot;:{&quot;name&quot;:&quot;test/P.svelte#setList&quot;}}"')
    })

    it('항목이 하나면 구분선이 없다', async () => {
        const got = await render({ list: ['main'] })
        expect(got.match(/class="w-full h-10 flex items-center"/g)?.length).toBe(1)
        expect(got).not.toContain('class="border-t w-full border-selected"')
    })

    it('빈 목록이면 바깥 div 만 그린다', async () => {
        const got = await render({ list: [] })
        expect(got).toBe('<div class="list flex flex-col rounded-md border border-selected"></div>')
    })

    it('모르는 키는 빈 글이다(원본 language.formating[n] 이 undefined)', async () => {
        const got = await render({ list: ['nope'] })
        expect(got).toContain('<span class="ml-2 grow"></span>')
    })
})
