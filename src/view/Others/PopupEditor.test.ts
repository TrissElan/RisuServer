import { describe, expect, it } from 'vitest'
import { POPUP_EDITOR_ACTION as A, popupEditorLocalState } from '../../app/actions/Others/PopupEditorActions'
import { NOT_MOVED_PREFIX } from '../core/notMoved'
import { html } from '../core'
import { createTestView } from '../core/view.testkit'
import { PopupEditor } from './PopupEditor'

// 기대값은 원본 reference/src/lib/Others/PopupEditor.svelte 의 마크업을 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersPopupEditor.test.ts 가 원본을 mount 해 견준다.

const echoParser = (data: string) => `[${data}]`

function setupView(opts: { language?: string, value?: string, previewing?: boolean, tokenize?: (data: string) => Promise<number> } = {}) {
    const t = createTestView({
        db: { characters: [], customSidebarItems: [] },
        services: opts.tokenize ? { tokenize: opts.tokenize } : undefined,
    })
    t.session.stores.popUpEditorStore.open = true
    t.session.stores.popUpEditorStore.value = opts.value ?? 'a < b {{user}}'
    t.session.stores.popUpEditorStore.language = opts.language ?? 'markdown'
    if (opts.previewing) {
        popupEditorLocalState(t.session.local, t.session.stores).previewing.set(true)
    }
    return t
}

describe('PopupEditor 화면', () => {
    it('바깥 배경, 안쪽 상자, 머리, X 단추를 그린다(원본 18-124행)', async () => {
        const t = setupView()
        const got = await PopupEditor({ monacoEditor: async () => html`<i>editor</i>` }, t.ctx)
        expect(got.html).toContain('<div class="fixed top-0 left-0 w-full h-full bg-black/50 backdrop-blur-sm flex items-center justify-center z-50"')
        expect(got.html).toContain('<div class="bg-darkbg rounded-lg p-4 w-11/12 h-11/12 flex flex-col gap-2"')
        expect(got.html).toContain('<h2 class="text-xl font-bold">Popup Editor</h2>')
        expect(got.html).toContain(`data-act="${A.close}"`)
        expect(got.html).toContain('>X</button>')
    })

    it('markdown 이면 언어 select(CBS 는 disabled)와 미리 보기 단추를 그린다(원본 62-80행)', async () => {
        const t = setupView({ language: 'markdown' })
        const got = await PopupEditor({ monacoEditor: async () => html`<i>editor</i>` }, t.ctx)
        expect(got.html).toContain(`<select class="risu-select bg-bgcolor border-none rounded px-2 py-1 text-sm" data-act-change="${A.setLanguage}" data-val-change="self">`)
        expect(got.html).toContain('<option value="markdown" selected="">Markdown</option>')
        expect(got.html).toContain('<option value="cbs" disabled>CBS</option>')
        expect(got.html).toContain('>Preview</button>')
    })

    it('markdown 과 cbs 가 아니면 언어 이름만 그린다(원본 92-94행)', async () => {
        const t = setupView({ language: 'json' })
        const got = await PopupEditor({ monacoEditor: async () => html`<i>editor</i>` }, t.ctx)
        expect(got.html).toContain('<span class="bg-bgcolor border-none rounded px-2 py-1 text-sm">json</span>')
        expect(got.html).not.toContain('<select')
        expect(got.html).not.toContain('>Preview</button>')
    })

    it('고치는 칸은 주어진 monacoEditor 로 그린다(원본 119행, 값은 팝업의 값)', async () => {
        const t = setupView({ value: 'x' })
        let seen: unknown = null
        const got = await PopupEditor({
            monacoEditor: async (props) => {
                seen = props
                return html`<i>editor</i>`
            },
        }, t.ctx)
        expect(got.html).toContain('<i>editor</i>')
        expect(seen).toEqual({ value: 'x', language: 'markdown', theme: 'vs-dark', bindValue: { name: A.setValue } })
    })

    it('고치는 칸 prop 이 없으면 일반 textarea 로 그린다(AGENTS.md 제외하는 기능 > MonacoEditor)', async () => {
        const t = setupView({ value: 'a < b {{user}}' })
        const got = await PopupEditor({}, t.ctx)
        expect(got.html).toContain('<textarea ')
        expect(got.html).toContain(`data-act-input="${A.setValue}"`)
        expect(got.html).toContain('a &lt; b {{user}}</textarea>')
    })
})

describe('PopupEditor 화면: 미리 보기', () => {
    it('미리 보기에서는 CBS 를 푼 글을 이스케이프해 pre 안에 그리고 토큰 수를 쓴다(원본 103-111행)', async () => {
        const t = setupView({ previewing: true, value: 'a < b', tokenize: async () => 7 })
        const got = await PopupEditor({ risuChatParser: echoParser }, t.ctx)
        expect(got.html).toContain('<pre class="m-0">[a &lt; b]</pre>')
        expect(got.html).toContain('<span class="ml-4">Tokens: 7</span>')
        expect(got.html).toContain('>Edit</button>')
        expect(got.html).not.toContain('<select')
    })

    it('토큰 세기가 실패하면 0 이다(원본 $effect 의 catch)', async () => {
        const t = setupView({ previewing: true, tokenize: async () => { throw new Error('boom') } })
        const got = await PopupEditor({ risuChatParser: echoParser }, t.ctx)
        expect(got.html).toContain('<span class="ml-4">Tokens: 0</span>')
    })

    it('토글 단추는 꺼진 상태 색(bg-gray)으로 그리고 토글 칸은 없다(원본 96-107행)', async () => {
        const t = setupView({ previewing: true })
        const got = await PopupEditor({ risuChatParser: echoParser }, t.ctx)
        expect(got.html).toContain(`<button class="bg-gray-500 text-white hover:bg-gray-600 px-3 py-1 rounded transition" data-act="${A.toggleToggles}">Custom Toggles</button>`)
        expect(got.html).not.toContain('w-96')
    })

    it('토글 단추가 켜진 상태면 파란 색과 토글 칸을 그린다(원본 118-119행)', async () => {
        const t = setupView({ previewing: true })
        popupEditorLocalState(t.session.local, t.session.stores).showToggles.set(true)
        const got = await PopupEditor({ risuChatParser: echoParser }, t.ctx)
        expect(got.html).toContain(`<button class="bg-blue-500 text-white hover:bg-blue-600 px-3 py-1 rounded transition" data-act="${A.toggleToggles}">Custom Toggles</button>`)
        expect(got.html).toContain('<div class="w-96 border-l border-darkborderc overflow-y-auto p-4">')
    })

    it('미리 보기인데 risuChatParser 가 없으면 오류로 끝낸다', async () => {
        const t = setupView({ previewing: true })
        await expect(PopupEditor({}, t.ctx)).rejects.toThrow('risuChatParser')
    })
})
