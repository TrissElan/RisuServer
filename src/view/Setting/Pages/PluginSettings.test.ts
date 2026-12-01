import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../../adapters/render/jsdomWindow'
import { PLUGIN_SETTINGS_ACTION as A, pluginSettingsLocalState } from '../../../app/actions/Setting/Pages/Plugin/PluginSettingsActions'
import { languageFor } from '../../../shared/lang'
import { createTestView } from '../../core/view.testkit'
import { PluginSettings } from './PluginSettings'

// 기대 HTML 은 원본 reference/src/lib/Setting/Pages/PluginSettings.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingModulePlugin.test.ts.
const win = createJsdomWindow()
const en = languageFor('en')

const plugin = (name: string, extra: Record<string, unknown> = {}) => ({
    name, script: '', arguments: {}, realArg: {}, version: '3.0', customLink: [], argMeta: {}, enabled: true, ...extra,
})

function view(plugins: unknown[], opts: { shown?: number[], hot?: string[], updates?: Record<string, { version: string, updateURL: string } | null> } = {}) {
    const t = createTestView({ db: { language: 'en', plugins } as never })
    const state = pluginSettingsLocalState(t.session.local)
    state.showParams.indexes.push(...(opts.shown ?? []))
    Object.assign(state.updates.byName, opts.updates ?? {})
    t.session.stores.hotReloading.set(opts.hot ?? [])
    return t
}

async function render(t: ReturnType<typeof view>) {
    const got = (await PluginSettings({}, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { got, host }
}

describe('PluginSettings 머리', () => {
    it('플러그인이 없으면 안내 글과 아래 단추 둘', async () => {
        const { host } = await render(view([]))
        expect(host.querySelector('h2')!.textContent).toBe(en.plugin)
        expect(host.querySelector('span.text-draculared')!.textContent).toBe(en.pluginWarn)
        expect(host.querySelector('.border-1 > span.text-textcolor2')!.textContent).toBe(en.noPlugins)
        expect(Array.from(host.querySelectorAll('div.mt-2.flex.gap-2 > button')).map((b) => b.getAttribute('data-act'))).toEqual([A.importPlugin, A.pluginTools])
    })
    it('plugins 가 비어 있지 않으면 안내 글이 없고, 줄 사이에 가름선이 있다', async () => {
        const { host } = await render(view([plugin('a'), plugin('b')]))
        expect(host.querySelector('.border-1 > span.text-textcolor2')).toBeNull()
        expect(host.querySelectorAll('div.seperator').length).toBe(1)
    })
})

describe('PluginSettings 줄', () => {
    it('이름(displayName 이 먼저), Hot 표시, 켜기·끄기와 지우기 단추의 동작과 인자', async () => {
        const { host } = await render(view([plugin('first', { displayName: 'First One' }), plugin('second', { enabled: false })], { hot: ['second'] }))
        const heads = Array.from(host.querySelectorAll('div[role="button"]'))
        expect(heads.map((h) => h.querySelector('.font-bold span')!.textContent)).toEqual(['First One', 'second'])
        expect(heads.map((h) => h.querySelector('.font-bold')!.textContent!.includes('Hot'))).toEqual([false, true])
        expect(heads[0].getAttribute('data-act')).toBe(A.toggleParams)
        expect(JSON.parse(heads[0].getAttribute('data-args')!)).toEqual({ index: 0 })
        const buttons = Array.from(heads[1].querySelectorAll(':scope > button'))
        expect(buttons.map((b) => b.getAttribute('data-act'))).toEqual([A.togglePower, A.remove])
        expect(JSON.parse(buttons[0].getAttribute('data-args')!)).toEqual({ index: 1, name: 'second' })
        expect(buttons[0].hasAttribute('data-prevent')).toBe(true)
        // 켜진 것은 PowerIcon, 꺼진 것은 PowerOffIcon
        expect(heads[0].querySelector('svg.lucide-power')).not.toBeNull()
        expect(heads[1].querySelector('svg.lucide-power-off')).not.toBeNull()
    })
    it('V2·V2.1 은 경고 단추, 링크는 http(s) 만 새 창 링크로', async () => {
        const { host } = await render(view([
            plugin('v2', { version: 2 }),
            plugin('v21', { version: '2.1' }),
            plugin('v3', { customLink: [{ link: 'https://a.example/doc', hoverText: 'doc' }, { link: 'ftp://nope' }, { link: 'http://b.example' }] }),
        ]))
        const warns = Array.from(host.querySelectorAll('button.text-yellow-400'))
        expect(warns.length).toBe(2)
        expect(warns[0].getAttribute('data-act')).toBe(A.showV2Warning)
        const links = Array.from(host.querySelectorAll('a'))
        expect(links.map((a) => [a.getAttribute('href'), a.getAttribute('title'), a.getAttribute('target'), a.getAttribute('rel')])).toEqual([
            ['https://a.example/doc', 'doc', '_blank', 'nofollow noopener noreferrer'],
            ['http://b.example', null, '_blank', 'nofollow noopener noreferrer'],
        ])
    })
    it('새 판 단추는 확인이 끝나 새 판이 있다고 나온 플러그인에만 있다', async () => {
        const t = view([plugin('a', { updateURL: 'https://x/a.js' }), plugin('b', { updateURL: 'https://x/b.js' }), plugin('c')], {
            updates: { a: { version: '2.0.0', updateURL: 'https://x/a.js' }, b: null, c: { version: '9', updateURL: 'https://x/c.js' } },
        })
        const { host } = await render(t)
        const found = Array.from(host.querySelectorAll('button.text-green-400'))
        expect(found.length).toBe(1)
        expect(found[0].getAttribute('data-act')).toBe(A.update)
        expect(JSON.parse(found[0].getAttribute('data-args')!)).toEqual({ index: 0, name: 'a' })
    })
    it('V1 은 경고 글(API V1, API V3)만 있고 인자 칸은 없다', async () => {
        const { host } = await render(view([plugin('old', { version: 1, arguments: { a: 'string' }, realArg: { a: 'x' } })], { shown: [0] }))
        expect(host.querySelector('span.text-draculared.text-xs:not(.mb-4)')!.textContent).toBe(
            en.pluginVersionWarn.replace('{{plugin_version}}', 'API V1').replace('{{required_version}}', 'API V3'))
        expect(host.querySelector('.bg-dark-900\\/50')).toBeNull()
    })
})

describe('PluginSettings 인자 칸', () => {
    const rich = plugin('rich', {
        arguments: { mode: ['fast', 'slow'], title: 'string', body: 'string', pick: 'string', level: 'int', flag: 'int', size: 'int', hidden_x: 'string', other: 'bool' },
        realArg: { mode: 'slow', title: 'T', body: 'B', pick: 'b', level: 3, flag: '1', size: 2, hidden_x: 's' },
        argMeta: {
            mode: { name: '모드', description: '고른다', divider: '' },
            title: { placeholder: '제목' },
            body: { textarea: '1', divider: '글' },
            pick: { radio: 'A|a,B|b' },
            flag: { checkbox: '1' },
            size: { radio: 'S|1,M|2' },
        },
    })
    it('펼치지 않으면 인자 칸이 없고, 펼치면 hidden_ 가 아닌 인자마다 칸이 있다', async () => {
        expect((await render(view([rich]))).host.querySelector('.bg-dark-900\\/50')).toBeNull()
        const { host } = await render(view([rich], { shown: [0] }))
        const titles = Array.from(host.querySelectorAll('.bg-dark-900\\/50 > span.mb-2.mt-6')).map((s) => s.textContent)
        expect(titles).toEqual(['모드', 'title', 'body', 'pick', 'level', 'flag', 'size', 'other'])
    })
    it('구분선: 글이 없으면 선만, 있으면 글 가운데', async () => {
        const { host } = await render(view([rich], { shown: [0] }))
        expect(host.querySelector('.bg-dark-900\\/50 > div.mt-6[aria-hidden="true"]')).not.toBeNull()
        expect(host.querySelector('span.text-textarea.text-nowrap')!.textContent).toBe('글')
        expect(host.querySelector('span.mb-2.text-sm.text-textcolor2')!.textContent).toBe('고른다')
    })
    it('선택 칸: 옵션 글자는 원본처럼 a, 고른 값은 realArg', async () => {
        const { host } = await render(view([rich], { shown: [0] }))
        const select = host.querySelector('select')!
        expect(select.getAttribute('data-act-change')).toBe(A.setArgSelect)
        expect(JSON.parse(select.getAttribute('data-args-change')!)).toEqual({ index: 0, name: 'rich', arg: 'mode' })
        const options = Array.from(select.querySelectorAll('option'))
        expect(options.map((o) => [o.getAttribute('value'), o.textContent, o.hasAttribute('selected')])).toEqual([['fast', 'a', false], ['slow', 'a', true]])
    })
    it('글, 글칸, 라디오, 숫자, 체크, 숫자 라디오', async () => {
        const { host } = await render(view([rich], { shown: [0] }))
        expect(host.querySelector('input[type="text"]')!.getAttribute('value')).toBe('T')
        expect(host.querySelector('input[type="text"]')!.getAttribute('placeholder')).toBe('제목')
        expect(host.querySelector('input[type="text"]')!.getAttribute('data-act-input')).toBe(A.setArgText)
        expect(host.querySelector('textarea')!.textContent).toBe('B')
        const boxes = Array.from(host.querySelectorAll('input[type="checkbox"]'))
        // 글 라디오 둘(A, B), 체크 하나, 숫자 라디오 둘(S, M)
        expect(boxes.map((b) => b.hasAttribute('checked'))).toEqual([false, true, true, false, true])
        expect(boxes.map((b) => JSON.parse(b.getAttribute('data-args-change')!).onChange.name)).toEqual([A.setArgTextRadio, A.setArgTextRadio, A.setArgCheckbox, A.setArgIntRadio, A.setArgIntRadio])
        expect(JSON.parse(boxes[1].getAttribute('data-args-change')!).onChange.args).toEqual({ index: 0, name: 'rich', arg: 'pick', option: 'b' })
        const number = host.querySelector('input[type="number"]')!
        expect(number.getAttribute('value')).toBe('3')
        // NumberInput 은 자기 동작이 부모의 동작 참조(bind)를 부른다
        expect(JSON.parse(number.getAttribute('data-args-input')!).bind).toEqual({ name: A.setArgNumber, args: { index: 0, name: 'rich', arg: 'level' } })
        const names = Array.from(host.querySelectorAll('label')).map((l) => l.textContent!.trim())
        expect(names).toEqual(['A', 'B', en.enable, 'S', 'M'])
    })
    it('type 이 모르는 값(bool)이면 제목만 있고 칸이 없다', async () => {
        const { host } = await render(view([plugin('x', { arguments: { other: 'bool' }, realArg: {} })], { shown: [0] }))
        expect(host.querySelector('.bg-dark-900\\/50')!.children.length).toBe(1)
    })
})
