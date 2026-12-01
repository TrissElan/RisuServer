import { describe, it, expect } from 'vitest'
import type { HtmlDomNode } from '../../ports/htmlDom'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { createMarkdownEngines } from './markdown'
import { applyMarkdownToNode } from './nodeMarkdown'
import type { RenderSettings } from './types'

const doc = createJsdomWindow().document as any
const ctx = { settings: {} as RenderSettings, logger: { debug() {}, info() {}, warn() {}, error() {} } }
const { md } = createMarkdownEngines()
const apply = (node: Node) => applyMarkdownToNode(ctx, md, node as unknown as HtmlDomNode)

// 기대값은 원본 reference/src/ts/parser/parser.svelte.ts:1875-1900 과 renderMarkdown(156-208)을 따라가 구했다.
describe('applyMarkdownToNode (원본 1875-1900)', () => {
    it('텍스트 노드를 마크다운으로 렌더한 span 으로 바꾼다', () => {
        const div = doc.createElement('div')
        div.textContent = '**b**'
        apply(div)
        expect(div.innerHTML).toBe('<span><p><strong>b</strong></p>\n</span>')
    })

    it('부모의 인라인 style 을 span 에 복사한다 (1884-1890)', () => {
        const div = doc.createElement('div')
        div.setAttribute('style', 'color: red; font-size: 12px')
        div.textContent = 'a'
        apply(div)
        const span = div.querySelector('span')!
        expect(span.style.getPropertyValue('color')).toBe('red')
        expect(span.style.getPropertyValue('font-size')).toBe('12px')
    })

    it('부모에 style 이 없으면 복사하지 않는다', () => {
        const div = doc.createElement('div')
        div.textContent = 'a'
        apply(div)
        expect(div.querySelector('span')!.getAttribute('style')).toBeNull()
    })

    it('자식 요소를 재귀로 돌며 텍스트 노드마다 바꾼다 (1896-1898)', () => {
        const div = doc.createElement('div')
        div.innerHTML = '<p>one</p>text<b>two</b>'
        apply(div)
        expect(div.innerHTML).toBe('<p><span><p>one</p>\n</span></p><span><p>text</p>\n</span><b><span><p>two</p>\n</span></b>')
    })

    it('빈 텍스트 노드는 건드리지 않는다 (1878)', () => {
        const div = doc.createElement('div')
        div.appendChild(doc.createTextNode(''))
        apply(div)
        expect(div.querySelector('span')).toBeNull()
    })

    it('요소 노드가 아닌 주석 노드는 자식이 없어 그대로다', () => {
        const div = doc.createElement('div')
        div.appendChild(doc.createComment('c'))
        apply(div)
        expect(div.innerHTML).toBe('<!--c-->')
    })

    it('텍스트 노드가 직접 들어와도 바꾼다 (1876)', () => {
        const div = doc.createElement('div')
        div.textContent = 'x'
        apply(div.firstChild!)
        expect(div.innerHTML).toBe('<span><p>x</p>\n</span>')
    })

    it('innerHTML 에 거르지 않고 넣는다: 렌더된 원시 HTML 이 요소가 된다 (1882)', () => {
        const div = doc.createElement('div')
        div.textContent = '<i>x</i>'
        apply(div)
        expect(div.querySelector('i')!.textContent).toBe('x')
    })
})
