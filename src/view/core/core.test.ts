import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import fc from 'fast-check'
import { CLIENT_INFO_CHANGE } from '../../app/session/session'
import { createTestSession } from '../../app/session/session.testkit'
import { languageFor } from '../../shared/lang'
import { createViewContext } from './context'
import { createTestView, fakeServices } from './view.testkit'
import { ACTION_ATTRS, CLIENT_EVENTS, CLIENT_VERBS, COALESCED_EVENTS, DEFAULT_DELAY, DOCUMENT_EVENTS, DOM_EVENTS, ELEMENT_MEASURE_KEYS, EVENT_FIELDS, NON_BUBBLING_EVENTS, SYNTHETIC_EVENTS, WINDOW_EVENTS, WINDOW_MEASURE_KEYS, act, acts, item } from './actionAttrs'
import {
    ELEMENT_MEASURE_KEYS as ELEMENT_MEASURE_KEYS_SERVER,
    WINDOW_MEASURE_KEYS as WINDOW_MEASURE_KEYS_SERVER,
    parseInputMeasures,
    parseMeasures,
    requireMeasure,
    requireWindowMeasure,
} from '../../app/actions/core/args'
import { attr, av, classAttr, each, esc, html, join, raw, styleAttr, when, EMPTY } from './html'
import { depMatches, dep, regionId, regionOpen, regionClose, createRegionRegistry, splitRegionContents, replaceRegionContent, neutralizeRegionMarkers, REGION_CLOSE_PREFIX, REGION_ID_PATTERN, REGION_OPEN_PREFIX } from './region'
import { notMoved, NotMovedError } from './notMoved'
import { cleanupSvelte, renderSvelteSource } from './svelte.testkit'
import { escapeHtml, toClass, toStyle } from './svelteAttrs'
import type { Html } from './html'

afterAll(() => cleanupSvelte())

// 같은 마크업을 원본 svelte 로 그린 글과 비교한다(hydration 주석만 지운다).
const strip = (s: string) => s.replace(/<!--[\s\S]*?-->/g, '')
const attrsOf = (s: string) => strip(s).replace(/^<div/, '').replace(/><\/div>$/, '')

describe('이스케이프: svelte 와 같은 규칙', () => {
    it('글 자리는 & < 만, 속성 자리는 & " < 를 바꾼다', async () => {
        const text = `a&b<c>"d'e`
        const got = html`<div title="${av(text)}">${text}</div>`.html
        const original = await renderSvelteSource('<script>let { t } = $props()</script><div title={t}>{t}</div>', undefined, { t: text })
        // html 은 글 자리와 속성 자리 모두 & < > " ' 를 이스케이프한다(AGENTS.md 화면을 만드는 방식). 원본 svelte 는 > 와 ' 를 안 바꾸므로 글이 아니라 브라우저가 푼 뜻으로 맞춘다.
        expect(got).toBe('<div title="a&amp;b&lt;c&gt;&quot;d&#39;e">a&amp;b&lt;c&gt;&quot;d&#39;e</div>')
        const decodedDiv = (s: string) => {
            const el = (new JSDOM(strip(s)) as unknown as { window: { document: Document } }).window.document.querySelector('div')!
            return [el.getAttribute('title'), el.textContent]
        }
        expect(decodedDiv(got)).toEqual(decodedDiv(original))
        expect(escapeHtml(text)).toBe('a&amp;b&lt;c>"d\'e')
        expect(escapeHtml(text, true)).toBe('a&amp;b&lt;c>&quot;d\'e')
    })

    it('null·undefined 는 빈 글, 숫자와 true 는 글로, 배열은 이어 붙인다, raw 는 그대로', () => {
        expect(html`[${null}][${undefined}][${0}][${true}][${false}]`.html).toBe('[][][0][true][]')
        expect(html`${[html`<i>a</i>`, 'b<', 3]}`.html).toBe('<i>a</i>b&lt;3')
        expect(html`${raw('<b>x</b>')}`.html).toBe('<b>x</b>')
        expect(esc('<')).toBe('&lt;')
    })

    it('중첩한 html 은 두 번 이스케이프하지 않는다', () => {
        const inner = html`<b>${'<'}</b>`
        expect(html`<p>${inner}</p>`.html).toBe('<p><b>&lt;</b></p>')
    })
})

describe('attr, classAttr, styleAttr', () => {
    it('attr: null 이면 없고, 불리언 속성은 참일 때 name=""', () => {
        expect(attr('id', undefined).html).toBe('')
        expect(attr('id', 'a"b').html).toBe(' id="a&quot;b"')
        expect(attr('disabled', false, true).html).toBe('')
        expect(attr('disabled', true, true).html).toBe(' disabled=""')
        expect(attr('value', '').html).toBe(' value=""')
    })

    it('class 문자열과 class: 지시문의 순서가 svelte 와 같다', async () => {
        const cases: [string, Record<string, boolean>][] = [
            ['a b', { x: true, y: false, z: true }],
            ['', { x: false }],
            ['a b c', { b: false, d: true }],
            ['px-4 py-2', { 'px-4': false, 'py-2': true, 'px-6': true }],
        ]
        for (const [base, dirs] of cases) {
            const directives = Object.entries(dirs).map(([k, v]) => `class:${k}={${v}}`).join(' ')
            const original = await renderSvelteSource(`<script>let { base } = $props()</script><div class={base} ${directives}></div>`, undefined, { base })
            expect(classAttr(base, dirs).html).toBe(attrsOf(original))
        }
    })

    it('class 에 배열·객체를 주면 clsx 처럼 쓴다', () => {
        expect(classAttr(['a', false, 'b', { c: true, d: false }, null, ['e']]).html).toBe(' class="a b c e"')
        expect(classAttr('').html).toBe('')
    })

    it('style 과 style: 지시문', async () => {
        const original = await renderSvelteSource('<div style="top: 5px; left: 1px" style:width="9px" style:left="2px"></div>')
        expect(styleAttr('top: 5px; left: 1px', { width: '9px', left: '2px' }).html).toBe(attrsOf(original))
        expect(styleAttr(undefined, { width: '' }).html).toBe('')
        expect(toStyle(null)).toBe(null)
        expect(toClass('a', null, { a: false })).toBe(null)
    })
})

describe('each, when, join', () => {
    it('목록과 조건', () => {
        expect(each([1, 2], (n, i) => html`<li>${n}:${i}</li>`).html).toBe('<li>1:0</li><li>2:1</li>')
        expect(each(null, () => 'x').html).toBe('')
        expect(when(0, () => html`x`)).toBe(EMPTY)
        expect(when(1, () => html`x`).html).toBe('x')
        expect(join(['a', html`<b/>`]).html).toBe('a<b/>')
    })
})

describe('동작 표시(act, acts)', () => {
    it('click 은 접미사 없이, 다른 이벤트는 -이벤트를 붙인다', () => {
        expect(act({ name: 'a/B.svelte#go', args: { i: 1 } }).html).toBe(' data-act="a/B.svelte#go" data-args="{&quot;i&quot;:1}"')
        expect(act({ name: 'a/B.svelte#go', event: 'input', value: 'self' }).html).toBe(' data-act-input="a/B.svelte#go" data-val-input="self"')
    })

    it('키 조건, prevent, stop, fields, client', () => {
        const out = act({ name: 'a/B.svelte#go', event: 'keydown', keys: ['Enter', '^ctrl+alt+x'], prevent: true, stop: true, fields: ['key', 'ctrlKey'], client: 'copy-text', clientArg: 'a"b' }).html
        expect(out).toBe(' data-act-keydown="a/B.svelte#go" data-fields-keydown="key,ctrlKey" data-key-keydown="Enter,^ctrl+alt+x" data-prevent-keydown data-stop-keydown data-client-keydown="copy-text" data-client-arg-keydown="a&quot;b"')
    })

    it('동작 이름 없이 브라우저 일만 달 수 있다', () => {
        expect(act({ name: '', stop: true }).html).toBe(' data-stop')
        expect(act({ name: '', event: 'render', client: 'focus' }).html).toBe(' data-client-render="focus"')
    })

    it('이름 모양이 틀리면 던지고, 같은 이벤트를 두 번 달면 던진다', () => {
        expect(() => act({ name: 'bad name' })).toThrow('동작 이름 모양이 틀렸다')
        expect(() => act({ name: 'a#b', event: 'Click' })).toThrow('이벤트 이름')
        expect(() => acts({ name: 'a#b' }, { name: 'a#c' })).toThrow('같은 이벤트')
        expect(acts({ name: 'a#b' }, false, null, { name: 'a#c', event: 'change' }).html).toBe(' data-act="a#b" data-act-change="a#c"')
    })
})

describe('영역', () => {
    it('dep 이름과 맞춤', () => {
        expect(dep.shared('x')).toBe('shared:x')
        expect(depMatches('alertStore', 'alertStore')).toBe(true)
        expect(depMatches('alertStore', 'other')).toBe(false)
        const local = dep.local('lib/A.svelte')
        expect(depMatches(local, 'local:' + JSON.stringify(['lib/A.svelte', 'x', null]))).toBe(true)
        expect(depMatches(local, 'local:' + JSON.stringify(['lib/B.svelte', 'x', null]))).toBe(false)
        expect(depMatches(local, 'local:' + JSON.stringify(['lib/A.svelteX', 'x', null]))).toBe(false)
        // DB: 필드를 모르는 알림은 모든 필드 의존에 맞고, 필드 알림은 DB 전체 의존에 맞는다
        expect(depMatches(dep.dbField('a'), 'DBState')).toBe(true)
        expect(depMatches(dep.dbField('a'), 'DBState.b')).toBe(false)
        expect(depMatches(dep.db, 'DBState.b')).toBe(true)
    })

    it('regionId', () => {
        expect(regionId('App.svelte')).toBe('App.svelte')
        expect(regionId('lib/Chat.svelte', 'a b')).toBe('lib/Chat.svelte/a@20b')
        expect(() => regionId('bad id')).toThrow('영역 id')
    })

    it('registry.affected 는 바깥 영역만 돌려준다', async () => {
        const r = createRegionRegistry<string>()
        r.register({ id: 'outer', deps: ['a'], parent: null, render: async () => 'o' })
        r.register({ id: 'inner', deps: ['a', 'b'], parent: 'outer', render: async () => 'i' })
        r.register({ id: 'other', deps: ['b'], parent: null, render: async () => 'x' })
        expect(r.affected(['a'])).toEqual(['outer'])
        expect(r.affected(['b'])).toEqual(['inner', 'other'])
        expect(r.affected(['c'])).toEqual([])
        expect(await r.render('inner')).toBe('i')
        expect(await r.render('nope')).toBe(null)
    })

    it('dep.clientInfo: ClientInfo(언어 등)가 바뀌면 그 조건을 건 영역만 다시 그려진다', async () => {
        const { ctx, session } = createTestView()
        await ctx.region('Lang', [dep.clientInfo], async () => html`<i>lang</i>`)
        await ctx.region('Other', ['alertStore'], async () => html`<i>other</i>`)
        expect(dep.clientInfo).toBe(CLIENT_INFO_CHANGE)
        const seen: string[][] = []
        session.subscribe((change) => { seen.push([...change.names]) })
        const info = session.clientInfo()
        session.updateClientInfo({ ...info, language: info.language === 'ko-KR' ? 'en-US' : 'ko-KR' })
        await Promise.resolve()
        const names = seen.flat()
        expect(names).toContain('clientInfo')
        expect(ctx.regions.affected(names)).toEqual(['Lang'])
    })

    it('ctx.region 은 주석 표시로 감싸고 목록에 올린다. 안쪽 영역은 바깥 영역을 부모로 안다', async () => {
        const { ctx } = createTestView()
        const out = await ctx.region('A', ['x'], async (c) => {
            const inner = await c.region('A/b', ['y'], async () => html`<i>b</i>`)
            return html`<p>${inner}</p>`
        })
        expect(out.html).toBe('<!--r:A--><p><!--r:A/b--><i>b</i><!--/r:A/b--></p><!--/r:A-->')
        expect(ctx.regions.get('A/b')?.parent).toBe('A')
        expect(ctx.regions.get('A')?.parent).toBe(null)
        expect(ctx.regions.affected(['y'])).toEqual(['A/b'])
        const again = await ctx.regions.render('A/b')
        expect((again as Html).html).toBe('<i>b</i>')
    })

    it('바깥 영역을 다시 그리면 사라진 안쪽 영역 기록이 지워진다', async () => {
        const { ctx } = createTestView()
        let withInner = true
        await ctx.region('A', [], async (c) => (withInner ? c.region('A/b', [], async () => html`b`) : html`none`))
        expect(ctx.regions.ids().sort()).toEqual(['A', 'A/b'])
        withInner = false
        await ctx.regions.render('A')
        expect(ctx.regions.ids()).toEqual(['A'])
    })

    it('가장 바깥 영역이 지역 상태의 그리기 구간을 열고, 쓰이지 않은 상태를 지운다', async () => {
        const { ctx, session } = createTestView()
        let use = true
        await ctx.region('A', [], async (c) => {
            if (use) {
                c.local.store('A.svelte', 'x', () => 1)
                await c.region('A/b', [], async (cc) => {
                    cc.local.store('B.svelte', 'y', () => 2)
                    return html``
                })
            }
            return html``
        })
        expect(session.local.keys().length).toBe(2)
        use = false
        await ctx.regions.render('A')
        expect(session.local.keys()).toEqual([])
    })

    it('영역 안에서 던져도 그리기 구간이 닫힌다', async () => {
        const { ctx, session } = createTestView()
        await expect(ctx.region('A', [], async () => { throw new Error('x') })).rejects.toThrow('x')
        expect(() => session.local.beginPass('Z').end()).not.toThrow()
    })
})

describe('notMoved', () => {
    it("'아직 옮겨지지 않은 컴포넌트: 이름' 을 던진다", () => {
        expect(() => notMoved('Sidebar')).toThrow('아직 옮겨지지 않은 컴포넌트: Sidebar')
        try {
            notMoved('X')
        } catch (e) {
            expect(e).toBeInstanceOf(NotMovedError)
            expect((e as NotMovedError).componentName).toBe('X')
        }
    })
})

describe('동작 표시 규약 표(actionAttrs)', () => {
    it('delay, detach 는 동작 이름이 있을 때만 쓴다', () => {
        expect(act({ name: 'a/B.svelte#go', event: 'input', value: 'self', delay: 300, detach: true }).html)
            .toBe(' data-act-input="a/B.svelte#go" data-val-input="self" data-delay-input="300" data-detach-input')
        expect(act({ name: 'a/B.svelte#go', delay: 0 }).html).toBe(' data-act="a/B.svelte#go" data-delay="0"')
        expect(act({ name: '', stop: true, delay: 5, detach: true }).html).toBe(' data-stop')
        expect(() => act({ name: 'a#b', delay: -1 })).toThrow('delay')
        expect(() => act({ name: 'a#b', delay: 1.5 })).toThrow('delay')
    })

    it('fields 에 dataTransferTypes 를 쓸 수 있다', () => {
        expect(act({ name: 'App.svelte#dropFile', event: 'drop', prevent: true, fields: ['dataTransferTypes'] }).html)
            .toBe(' data-act-drop="App.svelte#dropFile" data-fields-drop="dataTransferTypes" data-prevent-drop')
        expect(EVENT_FIELDS).toContain('dataTransferTypes')
    })

    it('조건 속성: self, buttons, dragtype 은 이벤트 접미사를 따르고 모양이 틀리면 던진다', () => {
        expect(act({ name: 'a#b', event: 'pointerdown', self: true, buttons: 1 }).html).toBe(' data-act-pointerdown="a#b" data-self-pointerdown data-buttons-pointerdown="1"')
        expect(act({ name: 'a#b', event: 'drop', dragtype: 'application/x-risu-sidebar-drag', fields: ['dragData'] }).html)
            .toBe(' data-act-drop="a#b" data-fields-drop="dragData" data-dragtype-drop="application/x-risu-sidebar-drag"')
        expect(act({ name: '', event: 'dragover', dragtype: 'Files', prevent: true, client: 'drop-effect', clientArg: 'copy' }).html)
            .toBe(' data-dragtype-dragover="Files" data-prevent-dragover data-client-dragover="drop-effect" data-client-arg-dragover="copy"')
        expect(() => act({ name: 'a#b', buttons: 0 })).toThrow('buttons')
        expect(() => act({ name: 'a#b', buttons: 32 })).toThrow('buttons')
        expect(() => act({ name: 'a#b', buttons: 1.5 })).toThrow('buttons')
        expect(() => act({ name: 'a#b', event: 'drop', dragtype: 'a b' })).toThrow('dragtype')
    })

    it('크기 재기: measure 는 동작 이름이 있을 때만 쓰고 대상 모양을 검사한다', () => {
        expect(act({ name: 'a#b', event: 'pointermove', measure: ['self', '#box', 'window'] }).html).toBe(' data-act-pointermove="a#b" data-measure-pointermove="self,#box,window"')
        expect(act({ name: '', measure: ['self'], prevent: true }).html).toBe(' data-prevent')
        expect(() => act({ name: 'a#b', measure: ['body'] })).toThrow('재기 대상')
        expect(() => act({ name: 'a#b', measure: ['#a b'] })).toThrow('재기 대상')
    })

    it('observe 는 visible·hidden 에서만 쓰고 값을 검사한다', () => {
        expect(act({ name: 'a#b', event: 'visible', observe: { threshold: 0.5, ratio: 0.5, margin: '200px 0px', repeat: true } }).html)
            .toBe(' data-act-visible="a#b" data-observe-visible="{&quot;threshold&quot;:0.5,&quot;ratio&quot;:0.5,&quot;margin&quot;:&quot;200px 0px&quot;,&quot;repeat&quot;:true}"')
        expect(() => act({ name: 'a#b', event: 'click', observe: {} })).toThrow('observe')
        expect(() => act({ name: 'a#b', event: 'visible', observe: { threshold: 2 } })).toThrow('threshold')
        expect(() => act({ name: 'a#b', event: 'visible', observe: { margin: 'x' } })).toThrow('margin')
        expect(() => act({ name: 'a#b', event: 'visible', observe: { ratio: -1 } })).toThrow('ratio')
    })

    it('새 이벤트 이름: 포인터·터치 취소, 문서·창, 합성 이벤트를 달 수 있다', () => {
        for (const event of ['pointermove', 'pointercancel', 'mousemove', 'touchcancel', 'docclick', 'docmousedown', 'docmouseup', 'dockeydown', 'dockeyup', 'docpointermove', 'docpointerup', 'doctouchend', 'winresize', 'winblur', 'winfocus', 'docvisibilitychange', 'longpress', 'visible', 'hidden', 'elresize']) {
            expect(CLIENT_EVENTS as readonly string[], event).toContain(event)
            expect(act({ name: 'a#b', event }).html, event).toBe(` data-act-${event}="a#b"`)
        }
        for (const field of ['buttons', 'pointerId', 'pointerType', 'deltaX', 'deltaY', 'deltaMode', 'detail', 'repeat', 'isComposing', 'code', 'offsetX', 'offsetY', 'touchX', 'touchY', 'dragData', 'selectionStart', 'selectionEnd', 'selectionText']) {
            expect(EVENT_FIELDS as readonly string[], field).toContain(field)
        }
        expect(() => act({ name: 'a#b', event: 'click', fields: ['nosuch' as never] })).toThrow('필드')
    })

    it('문서·창 이벤트는 DOM 이벤트를 가리키고, 창 이벤트는 문서 이벤트의 부분이다. 밀리는 이벤트는 모두 듣는 이벤트이다', () => {
        for (const [name, dom] of Object.entries(DOCUMENT_EVENTS)) {
            expect(name.startsWith('doc') || name.startsWith('win'), name).toBe(true)
            expect(dom.length).toBeGreaterThan(0)
        }
        for (const name of WINDOW_EVENTS) {
            expect(Object.keys(DOCUMENT_EVENTS)).toContain(name)
            expect(name.startsWith('win')).toBe(true)
        }
        for (const name of COALESCED_EVENTS) {
            expect(CLIENT_EVENTS as readonly string[], name).toContain(name)
        }
        for (const name of SYNTHETIC_EVENTS) {
            expect(CLIENT_EVENTS as readonly string[], name).toContain(name)
        }
        for (const dom of DOM_EVENTS) {
            expect(CLIENT_EVENTS as readonly string[], dom).toContain(dom)
        }
    })

    it('크기 재기 키 이름이 서버의 검사(args.ts)와 같고, 검사는 모양이 맞는 것만 받는다', () => {
        expect([...ELEMENT_MEASURE_KEYS_SERVER]).toEqual([...ELEMENT_MEASURE_KEYS])
        expect([...WINDOW_MEASURE_KEYS_SERVER]).toEqual([...WINDOW_MEASURE_KEYS])
        const element = Object.fromEntries(ELEMENT_MEASURE_KEYS.map((k, i) => [k, i + 0.5]))
        const win = Object.fromEntries(WINDOW_MEASURE_KEYS.map((k, i) => [k, i]))
        const table = parseMeasures({ self: element, '#box': null, window: win })
        expect(table.self).toEqual(element)
        expect(table['#box']).toBeNull()
        expect(table.window).toEqual(win)
        expect(requireMeasure(table, 'self').clientWidth).toBe(0.5)
        expect(requireWindowMeasure(table).innerHeight).toBe(1)
        expect(() => requireMeasure(table, '#box')).toThrow()
        expect(() => requireMeasure(table, '#nothing')).toThrow()
        expect(() => requireMeasure(table, 'window')).toThrow()
        expect(parseMeasures(null)).toEqual({})
        expect(parseInputMeasures({ value: 1 })).toEqual({})
        expect(parseInputMeasures('x')).toEqual({})
        expect(parseInputMeasures({ value: 1, measures: { self: element } }).self).toEqual(element)
        expect(() => parseMeasures([])).toThrow()
        expect(() => parseMeasures({ body: element })).toThrow()
        expect(() => parseMeasures({ self: { ...element, clientWidth: '1' } })).toThrow()
        expect(() => parseMeasures({ self: { ...element, clientWidth: Infinity } })).toThrow()
        const { clientWidth: _drop, ...lacking } = element
        expect(() => parseMeasures({ self: lacking })).toThrow()
        expect(() => parseMeasures({ self: win })).toThrow()
        expect(() => parseMeasures({ window: element })).toThrow()
    })

    it('item 은 data-item 을 이스케이프해서 만든다', () => {
        expect(item('a"b').html).toBe(' data-item="a&quot;b"')
        expect(item(3).html).toBe(' data-item="3"')
    })

    it('모르는 이벤트와 모르는 verb 는 던진다', () => {
        expect(() => act({ name: 'a#b', event: 'nosuchevent' })).toThrow('이벤트')
        expect(() => act({ name: '', client: 'drag-files' })).toThrow('verb')
        expect(act({ name: '', event: 'dragstart', client: 'drag-set-data', clientArg: '{"data":{"a/b":"true"}}' }).html)
            .toBe(' data-client-dragstart="drag-set-data" data-client-arg-dragstart="{&quot;data&quot;:{&quot;a/b&quot;:&quot;true&quot;}}"')
        expect(() => act({ name: '', event: 'dragstart', client: 'mark-app-internal-drag' })).toThrow('verb')
    })

    it('표의 값: 속성 이름, verb, 기본 지연, 버블링하지 않는 이벤트', () => {
        expect(ACTION_ATTRS.act).toBe('data-act')
        expect(ACTION_ATTRS.item).toBe('data-item')
        expect(ACTION_ATTRS.morphSkip).toBe('data-morph-skip')
        expect(CLIENT_VERBS).not.toContain('drag-files')
        expect(CLIENT_VERBS).not.toContain('mark-app-internal-drag')
        for (const verb of ['drag-set-data', 'drop-effect', 'pointer-capture', 'pointer-release', 'autosize', 'segmented-indicator', 'scroll-into-view', 'scroll-to', 'select-all', 'blur']) {
            expect(CLIENT_VERBS as readonly string[]).toContain(verb)
        }
        expect(DEFAULT_DELAY).toEqual({ input: 150, other: 0 })
        for (const e of NON_BUBBLING_EVENTS) {
            expect(CLIENT_EVENTS as readonly string[]).toContain(e)
        }
    })

    it('src/view 가 쓰는 이벤트 이름과 verb 는 모두 표에 있다', () => {
        const root = path.join(process.cwd(), 'src', 'view')
        const events = new Set<string>()
        const verbs = new Set<string>()
        for (const rel of fs.readdirSync(root, { recursive: true }) as string[]) {
            if (!rel.endsWith('.ts') || rel.endsWith('.test.ts') || rel.endsWith('.testkit.ts') || rel.endsWith('actionAttrs.ts')) {
                continue
            }
            const source = fs.readFileSync(path.join(root, rel), 'utf8')
            for (const m of source.matchAll(/\bevent: '([A-Za-z]+)'/g)) {
                events.add(m[1])
            }
            for (const m of source.matchAll(/\bclient: '([A-Za-z-]+)'/g)) {
                verbs.add(m[1])
            }
        }
        expect(events.size).toBeGreaterThan(5)
        for (const e of events) {
            expect(CLIENT_EVENTS as readonly string[]).toContain(e)
        }
        for (const v of verbs) {
            expect(CLIENT_VERBS as readonly string[]).toContain(v)
        }
    })
})

describe('영역 표시(region)', () => {
    it('표시 앞머리와 id 모양', () => {
        expect(REGION_OPEN_PREFIX).toBe('r:')
        expect(REGION_CLOSE_PREFIX).toBe('/r:')
        expect(REGION_ID_PATTERN.test('lib/Others/AlertComp.svelte')).toBe(true)
        expect(REGION_ID_PATTERN.test('a b')).toBe(false)
    })

    it('splitRegionContents: 중첩한 영역의 안쪽 글을 id 마다 돌려준다', () => {
        const out = splitRegionContents('<!--r:A--><p>a<!--r:A/b--><i>b</i><!--/r:A/b--></p><!--/r:A--><!--r:C-->c<!--/r:C-->')
        expect([...out.keys()].sort()).toEqual(['A', 'A/b', 'C'])
        expect(out.get('A')).toBe('<p>a<!--r:A/b--><i>b</i><!--/r:A/b--></p>')
        expect(out.get('A/b')).toBe('<i>b</i>')
        expect(out.get('C')).toBe('c')
    })

    it('splitRegionContents: 같은 이름이 두 번이면 던진다', () => {
        expect(() => splitRegionContents('<!--r:A-->1<!--/r:A--><!--r:A-->2<!--/r:A-->')).toThrow('두 번')
    })

    it('splitRegionContents: 짝이 맞지 않으면 던진다', () => {
        expect(() => splitRegionContents('<!--r:A-->x')).toThrow('닫히지')
        expect(() => splitRegionContents('x<!--/r:A-->')).toThrow('짝')
        expect(() => splitRegionContents('<!--r:A--><!--r:B--><!--/r:A--><!--/r:B-->')).toThrow('짝')
    })

    it('ctx.region 이 만든 글을 splitRegionContents 가 그대로 나눈다', async () => {
        const { ctx } = createTestView()
        const out = await ctx.region('A', [], async (c) => html`<p>${await c.region('A/b', [], async () => html`<i>b</i>`)}</p>`)
        const parts = splitRegionContents(out.html)
        expect(parts.get('A/b')).toBe('<i>b</i>')
        expect(parts.get('A')).toBe('<p><!--r:A/b--><i>b</i><!--/r:A/b--></p>')
    })
})

describe('onNotMoved(아직 옮겨지지 않은 컴포넌트의 임시 처리)', () => {
    function make(onNotMoved?: (name: string, id: string) => void) {
        const t = createTestSession()
        return createViewContext({
            session: t.session,
            language: languageFor('en'),
            clock: t.clock,
            config: { legalConfigured: true },
            services: fakeServices(),
            getDatabase: () => t.db,
            onNotMoved,
        })
    }

    it('값이 있으면 안쪽 영역만 안내 글로 바뀌고 바깥·옆 영역은 정상이다', async () => {
        const seen: [string, string][] = []
        const ctx = make((name, id) => seen.push([name, id]))
        const out = await ctx.region('A', [], async (c) => {
            const bad = await c.region('A/in', [], async () => notMoved('X<y>'))
            const ok = await c.region('A/ok', [], async () => html`fine`)
            return html`<p>${bad}</p><i>${ok}</i>`
        })
        expect(out.html).toBe('<!--r:A--><p><!--r:A/in--><div class="p-4 text-sm text-textcolor2">아직 옮겨지지 않은 컴포넌트: X&lt;y&gt;</div><!--/r:A/in--></p><i><!--r:A/ok-->fine<!--/r:A/ok--></i><!--/r:A-->')
        expect(seen).toEqual([['X<y>', 'A/in']])
    })

    it('값이 없으면 지금처럼 던진다', async () => {
        const ctx = make()
        await expect(ctx.region('A', [], async (c) => c.region('A/in', [], async () => notMoved('X')))).rejects.toThrow('아직 옮겨지지 않은 컴포넌트: X')
    })

    it('NotMovedError 가 아닌 오류는 값이 있어도 던진다', async () => {
        const ctx = make(() => undefined)
        await expect(ctx.region('A', [], async () => { throw new Error('boom') })).rejects.toThrow('boom')
    })
})

describe('지역 상태: 영역마다 화면 입구를 준다', () => {
    it('영역 안의 ctx.local 이 쓴 키는 그 영역의 것이고, 안쪽만 다시 그려도 바깥 영역의 키는 남는다', async () => {
        const { ctx, session } = createTestView()
        let withInner = true
        await ctx.region('A', [], async (c) => {
            c.local.store('A.svelte', 'a', () => 1)
            if (withInner) {
                await c.region('A/b', [], async (cc) => {
                    cc.local.store('B.svelte', 'k', () => 2)
                    return html``
                })
            }
            return html``
        })
        expect(session.local.keys().length).toBe(2)
        // 안쪽만 다시 그림: 둘 다 남는다(안쪽은 자기 키를 썼고, 바깥 키는 건드리지 않는다)
        await ctx.regions.render('A/b')
        expect(session.local.keys().length).toBe(2)
        // 바깥을 안쪽 없이 다시 그림: 안쪽의 키가 지워진다
        withInner = false
        await ctx.regions.render('A')
        expect(session.local.keys()).toEqual([JSON.stringify(['A.svelte', 'a', null])])
    })

    it('동작 입구(session.local)로 부른 키는 그리기 구간이 열려 있어도 지워지지 않는다', async () => {
        const { ctx, session } = createTestView()
        session.local.store('Act.svelte', 'v', () => 1)
        await ctx.region('A', [], async (c) => {
            session.local.store('Act.svelte', 'v', () => 2)
            c.local.store('A.svelte', 'a', () => 1)
            return html``
        })
        expect(session.local.keys().sort()).toEqual([JSON.stringify(['A.svelte', 'a', null]), JSON.stringify(['Act.svelte', 'v', null])].sort())
    })
})

describe('사용자 글 속 영역 표시 모양 주석(raw)', () => {
    // 원본에는 없다. 영역 규약의 일부(core/region.ts 의 neutralizeRegionMarkers)
    const parse = (text: string): Document => (new JSDOM(`<!doctype html><body>${text}</body>`) as unknown as { window: { document: Document } }).window.document
    // 주석을 뺀 요소 구조·속성 값·글
    const canon = (node: Node): string => {
        if (node.nodeType === 3) {
            return JSON.stringify(node.nodeValue)
        }
        if (node.nodeType !== 1) {
            return ''
        }
        const el = node as Element
        const attrs = Array.from(el.attributes).map((a) => `${a.name}=${JSON.stringify(a.value)}`).sort().join(' ')
        return `<${el.nodeName} ${attrs}>${Array.from(el.childNodes).map(canon).join('')}</${el.nodeName}>`
    }
    const wrap = (text: string): string => regionOpen('X') + raw(text).html + regionClose('X')

    const cases: Array<{ name: string, text: string, sameDom: boolean }> = [
        { name: '짝 없는 닫기', text: '<!--/r:App.svelte-->', sameDom: true },
        { name: '짝 없는 열기', text: '<!--r:App.svelte-->', sameDom: true },
        { name: '중첩·엇갈림', text: '<!--r:A--><!--r:B--><!--/r:A-->', sameDom: true },
        { name: 'id 모양이 틀림', text: '<!--r:bad id-->', sameDom: true },
        { name: '속성 값(큰따옴표)', text: '<div title="<!--r:X-->">t</div>', sameDom: true },
        { name: '속성 값(작은따옴표)', text: `<div title='<!--/r:X-->'>t</div>`, sameDom: true },
        { name: '따옴표 없는 속성 값', text: '<div title=<!--r:X-->>t</div>', sameDom: true },
        { name: 'textarea 안쪽', text: '<textarea><!--r:X--></textarea>', sameDom: true },
        { name: 'title 안쪽(대문자 닫기)', text: '<TITLE><!--/r:X--></TITLE><p>x</p>', sameDom: true },
        { name: '주석 안에 든 표시', text: '<!--a <!--r:X--> b-->t', sameDom: true },
        { name: '잘못된 주석 안에 든 표시', text: '<!x <!--r:X-->t', sameDom: true },
        { name: '표시 앞의 빈 주석', text: '<!--><!--r:X-->t', sameDom: true },
        { name: 'style 안쪽(RAWTEXT)', text: '<style>/*<!--r:X-->*/</style>', sameDom: false },
        { name: 'script 안쪽(RAWTEXT)', text: '<script>var a = "<!--/r:X-->"</script>', sameDom: false },
        { name: '태그 이름 자리', text: '<a<!--r:X-->', sameDom: false },
        { name: '닫는 태그 이름 자리', text: '</a<!--/r:X-->', sameDom: false },
        { name: '태그 이름 자리의 틀린 id', text: '<b<!--r:bad id-->', sameDom: false },
        { name: "'/' 가 낀 속성 이름 자리", text: "<p a='1'<!--/r:X-->>", sameDom: false },
    ]

    for (const c of cases) {
        it(`${c.name}: 영역 짝 찾기가 던지지 않고 X 하나만 나온다${c.sameDom ? '. 화면 글·구조·속성 값이 같다' : ''}`, () => {
            const wrapped = wrap(c.text)
            expect([...splitRegionContents(wrapped).keys()]).toEqual(['X'])
            // 안쪽 글에 표시 모양이 남지 않는다
            expect(splitRegionContents(wrapped).get('X')).not.toMatch(/<!--\/?r:/)
            if (c.sameDom) {
                expect(canon(parse(raw(c.text).html).body)).toBe(canon(parse(c.text).body))
            }
        })
    }

    it('태그·속성 이름 자리의 표시 모양도 빈칸 하나만 더해진다', () => {
        for (const t of ['<a<!--r:X-->', '</a<!--/r:X-->', '<b<!--r:bad id-->', "<p a='1'<!--/r:X-->>"]) {
            expect(raw(t).html).toBe(t.replace(/<!--(\/?r:)/g, '<!-- $1'))
        }
    })

    describe('성질 시험', () => {
        const pieces = ['<!--', '-->', '--!>', '<!-->', '<!--->', 'r:', '/r:', 'X', 'A', 'bad id', '<', '>', '</', '/', '"', "'", '=', ' ', '\n', 'a', 'p', '<textarea>', '</textarea>', '<title>', '<script>', '</script>', '<style>', '<!', '<?', '-', '&lt;']
        const texts = fc.oneof(fc.string(), fc.array(fc.constantFrom(...pieces), { maxLength: 40 }).map((p) => p.join('')))
        it('P1: 한 영역으로 감싸면 던지지 않고 그 영역만 나오며 값이 같다', () => {
            fc.assert(fc.property(texts, (x) => {
                const inner = raw(x).html
                const parts = splitRegionContents(regionOpen('A') + inner + regionClose('A'))
                expect([...parts.keys()]).toEqual(['A'])
                expect(parts.get('A')).toBe(inner)
            }), { numRuns: 2000 })
        })
        it('P2: 중첩 영역도 던지지 않고 I, O 만 나온다', () => {
            fc.assert(fc.property(texts, (x) => {
                const parts = splitRegionContents(regionOpen('O') + regionOpen('I') + raw(x).html + regionClose('I') + regionClose('O'))
                expect([...parts.keys()]).toEqual(['I', 'O'])
            }), { numRuns: 2000 })
        })
        it('P3: 바꾼 글에 표시 모양이 없다', () => {
            fc.assert(fc.property(texts, (x) => {
                expect(raw(x).html).not.toMatch(/<!--\/?r:/)
            }), { numRuns: 2000 })
        })
    })

    it('표시 모양이 아닌 주석과 일반 글은 그대로이다', () => {
        for (const text of ['<!--a--><!---->', '<p class="r:x">r: 글 <!--note r:1--></p>', '<div title="<!--a-->">t</div>', '<textarea><!--a--></textarea>', '']) {
            expect(raw(text).html).toBe(text)
            expect(neutralizeRegionMarkers(text)).toBe(text)
        }
    })

    it('주석 표시는 빈칸 하나만 더해지고, jsdom 의 주석 글이 그것뿐이다', () => {
        expect(raw('<!--r:A-->').html).toBe('<!-- r:A-->')
        expect(raw('<!--/r:A-->').html).toBe('<!-- /r:A-->')
        const comment = parse(raw('<!--r:A-->').html).body.firstChild as Comment
        expect(comment.nodeType).toBe(8)
        expect(comment.data).toBe(' r:A')
    })

    it('replaceRegionContent: 같은 글이 안쪽에 또 있어도 짝으로 찾아 그 id 의 내용만 바꾼다', () => {
        const inner = `${regionOpen('B')}same${regionClose('B')}`
        const text = `${regionOpen('A')}same${inner}same${regionClose('A')}tail same`
        expect(replaceRegionContent(text, 'B', 'NEW')).toBe(`${regionOpen('A')}same${regionOpen('B')}NEW${regionClose('B')}same${regionClose('A')}tail same`)
        expect(replaceRegionContent(text, 'A', 'x')).toBe(`${regionOpen('A')}x${regionClose('A')}tail same`)
        expect(() => replaceRegionContent(text, 'C', 'x')).toThrow()
        expect(() => replaceRegionContent(`${regionOpen('A')}x`, 'A', 'y')).toThrow()
    })
})
