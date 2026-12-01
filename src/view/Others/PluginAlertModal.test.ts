import fs from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { PLUGIN_ALERT_MODAL_ACTION, registerPluginAlertModalActions } from '../../app/session/pluginAlertModalActions'
import { createActionRegistry } from '../../app/session/actions'
import type { PluginSafetyErrors } from '../../engine/plugin/safety/codeSafety'
import { languageFor } from '../../shared/lang'
import { cleanupSvelte, normalizeHtml, renderSvelteSource, stripActionAttrs } from '../core/svelte.testkit'
import { createTestView } from '../core/view.testkit'
import { PluginAlertModal } from './PluginAlertModal'

afterAll(() => cleanupSvelte())

const language = languageFor('en')

// 원본 PluginAlertModal.svelte 를 실제로 그린다: <script> 의 import 줄을 빼고(나머지 스크립트는 그대로: $derived.by 도 원본 그대로) 가져오던 이름만 시험 값으로 준다.
async function original(store: { open: boolean, errors: PluginSafetyErrors[] }): Promise<string> {
    const source = fs.readFileSync('D:/project999/reference/src/lib/Others/PluginAlertModal.svelte', 'utf8')
    const scriptStart = source.indexOf('<script lang="ts">') + '<script lang="ts">'.length
    const scriptEnd = source.indexOf('</script>')
    const script = source.slice(scriptStart, scriptEnd).split('\n').filter((l) => !/^\s*import .* from .*;?\s*$/.test(l)).join('\n')
    const markup = source.slice(scriptEnd + '</script>'.length)
    const header = `
let { env } = $props()
const language = env.language
const pluginAlertModalStore = env.store
`
    return renderSvelteSource(`<script lang="ts">${header}${script}</script>${markup}`, undefined, { env: { language, store } })
}

const errors: PluginSafetyErrors[] = [
    { message: 'eval used <a>', userAlertKey: 'eval' },
    { message: 'eval again', userAlertKey: 'eval' },
    { message: 'global access', userAlertKey: 'globalAccess' },
]

describe('PluginAlertModal', () => {
    it('open 이 거짓이면 빈 글이다', async () => {
        const t = createTestView()
        t.session.stores.pluginAlertModalStore.errors = errors
        expect((await PluginAlertModal({}, t.ctx)).html).toBe('')
        expect(normalizeHtml(await original({ open: false, errors }))).toBe('')
    })

    it('같은 키 오류 두 개와 다른 키 하나: 이유는 두 쌍, Dev Info 의 메시지는 세 개이고 원본과 같다', async () => {
        const t = createTestView()
        const store = t.session.stores.pluginAlertModalStore
        store.open = true
        store.errors = errors
        const got = (await PluginAlertModal({}, t.ctx)).html
        expect(got.match(/<li>/g)?.length).toBe(2)
        expect(got.match(/<li class="ml-4 text-sm italic">/g)?.length).toBe(2)
        expect(got.match(/<p class="text-gray-200">/g)?.length).toBe(3)
        expect(got).toContain('eval used &lt;a&gt;')
        expect(got).toContain(language.pluginRisksInuserFriendly.eval)
        expect(got).toContain(language.pluginRisksInuserFriendlyDesc.globalAccess)
        expect(normalizeHtml(stripActionAttrs(got))).toBe(normalizeHtml(await original({ open: true, errors })))
    })

    it('오류가 없어도 열려 있으면 틀은 그린다', async () => {
        const t = createTestView()
        t.session.stores.pluginAlertModalStore.open = true
        const got = (await PluginAlertModal({}, t.ctx)).html
        expect(normalizeHtml(stripActionAttrs(got))).toBe(normalizeHtml(await original({ open: true, errors: [] })))
    })

    it('단추 두 개는 동작을 단다', async () => {
        const t = createTestView()
        t.session.stores.pluginAlertModalStore.open = true
        const got = (await PluginAlertModal({}, t.ctx)).html
        expect(got).toContain(`data-act="${PLUGIN_ALERT_MODAL_ACTION.continueAnyway}"`)
        expect(got).toContain(`data-act="${PLUGIN_ALERT_MODAL_ACTION.doNotInstall}"`)
        expect(PLUGIN_ALERT_MODAL_ACTION.continueAnyway).toBe('lib/Others/PluginAlertModal.svelte#continueAnyway')
        expect(PLUGIN_ALERT_MODAL_ACTION.doNotInstall).toBe('lib/Others/PluginAlertModal.svelte#doNotInstall')
    })

    it('동작: continueAnyway 는 open=false, errors=[] / doNotInstall 은 open=false 만(원본)', async () => {
        const t = createTestView()
        const registry = createActionRegistry({ logger: t.logger })
        registerPluginAlertModalActions(registry)
        const store = t.session.stores.pluginAlertModalStore
        store.open = true
        store.errors = errors
        const r1 = registry.start(t.session, PLUGIN_ALERT_MODAL_ACTION.doNotInstall, null, null)
        if (r1.status === 'started') {
            await r1.done
        }
        expect(store.open).toBe(false)
        expect(store.errors).toEqual(errors)
        store.open = true
        const r2 = registry.start(t.session, PLUGIN_ALERT_MODAL_ACTION.continueAnyway, null, null)
        if (r2.status === 'started') {
            await r2.done
        }
        expect(store.open).toBe(false)
        expect(store.errors).toEqual([])
    })
})
