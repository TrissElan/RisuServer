import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { DEV_TOOL_ACTION, devToolLocalState } from '../../app/actions/SideBars/DevToolActions'
import { accordionLocalState } from '../../app/actions/UI/AccordionActions'
import { createFakeDb } from '../../app/session/session.testkit'
import { createTestView } from '../core/view.testkit'
import { safeInstance } from '../UI/Accordion'
import { DevTool } from './DevTool'

// 기대값은 원본 reference/src/lib/SideBars/DevTool.svelte 의 마크업과 {#if} 분기를 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewSideBarDevTool.test.ts 가 원본을 mount 해 견준다.
const win = createJsdomWindow()

function dbWith(extra: Record<string, unknown> = {}) {
    const char = {
        type: 'character',
        name: 'Alice',
        desc: 'desc',
        personality: 'p',
        scenario: 's',
        globalLore: [],
        chats: [{
            message: [{ role: 'user', data: 'hello' }],
            scriptstate: { hp: 10, name: 'Bob', obj: { a: 1 } },
        }],
        chatPage: 0,
    }
    return createFakeDb({ characters: [char], promptTemplate: [], ...extra } as never)
}

interface Setup {
    extra?: Record<string, unknown>
    open?: string[]
    local?: (state: ReturnType<typeof devToolLocalState>) => void
}

async function render(setup: Setup = {}) {
    const t = createTestView({ db: dbWith(setup.extra) })
    t.session.stores.selectedCharID.set(0)
    for (const name of setup.open ?? []) {
        accordionLocalState(t.session.local, safeInstance(name)).open.set(true)
    }
    setup.local?.(devToolLocalState(t.session.local))
    const got = (await DevTool({}, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

const labels = (host: Element) => Array.from(host.querySelectorAll('span')).map((s) => s.textContent)
const buttons = (host: Element) => Array.from(host.querySelectorAll('button')).map((b) => (b.textContent ?? '').trim())
const selects = (host: Element) => Array.from(host.querySelectorAll('select'))
const options = (select: Element) => Array.from(select.querySelectorAll('option')).map((o) => [o.getAttribute('value'), o.textContent, o.hasAttribute('selected')])

describe('DevTool: 칸 다섯 개와 단추 둘', () => {
    it('칸 이름과 칸 밖 단추가 원본과 같다', async () => {
        const { host } = await render()
        expect(labels(host).filter((s) => s === 'Variables' || s === 'Tokens' || s === 'Autopilot' || s === 'Preview Prompt' || s === 'Preview Lorebook')).toEqual(['Variables', 'Tokens', 'Autopilot', 'Preview Prompt', 'Preview Lorebook'])
        expect(buttons(host)).toContain('Preview Module')
        expect(buttons(host)).toContain('Request Log')
    })

    it('칸은 처음에 닫혀 있다(원본 Accordion 의 open=false)', async () => {
        const { host } = await render()
        expect(host.textContent).not.toContain('No variables')
        expect(host.textContent).not.toContain('Character Persistant')
    })
})

describe('DevTool: Variables 칸(원본 111-128행)', () => {
    it('scriptstate 가 없으면 No variables', async () => {
        const { host } = await render({
            open: ['Variables'],
            extra: { characters: [{ type: 'character', name: 'A', desc: '', personality: '', scenario: '', globalLore: [], chats: [{ message: [] }], chatPage: 0 }] },
        })
        expect(host.textContent).toContain('No variables')
    })

    it('글·숫자·객체를 종류대로 그린다', async () => {
        const { got, host } = await render({ open: ['Variables'] })
        expect(labels(host)).toContain('hp')
        expect(labels(host)).toContain('name')
        expect(labels(host)).toContain('obj')
        expect(host.querySelector('input[type="number"]')?.getAttribute('value')).toBe('10')
        expect(host.querySelector('input[type="text"]')?.getAttribute('value')).toBe('Bob')
        expect(host.textContent).toContain('Object')
        expect(got).toContain(DEV_TOOL_ACTION.setScriptState)
        expect(got).toContain('&quot;key&quot;:&quot;hp&quot;')
    })
})

describe('DevTool: Tokens 칸(원본 130-161행)', () => {
    it('캐릭터·채팅·프롬프트 템플릿 토큰 수를 그린다', async () => {
        const { host } = await render({ open: ['Tokens'] })
        // fakeServices.tokenize 는 data.length 다. desc(4)+personality(1)+scenario(1)=6, 채팅 'hello'=5, 템플릿 []=0
        expect(host.textContent).toContain('Character Persistant')
        expect(host.textContent).toContain('6 Tokens')
        expect(host.textContent).toContain('Character Dynamic')
        expect(host.textContent).toContain('0 Tokens')
        expect(host.textContent).toContain('Current Chat')
        expect(host.textContent).toContain('5 Tokens')
        expect(host.textContent).toContain('Prompt Template')
        expect(host.textContent).toContain('This is a estimate. The actual token count may be different.')
    })

    it('promptTemplate 이 없으면 Prompt Template 줄이 없다', async () => {
        const { got } = await render({ open: ['Tokens'], extra: { promptTemplate: undefined } })
        expect(got).not.toContain('Prompt Template')
    })
})

describe('DevTool: Autopilot 칸(원본 163-239행)', () => {
    it('autopilot 항목마다 글칸을 그리고 지우기·더하기·가져오기·Run 단추가 있다', async () => {
        const { got, host } = await render({ open: ['Autopilot'], local: (state) => { state.autopilot.push('first', 'second') } })
        expect(host.querySelectorAll('textarea')).toHaveLength(2)
        expect(Array.from(host.querySelectorAll('textarea')).map((a) => a.textContent)).toEqual(['first', 'second'])
        expect(got).toContain(DEV_TOOL_ACTION.removeAutopilot)
        expect(got).toContain(DEV_TOOL_ACTION.addAutopilot)
        expect(got).toContain(DEV_TOOL_ACTION.importAutopilot)
        expect(got).toContain(DEV_TOOL_ACTION.run)
        expect(buttons(host)).toContain('Run')
    })
})

describe('DevTool: Preview Prompt 칸(원본 242-268행)', () => {
    it('chat 이면 Type 과 Join 만, instruct 면 Instruction Type 이 나온다', async () => {
        const chat = await render({ open: ['Preview Prompt'] })
        expect(chat.got).toContain('Type')
        expect(chat.got).toContain('Join')
        expect(chat.got).not.toContain('Instruction Type')
        expect(chat.got).toContain(DEV_TOOL_ACTION.setPreviewMode)
        expect(chat.got).toContain(DEV_TOOL_ACTION.setPreviewJoin)
        expect(chat.got).toContain(DEV_TOOL_ACTION.preview)

        const instruct = await render({ open: ['Preview Prompt'], local: (state) => { state.previewMode.set('instruct') } })
        expect(instruct.got).toContain('Instruction Type')
        expect(instruct.got).toContain('Custom Jinja')
        expect(instruct.got).toContain(DEV_TOOL_ACTION.setInstructType)
        expect(instruct.got).not.toContain(DEV_TOOL_ACTION.setInstructCustom)

        const jinja = await render({ open: ['Preview Prompt'], local: (state) => { state.previewMode.set('instruct'); state.instructType.set('jinja') } })
        expect(jinja.got).toContain('Custom Jinja')
        expect(jinja.got).toContain(DEV_TOOL_ACTION.setInstructCustom)
    })

    it('Type 의 선택지와 Join 의 선택지가 원본과 같다', async () => {
        const { host } = await render({ open: ['Preview Prompt'] })
        expect(options(selects(host)[0])).toEqual([['chat', 'Chat', true], ['instruct', 'Instruct', false]])
        expect(options(selects(host)[1])).toEqual([['yes', 'With Join', true], ['no', 'Without Join', false], ['prompt', 'As Request', false]])
    })
})

describe('DevTool: Preview Lorebook 칸(원본 270-302행)', () => {
    it('Test Lore 와 Match Sources 단추가 있다', async () => {
        const { got } = await render({ open: ['Preview Lorebook'] })
        expect(got).toContain(DEV_TOOL_ACTION.testLore)
        expect(got).toContain(DEV_TOOL_ACTION.matchSources)
        expect(got).toContain('Test Lore')
        expect(got).toContain('Match Sources')
    })
})
