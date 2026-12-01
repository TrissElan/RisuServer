// 사용자 글에서 지울 속성 목록(USER_CONTENT_STRIP_ATTRS)과 중첩 태그 목록(NESTED_TAGS)이 client/ 의 값과 같은지 대조한다.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ACTION_ATTRS, CLIENT_EVENTS } from './actionAttrs'
import { CLIENT_ELEMENT_ATTRS, NESTED_TAGS, USER_CONTENT_STRIP_ATTRS } from './clientElements'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { createHtmlSanitizer } from '../../engine/render/sanitize'

const clientDir = path.resolve('client')
const clientSources = readdirSync(clientDir).filter((f) => f.endsWith('.js')).map((f) => [f, readFileSync(path.join(clientDir, f), 'utf8')] as const)

describe('사용자 글에서 지울 속성 목록', () => {
    const strip = new Set(USER_CONTENT_STRIP_ATTRS.map((n) => n.toLowerCase()))

    it('client/ 가 리터럴로 쓰는 data-* 속성 이름이 모두 목록에 있다', () => {
        const missing: string[] = []
        for (const [file, source] of clientSources) {
            for (const m of source.matchAll(/data-[a-z][a-z0-9-]*/g)) {
                if (!strip.has(m[0])) missing.push(`${file}: ${m[0]}`)
            }
        }
        expect(missing).toEqual([])
    })

    it('ACTION_ATTRS 와 표시 속성의 값이 모두 목록에 있고, 이벤트 이름을 붙인 것도 든다', () => {
        for (const name of Object.values(ACTION_ATTRS)) expect(strip.has(name), name).toBe(true)
        for (const name of Object.values(CLIENT_ELEMENT_ATTRS)) expect(strip.has(name), name).toBe(true)
        expect(strip.has(`${ACTION_ATTRS.act}-input`)).toBe(true)
        expect(strip.has(`${ACTION_ATTRS.clientArg}-docclick`)).toBe(true)
        for (const e of CLIENT_EVENTS) expect(strip.has(`${ACTION_ATTRS.args}-${e}`), e).toBe(true)
    })

    it('목록의 속성은 정화기가 실제로 지운다', () => {
        const sanitizer = createHtmlSanitizer(createJsdomWindow(), USER_CONTENT_STRIP_ATTRS)
        const probe = USER_CONTENT_STRIP_ATTRS.map((n) => `${n}="x"`).join(' ')
        const out = sanitizer.sanitize({}, `<span ${probe} data-foo="1">t</span>`).toLowerCase()
        for (const n of USER_CONTENT_STRIP_ATTRS) expect(out, n).not.toContain(`${n}=`)
        expect(out).toContain('data-foo="1"')
    })
})

describe('중첩 태그 목록', () => {
    it('client/elements.js 의 NESTED_TAGS 가 view/core 의 목록과 같다', () => {
        const source = readFileSync(path.resolve('client/elements.js'), 'utf8')
        const m = /var NESTED_TAGS = \[([^\]]*)\]/.exec(source)
        expect(m).not.toBeNull()
        const tags = [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1])
        expect(tags).toEqual([...NESTED_TAGS])
    })
})
