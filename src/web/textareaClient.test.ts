// client/textarea.js(textarea-* verb 네 개)를 jsdom 에 올려, 원본 TextAreaInput.svelte 와 highlight.ts 의 브라우저 동작과 같은지 확인한다.
// 요소 속성은 src/view/UI/GUI/TextAreaInput.ts 가 단 것과 같은 acts() 로 만든다.
//
// 강조 범위의 기대값: 원본 reference/src/ts/gui/highlight.ts 의 highlighter 를 같은 입력에 한 번 실행해 얻은 값이다. 이 시험이 reference/ 를 직접 불러오지 않는 이유:
//  - src 아래 파일이 src 밖(reference/)을 가져오면 npm run deps 가 unresolved 로 막는다.
//  - AGENTS.md 도구 > reference/ 를 읽는 것은 parity/ 의 테스트뿐이다.
// 그래서 원본을 실행해 얻은 값을 여기에 적었다. 원본을 매번 실행해 비교하는 시험은 parity/ 에 둘 일이다(보고에 적었다).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { acts, regionClose, regionOpen } from '../view/core'
import { TEXTAREA_ACTION } from '../view/UI/GUI/TextAreaInput'
import { createTestBrowser, sleep } from './clientBrowser.testkit'
import type { TestBrowser } from './clientBrowser.testkit'

const open: TestBrowser[] = []

afterEach(() => {
    for (const b of open.splice(0)) {
        b.close()
    }
})

const FILES = ['morph.js', 'elements.js', 'regions.js', 'commands.js', 'verbs.js', 'actions.js'] as const
const TEXTAREA_JS = readFileSync(path.resolve('client', 'textarea.js'), 'utf8')

interface FakeHighlights {
    store: Map<string, { ranges: Range[] }>
}

// highlights: CSS Highlight API 를 흉내 낼지(jsdom 에는 없다)
function browser(html: string, options: { highlights?: FakeHighlights, userAgent?: string } = {}): TestBrowser {
    const b = createTestBrowser({
        files: [...FILES],
        html,
        handler: () => ({ json: { status: 'done', sync: null } }),
        beforeLoad: (win) => {
            if (options.highlights) {
                const store = options.highlights.store
                Object.defineProperty(win, 'CSS', { value: { highlights: { set: (key: string, value: { ranges: Range[] }) => store.set(key, value) } }, configurable: true })
                Object.defineProperty(win, 'Highlight', {
                    value: class { ranges: Range[]; constructor(...ranges: Range[]) { this.ranges = ranges } },
                    configurable: true,
                })
            }
            if (options.userAgent) {
                Object.defineProperty(win.navigator, 'userAgent', { value: options.userAgent, configurable: true })
            }
            // jsdom 의 Range 에는 위치를 재는 함수가 없다. 글자 끝이 (20, 30) 에 있다고 둔다.
            win.Range.prototype.getBoundingClientRect = () => ({ top: 30, left: 20 })
        },
    })
    open.push(b)
    b.win.eval(TEXTAREA_JS)
    b.win.RisuClient.actions.install()
    return b
}

// TextAreaInput.ts 의 contenteditable 갈래와 같은 속성을 단 요소 구조
function richHtml(text: string, instance = 'i1'): string {
    const common = { instance, bind: null, onInput: null, onchange: null, optimized: true, popupLanguage: 'markdown' }
    const handlers = acts(
        { name: TEXTAREA_ACTION.richKeydown, event: 'keydown', args: common, client: 'textarea-keydown' },
        { name: TEXTAREA_ACTION.richInput, event: 'input', value: 'text', args: common, client: 'textarea-autocomplete' },
        { name: TEXTAREA_ACTION.richChange, event: 'change', value: 'text', args: common },
        { name: '', event: 'render', client: 'textarea-highlight', clientArg: instance },
    ).html
    const focusout = acts({ name: '', event: 'focusout', client: 'textarea-hide-autocomplete' }).html
    return `<div id="root"${focusout}><div id="f" contenteditable="true" role="textbox" tabindex="0"${handlers}>${text}</div><div id="ac" class="hidden absolute z-100 bg-bgcolor border border-darkborderc p-2 flex-col" data-morph-skip=""></div></div>`
}

const el = (b: TestBrowser, id: string) => b.doc.getElementById(id)!
const buttons = (b: TestBrowser) => Array.from(el(b, 'ac').children).map((c) => c.textContent)

function caret(b: TestBrowser, node: Node, offset: number): void {
    const range = b.doc.createRange()
    range.setStart(node, offset)
    range.collapse(true)
    const sel = b.win.getSelection()
    sel.removeAllRanges()
    sel.addRange(range)
}

function input(b: TestBrowser, target: Element = el(b, 'f')): void {
    target.dispatchEvent(new b.win.Event('input', { bubbles: true }))
}

function key(b: TestBrowser, k: string): KeyboardEvent {
    const e = new b.win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
    el(b, 'f').dispatchEvent(e)
    return e
}

// "{{" 뒤 글자 qText 를 친 상태로 만들고 input 을 일으킨다
function typeCbs(b: TestBrowser, before: string): void {
    const f = el(b, 'f')
    f.textContent = before
    caret(b, f.firstChild!, before.length)
    input(b)
}

describe('textarea-autocomplete (원본 autoComplete)', () => {
    it("'{{' 뒤 글자로 시작하는 CBS 이름을 원본 순서대로 목록에 띄우고, 글자 끝 위치 아래에 보인다", () => {
        const b = browser(richHtml(''))
        typeCbs(b, 'hello {{ch')
        // 원본 AllCBS(normalCBS 다음 params 이름 + ':' 다음 nestedCBS) 가운데 'ch' 로 시작하는 것
        expect(buttons(b)).toEqual(['char', 'char_persona', 'char_desc', 'chat_index'])
        const ac = el(b, 'ac') as HTMLElement
        expect(ac.style.display).toBe('flex')
        // top = rect.top - 바깥 요소 top + 15, left = rect.left - 바깥 요소 left
        expect(ac.style.top).toBe('45px')
        expect(ac.style.left).toBe('20px')
    })

    it('목록은 10개까지이고 첫 단추만 선택 표시(text-blue-500)가 붙는다', () => {
        const b = browser(richHtml(''))
        typeCbs(b, '{{')
        expect(buttons(b)).toEqual([
            'char', 'user', 'char_persona', 'description', 'char_desc', 'example_dialogue', 'previous_char_chat', 'lastcharmessage', 'previous_user_chat', 'lastusermessage',
        ])
        const classes = Array.from(el(b, 'ac').children).map((c) => c.className)
        expect(classes[0]).toContain('text-blue-500')
        expect(classes[1]).not.toContain('text-blue-500')
        expect(classes[0]).toContain('w-full text-left py-1 px-2 bg-bgcolor')
    })

    it("매개변수를 받는 이름은 ':' 가 붙어 목록에 나온다", () => {
        const b = browser(richHtml(''))
        typeCbs(b, '{{getv')
        expect(buttons(b)).toEqual(['getvar:'])
    })

    it("'{{' 가 없거나 맞는 이름이 없으면 목록을 숨긴다", () => {
        const b = browser(richHtml(''))
        typeCbs(b, '{{ch')
        expect(buttons(b).length).toBe(4)
        typeCbs(b, 'no braces')
        expect(buttons(b)).toEqual([])
        expect((el(b, 'ac') as HTMLElement).style.display).toBe('none')
        typeCbs(b, '{{zzzz')
        expect(buttons(b)).toEqual([])
        expect((el(b, 'ac') as HTMLElement).style.display).toBe('none')
    })

    it('글자 끝 위치를 잴 수 없으면(위·왼쪽이 0) 숨긴다', () => {
        const b = browser(richHtml(''))
        b.win.Range.prototype.getBoundingClientRect = () => ({ top: 0, left: 0 })
        typeCbs(b, '{{ch')
        expect(buttons(b)).toEqual([])
        expect((el(b, 'ac') as HTMLElement).style.display).toBe('none')
    })

    it('모바일 User-Agent 에서는 목록을 띄우지 않는다', () => {
        const b = browser(richHtml(''), { userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile' })
        typeCbs(b, '{{ch')
        expect(buttons(b)).toEqual([])
    })
})

describe('textarea-keydown (원본 handleKeyDown)', () => {
    it('ArrowDown·ArrowUp 으로 고르는 칸이 바뀌고(끝에서 멈춘다) 기본 동작은 막는다', () => {
        const b = browser(richHtml(''))
        typeCbs(b, '{{ch')
        const blue = () => Array.from(el(b, 'ac').children).map((c) => c.className.includes('text-blue-500'))
        expect(blue()).toEqual([true, false, false, false])
        expect(key(b, 'ArrowDown').defaultPrevented).toBe(true)
        expect(blue()).toEqual([false, true, false, false])
        key(b, 'ArrowDown')
        key(b, 'ArrowDown')
        key(b, 'ArrowDown')
        expect(blue()).toEqual([false, false, false, true])
        expect(key(b, 'ArrowUp').defaultPrevented).toBe(true)
        expect(blue()).toEqual([false, false, true, false])
        key(b, 'ArrowUp')
        key(b, 'ArrowUp')
        key(b, 'ArrowUp')
        expect(blue()).toEqual([true, false, false, false])
    })

    it("Enter 는 고른 이름을 '{{이름}}' 으로 넣고 목록을 닫고 input·change 를 일으킨다", () => {
        const b = browser(richHtml(''))
        typeCbs(b, 'hello {{ch')
        key(b, 'ArrowDown')
        const events: string[] = []
        el(b, 'f').addEventListener('input', () => events.push('input'))
        el(b, 'f').addEventListener('change', () => events.push('change'))
        const e = key(b, 'Enter')
        expect(e.defaultPrevented).toBe(true)
        expect(el(b, 'f').textContent).toBe('hello {{char_persona}}')
        expect(buttons(b)).toEqual([])
        expect((el(b, 'ac') as HTMLElement).style.display).toBe('none')
        expect(events).toEqual(['input', 'change'])
        // 넣은 글 바로 뒤에 커서가 있다
        const sel = b.win.getSelection()
        expect(sel.anchorNode).toBe(el(b, 'f').firstChild)
        expect(sel.anchorOffset).toBe('hello {{char_persona}}'.length)
    })

    it("Tab 도 Enter 처럼 넣는다. ':' 로 끝나는 이름은 '{{이름::', '#' 로 시작하는 이름은 '{{이름 ' 으로 넣는다", () => {
        const b = browser(richHtml(''))
        typeCbs(b, '{{getva')
        expect(key(b, 'Tab').defaultPrevented).toBe(true)
        expect(el(b, 'f').textContent).toBe('{{getvar::')
        typeCbs(b, '{{#i')
        expect(buttons(b)).toEqual(['#if', '#if_pure '])
        key(b, 'Enter')
        expect(el(b, 'f').textContent).toBe('{{#if ')
    })

    it('커서 뒤의 글은 그대로 두고 앞의 {{ 부터 바꾼다', () => {
        const b = browser(richHtml(''))
        const f = el(b, 'f')
        f.textContent = 'a {{ch tail'
        caret(b, f.firstChild!, 'a {{ch'.length)
        input(b)
        key(b, 'Enter')
        expect(f.textContent).toBe('a {{char}} tail')
    })

    it('Escape 는 목록만 닫고 기본 동작은 막지 않는다', () => {
        const b = browser(richHtml(''))
        typeCbs(b, '{{ch')
        const e = key(b, 'Escape')
        expect(e.defaultPrevented).toBe(false)
        expect(buttons(b)).toEqual([])
        expect((el(b, 'ac') as HTMLElement).style.display).toBe('none')
    })

    it('목록이 없을 때 Enter 는 줄바꿈 글자를 넣는다(커서 뒤가 비면 원본처럼 줄바꿈이 하나 더 붙는다)', () => {
        const b = browser(richHtml('ab'))
        const f = el(b, 'f')
        caret(b, f.firstChild!, 1)
        const e = key(b, 'Enter')
        expect(e.defaultPrevented).toBe(true)
        expect(f.textContent).toBe('a\nb')
        // 글 끝에서는 원본의 `if (afterStr == "") afterStr = "\n"` 때문에 줄바꿈이 둘이 된다
        const g = browser(richHtml('ab'))
        const gf = el(g, 'f')
        caret(g, gf.firstChild!, 2)
        key(g, 'Enter')
        expect(gf.textContent).toBe('ab\n\n')
    })

    it('Enter 는 stopPropagation 을 불러 위쪽 요소의 keydown 동작을 막고, 다른 키는 막지 않는다', async () => {
        const html = `<div${acts({ name: 'o#outer', event: 'keydown' }).html}>${richHtml('ab')}</div>`
        const b = browser(html)
        caret(b, el(b, 'f').firstChild!, 1)
        key(b, 'Enter')
        await sleep(30)
        let names = b.requests.map((r) => (r.body as { name: string }).name)
        expect(names).toContain(TEXTAREA_ACTION.richKeydown)
        expect(names).not.toContain('o#outer')
        key(b, 'a')
        await sleep(30)
        names = b.requests.map((r) => (r.body as { name: string }).name)
        expect(names).toContain('o#outer')
    })

    it('목록이 있는 동안 서버로 가는 richKeydown 동작은 그대로 간다(원본의 onInput())', async () => {
        const b = browser(richHtml(''))
        typeCbs(b, '{{ch')
        key(b, 'ArrowDown')
        await sleep(30)
        expect(b.requests.some((r) => (r.body as { name: string }).name === TEXTAREA_ACTION.richKeydown)).toBe(true)
    })
})

describe('textarea-hide-autocomplete (원본 onfocusout)', () => {
    it('입력 칸 안에서 focusout 이 일어나면 목록을 숨기고 비운다', () => {
        const b = browser(richHtml(''))
        typeCbs(b, '{{ch')
        expect(buttons(b).length).toBe(4)
        el(b, 'f').dispatchEvent(new b.win.FocusEvent('focusout', { bubbles: true }))
        expect(buttons(b)).toEqual([])
        expect((el(b, 'ac') as HTMLElement).style.display).toBe('none')
    })

    it('목록 단추를 누르면 그 이름을 넣는다', () => {
        const b = browser(richHtml(''))
        typeCbs(b, '{{ch')
        ;(el(b, 'ac').children[3] as HTMLElement).click()
        expect(el(b, 'f').textContent).toBe('{{chat_index}}')
    })
})

describe('textarea-highlight (원본 highlighter)', () => {
    // 원본 highlighter 를 같은 글에 실행해 얻은 칠하기: { 종류: ['글|시작-끝', ...] }. 끝 위치는 글자 단위 offset 이다.
    const ORIGINAL: Array<{ html: string, expected: Record<string, string[]> }> = [
        {
            html: '{{char}} hi {{random::1}} {{// note}} {{personality}} {{raw::x}} {{#if {{getvar::a}}}}x{{/if}} {{unknown}}',
            expected: {
                cbsnest1: ['{{char}}|0-8', '{{random::1}}|12-25', '{{#if {{|65-73', 'a}}}}|81-86', '{{/if}}|87-94'],
                comment: ['{{// note}}|26-37'],
                deprecated: ['{{personality}}|38-53'],
                cbsdisplay: ['{{raw::x}}|54-64'],
                cbsnest2: ['{{getvar::a}}|71-84'],
            },
        },
        {
            html: '@@depth @@@activate &lt;CHAR&gt; @@end @@@@@@user &lt;bot&gt;',
            expected: {
                deprecated: ['<CHAR>|20-26', '<bot>|44-49', '@@end|27-32', '@@@user|36-43'],
                decorator: ['@@depth|0-7', '@@@activate|8-19'],
            },
        },
        {
            // 글 노드가 둘로 갈라진 경우(범위가 두 노드에 걸쳐 둘로 나뉜다), 대문자, 쓰지 않는 이름
            html: 'a {{ch<b>a</b>r}} b {{CHAR}} {{Pow::2}}',
            expected: {
                cbsnest1: ['{{ch|2-6', 'r}}|0-3', '{{CHAR}}|6-14'],
                deprecated: ['{{Pow::2}}|15-25'],
            },
        },
        {
            html: '{{#each {{array_element::x}}}} {{/each}}{{? 1+1}}{{pick::a}}{{{{user}}}}',
            expected: {
                cbsnest1: ['{{#each {{|0-10', 'x}}}}|25-30', '{{/each}}|31-40', '{{? 1+1}}|40-49', '{{pick::a}}|49-60'],
                cbsnest2: ['{{array_element::x}}|8-28', '{{user}}|62-70'],
            },
        },
        {
            html: '{{unclosed {{char}} }} {{}} }}{{char',
            expected: { cbsnest2: ['{{char}}|11-19'] },
        },
    ]

    function painted(highlights: FakeHighlights): Record<string, string[]> {
        const out: Record<string, string[]> = {}
        for (const [key, value] of highlights.store) {
            out[key] = value.ranges.map((r) => `${r.toString()}|${r.startOffset}-${r.endOffset}`)
        }
        return out
    }

    for (const [index, c] of ORIGINAL.entries()) {
        it(`render 가 원본 highlighter 와 같은 범위를 칠한다 (${index + 1})`, () => {
            const highlights: FakeHighlights = { store: new Map() }
            const b = browser(richHtml(c.html), { highlights })
            b.win.RisuClient.actions.runRender([el(b, 'f')])
            expect(painted(highlights)).toEqual(c.expected)
        })
    }

    it('simpleCBSHighlightParser 가 원본과 같은 [범위, 종류] 를 돌려준다', () => {
        const b = browser(richHtml(''))
        const parsed = b.win.RisuClient.textarea.simpleCBSHighlightParser('{{char}} hi {{random::1}} {{// note}} {{personality}} {{raw::x}}')
        expect(JSON.parse(JSON.stringify(parsed))).toEqual([
            [[0, 8], 'cbsnest1'],
            [[12, 25], 'cbsnest1'],
            [[26, 37], 'comment'],
            [[38, 53], 'deprecated'],
            [[54, 64], 'cbsdisplay'],
        ])
    })

    it('입력 칸마다 따로 범위를 들고 있다가 한꺼번에 칠한다(원본의 highLights 가 id 별인 것과 같다)', () => {
        const highlights: FakeHighlights = { store: new Map() }
        const b = browser(richHtml('{{char}}', 'a'), { highlights })
        const second = b.doc.createElement('div')
        second.innerHTML = richHtml('{{user}}', 'b').replace('id="root"', 'id="rootB"').replace('id="f"', 'id="fB"').replace('id="ac"', 'id="acB"')
        b.doc.body.appendChild(second)
        b.win.RisuClient.actions.runRender([el(b, 'f'), el(b, 'fB')])
        expect(painted(highlights)).toEqual({ cbsnest1: ['{{char}}|0-8', '{{user}}|0-8'] })
    })

    it('입력 칸이 화면에서 떨어지면 그 범위는 다음 칠하기에서 빠진다(원본의 onDestroy 의 removeHighlight)', () => {
        const highlights: FakeHighlights = { store: new Map() }
        const b = browser(richHtml('{{char}}', 'a'), { highlights })
        b.win.RisuClient.actions.runRender([el(b, 'f')])
        const second = b.doc.createElement('div')
        second.innerHTML = richHtml('{{user}}', 'b').replace('id="root"', 'id="rootB"').replace('id="f"', 'id="fB"').replace('id="ac"', 'id="acB"')
        b.doc.body.appendChild(second)
        b.win.RisuClient.actions.runRender([el(b, 'fB')])
        expect(painted(highlights).cbsnest1.length).toBe(2)
        el(b, 'root').remove()
        b.win.RisuClient.actions.runRender([el(b, 'fB')])
        expect(painted(highlights).cbsnest1).toEqual(['{{user}}|0-8'])
    })

    it('글이 바뀌면(input) 1ms 뒤 다시 칠한다(원본의 highlightChange)', async () => {
        const highlights: FakeHighlights = { store: new Map() }
        const b = browser(richHtml('{{char}}'), { highlights })
        b.win.RisuClient.actions.runRender([el(b, 'f')])
        expect(painted(highlights)).toEqual({ cbsnest1: ['{{char}}|0-8'] })
        const f = el(b, 'f')
        f.textContent = '{{personality}}'
        caret(b, f.firstChild!, 3)
        input(b)
        await sleep(30)
        expect(painted(highlights).deprecated).toEqual(['{{personality}}|0-15'])
    })

    it('CSS Highlight API 가 없으면 칠하기만 건너뛴다(오류 없이)', () => {
        const b = browser(richHtml('{{char}}'))
        expect(b.win.CSS && b.win.CSS.highlights).toBeFalsy()
        expect(() => b.win.RisuClient.actions.runRender([el(b, 'f')])).not.toThrow()
        // 자동완성은 그대로 된다
        typeCbs(b, '{{ch')
        expect(buttons(b).length).toBe(4)
    })
})

describe('서버가 영역을 다시 그릴 때(client/morph.js)', () => {
    const area = (text: string) => `<div id="app">${regionOpen('R')}${richHtml(text)}${regionClose('R')}</div><div id="preloading"></div>`
    const apply = (b: TestBrowser, seq: number, text: string) =>
        b.win.RisuClient.regions.apply({ seq, full: false, regions: { R: richHtml(text) } })

    it('초점이 있는 contenteditable 칸의 글과 선택 범위는 그대로이고, 초점이 빠지면 서버 글로 바뀐다', () => {
        const b = browser(area('옛 글'))
        const f = el(b, 'f') as HTMLElement
        f.focus()
        expect(b.doc.activeElement).toBe(f)
        f.textContent = 'abc'
        const textNode = f.firstChild!
        caret(b, textNode, 2)
        expect(apply(b, 1, '옛 글')).toBe(true)
        expect(el(b, 'f')).toBe(f)
        expect(f.textContent).toBe('abc')
        expect(f.firstChild).toBe(textNode)
        const sel = b.win.getSelection()
        expect([sel.anchorNode, sel.anchorOffset]).toEqual([textNode, 2])
        // 속성은 맞춘다
        expect(f.getAttribute('contenteditable')).toBe('true')
        f.blur()
        expect(apply(b, 2, '옛 글')).toBe(true)
        expect(f.textContent).toBe('옛 글')
    })

    it('contenteditable 칸 안쪽 요소에 초점이 있어도 안쪽을 고치지 않는다', () => {
        const b = browser(area('x'))
        const f = el(b, 'f') as HTMLElement
        f.innerHTML = '<span id="in" tabindex="0">typed</span>'
        el(b, 'in').focus()
        expect(b.doc.activeElement).toBe(el(b, 'in'))
        apply(b, 1, '서버 글')
        expect(f.textContent).toBe('typed')
    })

    it('자동완성 목록의 style 과 단추는 영역을 다시 받아도 남는다', () => {
        const b = browser(area(''))
        typeCbs(b, 'hello {{ch')
        const ac = el(b, 'ac') as HTMLElement
        const before = buttons(b)
        expect(before.length).toBeGreaterThan(0)
        expect(ac.style.display).toBe('flex')
        expect(apply(b, 1, '')).toBe(true)
        expect(el(b, 'ac')).toBe(ac)
        expect(ac.style.display).toBe('flex')
        expect(ac.style.top).toBe('45px')
        expect(buttons(b)).toEqual(before)
    })
})
