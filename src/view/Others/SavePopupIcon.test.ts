import fs from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { cleanupSvelte, normalizeHtml, renderSvelteSource } from '../core/svelte.testkit'
import { createTestView } from '../core/view.testkit'
import { SavePopupIcon } from './SavePopupIcon'

afterAll(() => cleanupSvelte())

const ICONS = 'D:/project999/node_modules/@lucide/svelte/dist/icons'

// 원본 SavePopupIcon.svelte 를 실제로 그린다: <script> 의 import 줄을 빼고 가져오던 이름을 시험 값으로 준 뒤, 원본 마크업을 그대로 붙여 컴파일한다.
async function original(showSavingIcon: boolean | undefined, saving: boolean): Promise<string> {
    const source = fs.readFileSync('D:/project999/reference/src/lib/Others/SavePopupIcon.svelte', 'utf8')
    const scriptStart = source.indexOf('<script lang="ts">') + '<script lang="ts">'.length
    const scriptEnd = source.indexOf('</script>')
    const script = source.slice(scriptStart, scriptEnd).split('\n').filter((l) => !/^\s*import .* from .*;?\s*$/.test(l)).join('\n')
    const markup = source.slice(scriptEnd + '</script>'.length)
    const header = `
import { writable } from 'svelte/store'
import SaveIcon from '${ICONS}/save.svelte'
import OctagonAlert from '${ICONS}/octagon-alert.svelte'
let { env } = $props()
const DBState = { db: { showSavingIcon: env.showSavingIcon } }
const saving = { state: env.saving }
const AccountWarning = writable('')
const alertMd = (_m) => {}
`
    return renderSvelteSource(`<script lang="ts">${header}${script}</script>${markup}`, undefined, { env: { showSavingIcon, saving } })
}

// 원본 템플릿(SavePopupIcon.svelte:12-18)에서 옮겨 적은 기대값. 아이콘 SVG 는 원본 @lucide/svelte 의 SaveIcon 이 그리는 글이다.
const ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide-icon lucide lucide-save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"></path><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"></path><path d="M7 3v4a1 1 0 0 0 1 1h7"></path></svg>'
const EXPECTED = `<div class="absolute top-3 right-3 z-10 text-white p-2 rounded-sm bg-linear-to-br from-blue-500 to-purple-800 saving-animation pointer-events-none opacity-15">${ICON_SVG}</div>`

describe('SavePopupIcon', () => {
    it('showSavingIcon 이 참이고 저장 중이면 div 와 SaveIcon 을 그린다(원본 마크업 그대로)', async () => {
        const { ctx, shared, db } = createTestView({ db: { showSavingIcon: true } })
        shared.saving.state = true
        const got = (await SavePopupIcon({}, ctx)).html
        expect(db.showSavingIcon).toBe(true)
        expect(normalizeHtml(got)).toBe(normalizeHtml(EXPECTED))
        expect(normalizeHtml(got)).toBe(normalizeHtml(await original(true, true)))
    })

    it('둘 중 하나라도 거짓이면 빈 글이다(원본의 Risu 계정 갈래는 늘 빈 글이라 그리지 않는다)', async () => {
        for (const [show, saving] of [[true, false], [false, true], [false, false], [undefined, true]] as const) {
            const { ctx, shared } = createTestView({ db: { showSavingIcon: show as boolean } })
            shared.saving.state = saving
            const got = (await SavePopupIcon({}, ctx)).html
            expect(got).toBe('')
            expect(normalizeHtml(await original(show, saving))).toBe('')
        }
    })
})
