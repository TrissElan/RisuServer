import { describe, expect, it } from 'vitest'
import type { HtmlSanitizeConfig } from '../../engine/contracts/render'
import type { ViewServices } from '../core'
import { createTestView } from '../core/view.testkit'
import { PluginDefinedIcon } from './PluginDefinedIcon'

// 기대값은 원본 reference/src/lib/Others/PluginDefinedIcon.svelte 의 마크업과 정화 설정을 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersPluginDefinedIcon.test.ts 가 원본을 mount 해 견준다.

interface SanitizeCall {
    html: string
    config: HtmlSanitizeConfig | undefined
}

function setup(sanitize?: (html: string, config?: HtmlSanitizeConfig) => string) {
    const calls: SanitizeCall[] = []
    const services = sanitize
        ? {
            sanitize: (html: string, config?: HtmlSanitizeConfig) => {
                calls.push({ html, config })
                return sanitize(html, config)
            },
        }
        : {}
    const t = createTestView({ services: services as unknown as Partial<ViewServices> })
    return { t, calls }
}

async function render(ico: { iconType: 'html' | 'img' | 'none', icon: string }, className?: string, sanitize?: (html: string, config?: HtmlSanitizeConfig) => string) {
    const { t, calls } = setup(sanitize)
    const got = (await PluginDefinedIcon({ ico, className }, t.ctx)).html
    return { got, calls }
}

describe('PluginDefinedIcon 화면', () => {
    it('none 이면 빈 상자를 w-5 h-5 로 그린다(원본 42-50행)', async () => {
        const { got } = await render({ iconType: 'none', icon: '' })
        expect(got).toBe('<div class="w-5 h-5"></div>')
    })

    it('className 이 있으면 w-5 h-5 대신 그 class 를 단다(원본 42-45행)', async () => {
        const { got } = await render({ iconType: 'none', icon: '' }, 'foo bar')
        expect(got).toBe('<div class="foo bar"></div>')
    })

    it('html 이면 정화한 글을 그대로 넣는다(원본 46-47행)', async () => {
        const { got, calls } = await render({ iconType: 'html', icon: '<b>hi</b>' }, undefined, () => '<b>hi</b>')
        expect(got).toBe('<div class="w-5 h-5"><b>hi</b></div>')
        expect(calls).toHaveLength(1)
        expect(calls[0].html).toBe('<b>hi</b>')
    })

    it('html 정화에 원본과 같은 FORBID_TAGS·FORBID_ATTR 를 넘긴다(원본 18-21행)', async () => {
        const { calls } = await render({ iconType: 'html', icon: '<script>x</script>' }, undefined, () => '')
        expect(calls[0].config).toEqual({
            FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed'],
            FORBID_ATTR: ['onerror', 'onclick', 'onload', 'onmouseover', 'style', 'class'],
        })
    })

    it('img 는 허용한 프로토콜(http:·https:·data:·blob:)의 주소를 그대로 쓴다(원본 24-38, 48-49행)', async () => {
        for (const url of ['http://example.com/a.png', 'https://example.com/a.png', 'data:image/png;base64,AAAA', 'blob:http://localhost/abc']) {
            const { got } = await render({ iconType: 'img', icon: url })
            expect(got).toBe(`<div class="w-5 h-5"><img src="${url}" alt="icon"></div>`)
        }
    })

    it('img 는 허용하지 않는 프로토콜이면 src 를 빈 글로 둔다(원본 29-33행)', async () => {
        const { got } = await render({ iconType: 'img', icon: 'javascript:alert(1)' })
        expect(got).toBe('<div class="w-5 h-5"><img src="" alt="icon"></div>')
    })

    it('img 는 주소가 아니면 src 를 빈 글로 둔다(원본 34-37행)', async () => {
        const { got } = await render({ iconType: 'img', icon: 'not a url' })
        expect(got).toBe('<div class="w-5 h-5"><img src="" alt="icon"></div>')
    })
})
