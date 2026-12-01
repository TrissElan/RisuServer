// 원본: reference/src/lib/Others/PopupEditor.svelte (전체, 125줄)
//
// 크게 고치는 창. 동작: src/app/actions/Others/PopupEditorActions.ts (핸들러와 동작의 대응표와 '잇는 방법'이 그 파일 머리에 있다).
// 영역: 'lib/Others/PopupEditor.svelte' (regionId). 바깥 영역은 App 의 popUpEditorStore 영역이다.
//
// 옮긴 방식
// - props 는 원본과 같이 없다. 대신 서버만 쓰는 prop 둘: risuChatParser(미리 보기의 CBS 처리), monacoEditor(고치는 칸).
//   ViewServices(core/context.ts)에는 risuChatParser 가 없어 prop 으로 받는다. monacoEditor 는 아직 옮겨지지 않았다.
// - 원본 $derived(chatParserValue)와 $effect(토큰 수)는 미리 보기일 때 그리는 중에 계산한다(tokenize 가 실패하면 0. 원본 31-40행).
//   원본 $derived 안의 $state.snapshot 은 값을 바꾸지 않는 시도라 옮기지 않는다.
// - 원본의 onMount 로 MonacoEditor 를 늦게 부르는 일과 '불러오는 중'(language.loading) 갈래는 서버판에 없다.
//   monacoEditor 가 없으면 notMoved('MonacoEditor') 를 던진다(고치는 칸이 그려지지 않는 것을 조용히 두지 않는다).
// - 원본 class 객체(bg-blue-500 / bg-gray-500)는 조건에 맞는 글을 앞에 두고 원본 순서대로 붙인다.
// - 토글 칸은 이미 옮겨진 Toggles 를 noContainer 로 그린다.
// - 원본의 onclick 세 개(배경, X, 안쪽 상자)는 data-act / data-stop 으로 옮긴다. 안쪽 상자는 동작 이름이 없고 전달만 막는다.
// - 원본 <style> 블록이 없어 범위 class 는 달지 않는다.
// - 원본 select 의 bind:value 는 option 의 selected 로 옮긴다(OptionInput 과 같은 방식).
import { POPUP_EDITOR, POPUP_EDITOR_ACTION as A, popupEditorLocalState } from '../../app/actions/Others/PopupEditorActions'
import { act, attr, dep, EMPTY, html, regionId } from '../core'
import type { ActRef, Component, Html } from '../core'
import { Toggles } from '../SideBars/Toggles'

// 고치는 칸(MonacoEditor)을 옮긴 화면 함수의 모양. 아직 없다.
export type MonacoEditorView = Component<{ value: string, language: string, theme: string, bindValue: ActRef }>

export interface PopupEditorProps {
    // 서버만 쓰는 prop. 원본 risuChatParser(parser.svelte.ts:1599)를 세션의 선택된 캐릭터·채팅에 묶은 함수(인자 없이 부른다).
    // 미리 보기를 켠 때만 쓴다. 조립이 AppViewServices.risuChatParser 를 넘긴다.
    risuChatParser?: (data: string) => string
    // 서버만 쓰는 prop. MonacoEditor 를 옮긴 화면 함수. 없으면 notMoved('MonacoEditor').
    monacoEditor?: MonacoEditorView
}

export const PopupEditor: Component<PopupEditorProps> = async (props, ctx) => {
    return ctx.region(regionId(POPUP_EDITOR), [dep.session('popUpEditorStore'), dep.local(POPUP_EDITOR)], async (c) => {
        const language = c.language
        const popup = c.stores.popUpEditorStore
        const state = popupEditorLocalState(c.local, c.stores)
        const languageMode = state.languageMode.get()
        const previewing = state.previewing.get()
        const showToggles = state.showToggles.get()

        // 원본 10-40행. 미리 보기일 때만 CBS 를 푼 글과 토큰 수를 계산한다.
        let parsed = ''
        let tokens = 0
        if (previewing) {
            if (!props.risuChatParser) {
                throw new Error('PopupEditor: 미리 보기에는 risuChatParser prop 이 필요하다(조립이 넘긴다)')
            }
            parsed = props.risuChatParser(popup.value)
            try {
                tokens = await c.services.tokenize(parsed)
            } catch {
                tokens = 0
            }
        }

        // 원본 62-94행: 머리 도구 줄. markdown·cbs 가 아니면 언어 이름만 보인다.
        let toolbar: Html
        if (['markdown', 'cbs'].includes(languageMode)) {
            const select = previewing
                ? EMPTY
                : html`<select class="risu-select bg-bgcolor border-none rounded px-2 py-1 text-sm"${act({ name: A.setLanguage, event: 'change', value: 'self' })}><option value="markdown"${attr('selected', languageMode === 'markdown', true)}>Markdown</option><option value="cbs" disabled${attr('selected', languageMode === 'cbs', true)}>CBS</option></select>`
            toolbar = html`${select}<button class="bg-blue-500 text-white px-3 py-1 rounded hover:bg-blue-600 transition"${act({ name: A.togglePreview })}>${previewing ? language.edit : language.preview}</button>`
        } else {
            toolbar = html`<span class="bg-bgcolor border-none rounded px-2 py-1 text-sm">${languageMode}</span>`
        }

        // 원본 96-124행: 본문 칸. 미리 보기 또는 고치는 칸(MonacoEditor).
        let body: Html
        if (previewing) {
            const toggleButtonClass = `${showToggles ? 'bg-blue-500 text-white hover:bg-blue-600' : 'bg-gray-500 text-white hover:bg-gray-600'} px-3 py-1 rounded transition`
            const toggles = showToggles
                ? html`<div class="w-96 border-l border-darkborderc overflow-y-auto p-4">${await Toggles({ noContainer: true }, c)}</div>`
                : EMPTY
            body = html`<div class="h-full w-full flex"><div class="flex-1 flex flex-col gap-4 overflow-hidden"><div class="flex-1 overflow-y-auto overflow-x-auto max-w-full border border-darkborderc bg-bgcolor p-4"><pre class="m-0">${parsed}</pre></div><div class="text-sm p-4 text-gray-500 flex overflow-x-auto"><button class="${toggleButtonClass}"${act({ name: A.toggleToggles })}>${language.customPromptTemplateToggle}</button><span class="ml-4">${language.tokens}: ${tokens}</span></div></div>${toggles}</div>`
        } else if (props.monacoEditor) {
            body = await props.monacoEditor({ value: popup.value, language: languageMode, theme: 'vs-dark', bindValue: { name: A.setValue } }, c)
        } else {
            // AGENTS.md 제외하는 기능 > MonacoEditor: 일반 textarea 로 대체한다.
            body = html`<textarea class="w-full h-full bg-bgcolor text-textcolor p-3 font-mono text-sm resize-none focus:outline-none"${act({ name: A.setValue, event: 'input', value: 'self', delay: 100 })}>${popup.value}</textarea>`
        }

        // 원본 18-124행: 바깥 배경(배경 클릭으로 닫기), 안쪽 상자(클릭을 막는다), 머리, 본문.
        return html`<div class="fixed top-0 left-0 w-full h-full bg-black/50 backdrop-blur-sm flex items-center justify-center z-50"${act({ name: A.close })}><div class="bg-darkbg rounded-lg p-4 w-11/12 h-11/12 flex flex-col gap-2"${act({ name: '', stop: true })}><div class="flex items-center justify-between"><h2 class="text-xl font-bold">Popup Editor</h2><div class="flex items-center gap-2">${toolbar}<button class="bg-red-500 text-white px-3 py-1 rounded hover:bg-red-600 transition"${act({ name: A.close })}>X</button></div></div><div class="flex-1 rounded-md overflow-hidden border border-darkborderc">${body}</div></div></div>`
    })
}
