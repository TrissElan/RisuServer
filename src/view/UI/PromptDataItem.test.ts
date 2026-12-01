import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { createTestView } from '../core/view.testkit'
import { PromptDataItem } from './PromptDataItem'
import type { PromptDataItemProps } from './PromptDataItem'

// 기대 HTML 은 원본 reference/src/lib/UI/PromptDataItem.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiMainPrompt.test.ts.
const win = createJsdomWindow()
type Item = Record<string, unknown>

async function render(item: Item, extra: Partial<PromptDataItemProps> = {}, settings: Record<string, unknown> = {}) {
    const t = createTestView({ db: { language: 'en', hotkeys: [], promptSettings: { sendChatAsSystem: false, ...settings } } as never })
    const got = (await PromptDataItem({ promptItem: item as never, currentIndex: 2, isOpened: true, ...extra }, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

const labels = (host: Element) => Array.from(host.querySelectorAll('span')).map((s) => s.textContent)
const selects = (host: Element) => Array.from(host.querySelectorAll('select'))
const options = (select: Element) => Array.from(select.querySelectorAll('option')).map((o) => [o.getAttribute('value'), o.textContent, o.hasAttribute('selected')])

describe('PromptDataItem: 항목 종류마다 보이는 칸(원본 280-372행)', () => {
    it('plain: 이름, 종류, 특별 종류, 프롬프트, 역할', async () => {
        const { host } = await render({ type: 'plain', type2: 'main', text: 'hi', role: 'bot' })
        expect(labels(host).filter((s) => s !== '')).toEqual(['Plain Prompt', 'Name', 'Type ', 'Special Type', 'Prompt', 'Role'])
        expect(selects(host).map((s) => options(s)[0][0])).toEqual(['plain', 'normal', 'user'])
        expect(options(selects(host)[1])).toEqual([['normal', 'No Special Type', false], ['main', 'Main Prompt', true], ['globalNote', 'Global Note', false]])
        expect(options(selects(host)[2]).find((o) => o[2])?.[0]).toBe('bot')
        expect(host.querySelector('textarea')?.textContent).toBe('hi')
    })

    it('jailbreak 와 cot 도 같은 칸을 가진다', async () => {
        for (const type of ['jailbreak', 'cot']) {
            const { host } = await render({ type, type2: 'normal', text: '', role: 'system' }, {}, { customChainOfThought: true })
            expect(selects(host)).toHaveLength(3)
            expect(host.querySelectorAll('textarea')).toHaveLength(1)
        }
    })

    it('종류 칸의 목록: cot 는 customChainOfThought 가 켜져 있을 때만', async () => {
        const off = await render({ type: 'plain', type2: 'normal', text: '', role: 'system' })
        expect(options(selects(off.host)[0]).map((o) => o[0])).toEqual(['plain', 'jailbreak', 'chat', 'persona', 'description', 'authornote', 'lorebook', 'memory', 'postEverything', 'chatML', 'cache'])
        const on = await render({ type: 'plain', type2: 'normal', text: '', role: 'system' }, {}, { customChainOfThought: true })
        expect(options(selects(on.host)[0]).map((o) => o[0]).at(-1)).toBe('cot')
        expect(options(selects(on.host)[0]).find((o) => o[2])?.[0]).toBe('plain')
    })

    it('chatML: 프롬프트 글 칸만', async () => {
        const { host } = await render({ type: 'chatML', text: 'x' })
        expect(selects(host)).toHaveLength(1)
        expect(host.querySelectorAll('textarea')).toHaveLength(1)
        expect(labels(host).filter((s) => s !== '')).toEqual(['ChatML', 'Name', 'Type ', 'Prompt'])
    })

    it('cache: 깊이와 역할(all, user, assistant, system)', async () => {
        const { host } = await render({ type: 'cache', name: 'C', depth: 4, role: 'assistant' })
        expect((host.querySelector('input[type="number"]') as HTMLInputElement).getAttribute('value')).toBe('4')
        expect(options(selects(host)[1]).map((o) => o[0])).toEqual(['all', 'user', 'assistant', 'system'])
        expect(options(selects(host)[1]).find((o) => o[2])?.[0]).toBe('assistant')
    })

    it('chat: 범위 시작과 끝, 채팅 끝까지(체크), 고급(체크)', async () => {
        const { host } = await render({ type: 'chat', rangeStart: 1, rangeEnd: 'end' })
        const numbers = Array.from(host.querySelectorAll('input[type="number"]')) as HTMLInputElement[]
        expect(numbers).toHaveLength(2)
        expect(numbers[1].hasAttribute('disabled')).toBe(true)
        expect(numbers[1].getAttribute('value')).toBe('0')
        const boxes = Array.from(host.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[]
        expect(boxes.map((b) => b.hasAttribute('checked'))).toEqual([true, true])
        expect(host.textContent).toContain('Until Chat End')
        expect(host.textContent).toContain('Advanced')
    })

    it('chat: rangeEnd 가 숫자이면 끝 칸이 켜지고 체크가 꺼진다. sendChatAsSystem 이면 한 칸 더', async () => {
        const plain = await render({ type: 'chat', rangeStart: 1, rangeEnd: 6 })
        const numbers = Array.from(plain.host.querySelectorAll('input[type="number"]')) as HTMLInputElement[]
        expect(numbers[1].hasAttribute('disabled')).toBe(false)
        expect(numbers[1].getAttribute('value')).toBe('6')
        expect(plain.host.querySelectorAll('input[type="checkbox"]')).toHaveLength(2)
        const sys = await render({ type: 'chat', rangeStart: 1, rangeEnd: 6, chatAsOriginalOnSystem: true }, {}, { sendChatAsSystem: true })
        expect(sys.host.querySelectorAll('input[type="checkbox"]')).toHaveLength(3)
    })

    it('chat: rangeStart 가 -1000 이면 범위 칸 없이 고급 체크(꺼짐)만', async () => {
        const { host } = await render({ type: 'chat', rangeStart: -1000, rangeEnd: 'end' })
        expect(host.querySelectorAll('input[type="number"]')).toHaveLength(0)
        const boxes = Array.from(host.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[]
        expect(boxes).toHaveLength(1)
        expect(boxes[0].hasAttribute('checked')).toBe(false)
    })

    it('authornote: 기본 글, 안쪽 형식 체크, 블록 역할', async () => {
        const { host } = await render({ type: 'authornote', defaultText: 'd' })
        expect(labels(host).filter((s) => s !== '')).toEqual(["Author's Note", 'Name', 'Type ', 'Default Prompt', 'Custom Inner Format ', 'Role'])
        expect(host.querySelectorAll('input[type="text"]')).toHaveLength(2)
        expect(host.querySelectorAll('textarea')).toHaveLength(0)
    })

    it('persona, description, memory: 안쪽 형식이 있으면 글칸과 켜진 체크가 나온다. role2 가 없으면 system 이 골라진다', async () => {
        for (const type of ['persona', 'description', 'memory']) {
            const { host } = await render({ type, innerFormat: '{{slot}}' })
            expect(host.querySelectorAll('textarea')).toHaveLength(1)
            expect((host.querySelector('input[type="checkbox"]') as HTMLInputElement).hasAttribute('checked')).toBe(true)
            const role = selects(host).at(-1)!
            expect(options(role).find((o) => o[2])?.[0]).toBe('system')
        }
    })

    it('innerFormat 이 빈 글이면 없는 것으로 본다', async () => {
        const { host } = await render({ type: 'memory', innerFormat: '' })
        expect(host.querySelectorAll('textarea')).toHaveLength(0)
        expect((host.querySelector('input[type="checkbox"]') as HTMLInputElement).hasAttribute('checked')).toBe(false)
    })

    it('lorebook, postEverything: 이름과 종류 칸뿐', async () => {
        for (const type of ['lorebook', 'postEverything']) {
            const { host } = await render({ type })
            expect(selects(host)).toHaveLength(1)
            expect(host.querySelectorAll('textarea, input[type="number"], input[type="checkbox"]')).toHaveLength(0)
        }
    })
})

describe('PromptDataItem: 헤더', () => {
    it('이름이 있으면 이름, 없으면 종류의 이름(원본 64-123행)', async () => {
        const names: [Item, string][] = [
            [{ type: 'plain', name: 'N <x>' }, 'N &lt;x&gt;'],
            [{ type: 'plain' }, 'Plain Prompt'],
            [{ type: 'jailbreak' }, 'Jailbreak Prompt'],
            [{ type: 'chat' }, 'Chat'],
            [{ type: 'persona' }, 'Persona Prompt'],
            [{ type: 'description' }, 'Character Description'],
            [{ type: 'authornote' }, 'Author&#39;s Note'],
            [{ type: 'lorebook' }, 'Lorebook'],
            [{ type: 'memory' }, 'Supa/HypaMemory'],
            [{ type: 'postEverything' }, 'End-Injected Prompts'],
            [{ type: 'cot' }, 'Chain of Thoughts'],
            [{ type: 'chatML' }, 'ChatML'],
            [{ type: 'cache' }, ''],
        ]
        for (const [item, expected] of names) {
            const { got } = await render(item, { isOpened: false })
            expect(got, JSON.stringify(item)).toContain(`<span>${expected}</span><div class="flex flex-1 justify-end">`)
        }
    })

    it('닫혀 있으면 헤더만, 끌리는 중이면 opacity-50 scale-95', async () => {
        const closed = await render({ type: 'plain' }, { isOpened: false })
        expect(closed.host.querySelectorAll('select, input, textarea')).toHaveLength(0)
        expect(closed.got).not.toContain('opacity-50')
        const dragging = await render({ type: 'plain' }, { isOpened: false, isDragging: true })
        expect(dragging.got).toContain('class="flex flex-col border border-selected p-4 rounded-md bg-darkbg transition-all duration-200 opacity-50 scale-95"')
    })

    it('맨 위 줄: 끌 수 있고, drop 은 동작으로, dragover 는 막고 멈춘다', async () => {
        const { host } = await render({ type: 'plain' }, { isOpened: false, onDrop: { name: 'test/P.svelte#drop' } })
        const top = host.querySelector('[role="doc-pagebreak"]')!
        expect(top.getAttribute('class')).toBe('first:mt-0 w-full h-2')
        expect(top.getAttribute('draggable')).toBe('true')
        expect(top.getAttribute('data-act-drop')).toBe('lib/UI/PromptDataItem.svelte#drop')
        expect(JSON.parse(top.getAttribute('data-args-drop')!)).toEqual({ onDrop: { name: 'test/P.svelte#drop' } })
        expect(top.getAttribute('data-fields-drop')).toBe('dataTransferTypes')
        expect(top.hasAttribute('data-prevent-drop') && top.hasAttribute('data-stop-drop')).toBe(true)
        expect(top.hasAttribute('data-prevent-dragover') && top.hasAttribute('data-stop-dragover')).toBe(true)
    })

    it('헤더: 끌 수 있고 style 이 cursor: grab, dragstart·dragend·click 동작', async () => {
        const { host } = await render({ type: 'plain' }, {
            isOpened: false, draggedIndex: 5, openedItemIndices: new Set([1, 4]), bindDraggedIndex: { name: 'test/P.svelte#dragged' }, bindDragOverIndex: { name: 'test/P.svelte#over' }, bindOpenedItemIndices: { name: 'test/P.svelte#opened' },
        })
        const head = host.querySelector('div[draggable="true"][style]')!
        expect(head.getAttribute('style')).toBe('cursor: grab;')
        expect(head.getAttribute('data-act-dragstart')).toBe('lib/UI/PromptDataItem.svelte#dragStart')
        expect(JSON.parse(head.getAttribute('data-args-dragstart')!)).toEqual({ index: 2, bindDraggedIndex: { name: 'test/P.svelte#dragged' } })
        expect(JSON.parse(head.getAttribute('data-args-dragend')!)).toEqual({ bindDraggedIndex: { name: 'test/P.svelte#dragged' }, bindDragOverIndex: { name: 'test/P.svelte#over' } })
        expect(JSON.parse(head.getAttribute('data-args')!)).toEqual({ index: 2, isOpened: false, openedItemIndices: [1, 4], bindOpenedItemIndices: { name: 'test/P.svelte#opened' } })
        // 바깥 칸의 dragover 는 끌고 있는 순번을 싣는다
        const box = host.querySelector('div.border-selected')!
        expect(JSON.parse(box.getAttribute('data-args-dragover')!)).toEqual({ index: 2, draggedIndex: 5, bindDragOverIndex: { name: 'test/P.svelte#over' } })
        expect(box.getAttribute('data-fields-dragover')).toBe('dataTransferTypes,clientY')
    })

    it('삭제, 아래로, 위로 단추: 부모의 동작 참조를 달고 이벤트 전달을 막는다. 참조가 없으면 막기만 한다', async () => {
        const { host } = await render({ type: 'plain' }, { isOpened: false, onRemove: { name: 'test/P.svelte#remove', args: { i: 1 } }, moveDown: { name: 'test/P.svelte#down' } })
        const buttons = Array.from(host.querySelectorAll('button'))
        expect(buttons.map((b) => b.getAttribute('data-act'))).toEqual(['test/P.svelte#remove', 'test/P.svelte#down', null])
        expect(buttons.every((b) => b.hasAttribute('data-stop'))).toBe(true)
        expect(buttons[0].getAttribute('data-args')).toBe('{"i":1}')
        expect(buttons.map((b) => b.querySelector('svg')?.getAttribute('class'))).toEqual(['lucide-icon lucide lucide-x', 'lucide-icon lucide lucide-arrow-down', 'lucide-icon lucide lucide-arrow-up'])
    })
})

describe('PromptDataItem: 입력 칸이 부르는 동작과 인자', () => {
    it('모든 입력 칸은 항목의 순번(currentIndex)을 인자로 싣는다', async () => {
        const { host } = await render({ type: 'chat', rangeStart: 1, rangeEnd: 4, chatAsOriginalOnSystem: false }, {}, { sendChatAsSystem: true })
        const acts = new Set<string>()
        for (const el of Array.from(host.querySelectorAll('[data-act], [data-act-input], [data-act-change]'))) {
            for (const attr of el.getAttributeNames().filter((n) => n.startsWith('data-act'))) {
                acts.add(el.getAttribute(attr)!)
            }
        }
        expect([...acts].some((a) => a.startsWith('lib/UI/PromptDataItem.svelte#'))).toBe(true)
        const typeSelect = selects(host)[0]
        expect(typeSelect.getAttribute('data-act-change')).toBe('lib/UI/PromptDataItem.svelte#setType')
        expect(JSON.parse(typeSelect.getAttribute('data-args-change')!)).toEqual({ index: 2 })
        const name = host.querySelector('input[type="text"]')!
        expect(name.getAttribute('data-act-input')).toBe('lib/UI/PromptDataItem.svelte#setName')
    })

    it('블록 역할 칸은 bind 가 아니라 onchange 이다(setRole2)', async () => {
        const { host } = await render({ type: 'persona' })
        const role = selects(host).at(-1)!
        expect(role.getAttribute('data-act-change')).toBe('lib/UI/PromptDataItem.svelte#setRole2')
    })

    it('채팅 끝까지 체크 칸은 지금 상태에 따라 반대 값을 인자로 싣는다', async () => {
        const end = await render({ type: 'chat', rangeStart: 1, rangeEnd: 'end' })
        const endBox = end.host.querySelector('input[type="checkbox"]')!
        expect(JSON.stringify(JSON.parse(endBox.getAttribute('data-args-change')!).onChange)).toBe(JSON.stringify({ name: 'lib/UI/PromptDataItem.svelte#setUntilChatEnd', args: { index: 2, untilEnd: false } }))
        const num = await render({ type: 'chat', rangeStart: 1, rangeEnd: 3 })
        const numBox = num.host.querySelector('input[type="checkbox"]')!
        expect(JSON.parse(numBox.getAttribute('data-args-change')!).onChange.args).toEqual({ index: 2, untilEnd: true })
    })
})
