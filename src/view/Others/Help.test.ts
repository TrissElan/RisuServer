import fs from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { ALERT_ACTION } from '../../app/session/alertCompActions'
import { languageFor } from '../../shared/lang'
import { cleanupSvelte, normalizeHtml, renderSvelteSource, stripActionAttrs } from '../core/svelte.testkit'
import { createTestView } from '../core/view.testkit'
import { Help } from './Help'

afterAll(() => cleanupSvelte())

const ICONS = 'D:/project999/node_modules/@lucide/svelte/dist/icons'

// 원본 Help.svelte 의 스크립트에서 import 줄을 빼고 필요한 이름을 시험 값으로 준 뒤 그대로 컴파일한다.
async function original(props: Record<string, unknown>): Promise<string> {
    const source = fs.readFileSync('D:/project999/reference/src/lib/Others/Help.svelte', 'utf8')
    const markupEnd = source.indexOf('<script lang="ts">')
    const markup = source.slice(0, markupEnd)
    const scriptBody = source.slice(markupEnd + '<script lang="ts">'.length, source.indexOf('</script>')).split('\n').filter((l) => !/^\s*import .* from .*;?\s*$/.test(l)).join('\n')
    const header = `
import TriangleAlert from '${ICONS}/triangle-alert.svelte'
import FlaskConicalIcon from '${ICONS}/flask-conical.svelte'
import CircleQuestionMarkIcon from '${ICONS}/circle-question-mark.svelte'
const alertMd = (_m) => {}
`
    const patched = scriptBody.replace("name = '' }: Props", "name = '', __language }: Props")
    return renderSvelteSource(`<script lang="ts">${header}${patched}\nconst language = __language</script>${markup}`, undefined, props)
}

describe('Help: 원본 Help.svelte 와 같은 HTML', () => {
    it('기본, 실험 기능, 권장하지 않음', async () => {
        const language = languageFor('en')
        const { ctx } = createTestView()
        for (const props of [{ key: 'experimental' as const }, { key: 'experimental' as const, name: 'N' }, { key: 'instruct' as never, unrecommended: true, name: 'X <y>' }, { key: 'instruct' as never }]) {
            const got = await Help(props as never, ctx)
            const orig = await original({ ...props, __language: language })
            expect(normalizeHtml(stripActionAttrs(got.html))).toBe(normalizeHtml(orig))
        }
    })

    it('onclick 은 도움말 키를 실어 helpShow 를 부른다', async () => {
        const { ctx } = createTestView()
        const got = await Help({ key: 'experimental' }, ctx)
        expect(got.html).toContain(` data-act="${ALERT_ACTION.helpShow}" data-args="{&quot;key&quot;:&quot;experimental&quot;}"`)
    })
})
