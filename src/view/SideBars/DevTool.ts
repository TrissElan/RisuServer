// 원본: reference/src/lib/SideBars/DevTool.svelte
//
// 개발 도구 쪽(변수, 토큰 수, 자동 조종, 프롬프트 미리보기, 로어북 시험, 모듈 미리보기, 요청 기록).
// 동작은 src/app/actions/SideBars/DevToolActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - 원본의 $state previewMode, previewJoin, instructType, instructCustom, autopilot 은 지역 상태이다(devToolLocalState).
// - 원본의 {#await getCharToken/getChatToken/tokenizePreset} 은 서버가 기다렸다가 then 쪽을 그린다(context.ts 규약).
//   토큰 수는 그리는 때의 선택된 캐릭터·채팅으로 센다. 그래서 캐릭터가 바뀌면 다시 센다(원본의 {#await} 와 같다).
//   getChatToken 은 createChatTokenizer(0, 'name') 로 메시지를 세는데, 여기서 세는 메시지는 이름·멀티모달·생각이 없어
//   tokenizeChat 이 tokenize(content) 와 같다(characterTokens.ts:39-54, chatTokenizer.ts:60-76). 그래서 ViewServices.tokenize 로 그 토크나이저를 대신한다.
// - 원본의 scriptstate[key] bind:value 는 DB 의 그 채팅을 고친다(동작 setScriptState). autopilot·미리보기 방식의 bind:value 는 지역 상태이다.
// - 이 컴포넌트에는 <style> 이 없다(원본 확인). 범위 class 도 없다.
// - AI 요청은 단추를 눌렀을 때만 보낸다(원본 preview·Run). 그리는 중에는 아무 AI 요청도 보내지 않는다(원본에 onMount·$effect 가 없다).
import { DEV_TOOL, DEV_TOOL_ACTION, devToolLocalState } from '../../app/actions/SideBars/DevToolActions'
import type { CreateChatTokenizer } from '../../engine/contracts/tokenizer'
import { chatTemplates } from '../../engine/prompt/chatTemplate'
import { tokenizePreset } from '../../engine/prompt/presetTokens'
import { getCharToken, getChatToken } from '../../engine/tokenizer/characterTokens'
import { act, dep, EMPTY, html, icon, regionId, when } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { Accordion } from '../UI/Accordion'
import { Button } from '../UI/GUI/Button'
import { NumberInput } from '../UI/GUI/NumberInput'
import { OptionInput } from '../UI/GUI/OptionInput'
import { SelectInput } from '../UI/GUI/SelectInput'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'
import { TextInput } from '../UI/GUI/TextInput'

// 원본: reference/src/lib/SideBars/DevTool.svelte
export const DevTool: Component = async (_props, ctx) => {
    return ctx.region(regionId(DEV_TOOL), [dep.db, dep.local(DEV_TOOL), dep.session('selectedCharID')], (c) => renderDevTool(c))
}

// 원본 getChatToken 이 쓰는 채팅 토크나이저. 세는 메시지에 이름·멀티모달·생각이 없으므로 tokenize(content) 로 센다.
function chatTokenizer(ctx: ViewContext): CreateChatTokenizer {
    return () => ({
        tokenizeChat: (data) => ctx.services.tokenize(data.content),
        tokenizeChats: async (data) => {
            let total = 0
            for (const chat of data) {
                total += await ctx.services.tokenize(chat.content)
            }
            return total
        },
        tokenizeMultiModal: () => 0,
    })
}

async function renderDevTool(ctx: ViewContext): Promise<Html> {
    const db = ctx.getDatabase()!
    const selected = ctx.stores.selectedCharID.get()
    const char = db.characters[selected]
    const chat = char.chats[char.chatPage]
    const state = devToolLocalState(ctx.local)
    // 지역 상태는 쓰이는 곳이 아니어도 읽어 둔다(원본의 $state 는 컴포넌트가 사는 동안 남는다).
    const previewMode = state.previewMode.get()
    const previewJoin = state.previewJoin.get()
    const instructType = state.instructType.get()
    const instructCustom = state.instructCustom.get()
    const autopilot = state.autopilot

    // Variables(원본 111-128행)
    const scriptstate = chat.scriptstate
    const keys = scriptstate ? Object.keys(scriptstate) : []
    const variableRows = await Promise.all(keys.map(async (key) => {
        const value = scriptstate![key]
        const input = typeof value === 'object'
            ? html`<div class="p-2 text-center">Object</div>`
            : typeof value === 'string'
                ? await TextInput({ value, bind: { name: DEV_TOOL_ACTION.setScriptState, args: { key } } }, ctx)
                : typeof value === 'number'
                    ? await NumberInput({ value, bind: { name: DEV_TOOL_ACTION.setScriptState, args: { key } } }, ctx)
                    : EMPTY
        return html`<span>${key}</span>${input}`
    }))
    const variables = keys.length > 0 ? html`${variableRows}` : html`<div class="p-2 text-center">No variables</div>`

    // Tokens(원본 130-161행)
    const charToken = await getCharToken(ctx.services.tokenize, char)
    const chatToken = await getChatToken(chatTokenizer(ctx), chat)
    const presetToken = db.promptTemplate ? await tokenizePreset(ctx.services.tokenizeAccurate, db.promptTemplate) : null
    const tokens = html`<span>Character Persistant</span><div class="p-2 text-center">${charToken.persistant} Tokens</div><span>Character Dynamic</span><div class="p-2 text-center">${charToken.dynamic} Tokens</div><span>Current Chat</span><div class="p-2 text-center">${chatToken} Tokens</div>${when(db.promptTemplate, () => html`<span>Prompt Template</span><div class="p-2 text-center">${presetToken} Tokens</div>`)}`

    // Autopilot(원본 163-239행)
    const autopilotRows = await Promise.all(autopilot.map((text, i) => TextAreaInput({
        value: text,
        bind: { name: DEV_TOOL_ACTION.setAutopilot, args: { index: i } },
        instance: `autopilot-${i}`,
    }, ctx)))
    const autopilotBody = html`<div class="flex flex-col p-2 border border-darkborderc rounded-md">${autopilotRows}</div><div class="flex justify-end"><button class="text-textcolor2 hover:text-textcolor"${act({ name: DEV_TOOL_ACTION.removeAutopilot })}>${icon('TrashIcon')}</button><button class="text-textcolor2 hover:text-textcolor"${act({ name: DEV_TOOL_ACTION.addAutopilot })}>${icon('PlusIcon')}</button><button class="text-textcolor2 hover:text-textcolor"${act({ name: DEV_TOOL_ACTION.importAutopilot })}>${icon('HardDriveUploadIcon')}</button></div>${await Button({ className: 'mt-2', onclick: { name: DEV_TOOL_ACTION.run }, children: html`Run` }, ctx)}`

    // Preview Prompt(원본 242-268행)
    const previewModeOptions = html`${await OptionInput({ value: 'chat', bound: previewMode === 'chat', children: html`Chat` }, ctx)}${await OptionInput({ value: 'instruct', bound: previewMode === 'instruct', children: html`Instruct` }, ctx)}`
    const previewModeSelect = await SelectInput({ value: previewMode, bind: { name: DEV_TOOL_ACTION.setPreviewMode }, children: previewModeOptions }, ctx)
    const templateOptions = html`${await Promise.all(Object.keys(chatTemplates).map((template) => OptionInput({ value: template, bound: template === instructType, children: html`${template}` }, ctx)))}${await OptionInput({ value: 'jinja', bound: instructType === 'jinja', children: html`Custom Jinja` }, ctx)}`
    const instructTypeSelect = await SelectInput({ value: instructType, bind: { name: DEV_TOOL_ACTION.setInstructType }, children: templateOptions }, ctx)
    const instructCustomArea = await TextAreaInput({ value: instructCustom, bind: { name: DEV_TOOL_ACTION.setInstructCustom }, instance: 'instructCustom' }, ctx)
    const previewJoinOptions = html`${await OptionInput({ value: 'yes', bound: previewJoin === 'yes', children: html`With Join` }, ctx)}${await OptionInput({ value: 'no', bound: previewJoin === 'no', children: html`Without Join` }, ctx)}${await OptionInput({ value: 'prompt', bound: previewJoin === 'prompt', children: html`As Request` }, ctx)}`
    const previewJoinSelect = await SelectInput({ value: previewJoin, bind: { name: DEV_TOOL_ACTION.setPreviewJoin }, children: previewJoinOptions }, ctx)
    const previewBody = html`<span>Type</span>${previewModeSelect}${when(previewMode === 'instruct', () => html`<span>Instruction Type</span>${instructTypeSelect}${when(instructType === 'jinja', () => html`<span>Custom Jinja</span>${instructCustomArea}`)}`)}<span>Join</span>${previewJoinSelect}${await Button({ className: 'mt-2', onclick: { name: DEV_TOOL_ACTION.preview }, children: html`Run` }, ctx)}`

    // Preview Lorebook(원본 270-302행)
    const lorebookBody = html`${await Button({ className: 'mt-2', onclick: { name: DEV_TOOL_ACTION.testLore }, children: html`Test Lore` }, ctx)}${await Button({ className: 'mt-2', onclick: { name: DEV_TOOL_ACTION.matchSources }, children: html`Match Sources` }, ctx)}`

    // 칸들(원본 111-302행)
    const variablesAccordion = await Accordion({ styled: true, name: 'Variables', children: html`<div class="rounded-md border border-darkborderc grid grid-cols-2 gap-2 p-2">${variables}</div>` }, ctx)
    const tokensAccordion = await Accordion({ styled: true, name: 'Tokens', children: html`<div class="rounded-md border border-darkborderc grid grid-cols-2 gap-2 p-2">${tokens}</div><span class="text-sm text-textcolor2">This is a estimate. The actual token count may be different.</span>` }, ctx)
    const autopilotAccordion = await Accordion({ styled: true, name: 'Autopilot', children: autopilotBody }, ctx)
    const previewAccordion = await Accordion({ styled: true, name: 'Preview Prompt', children: previewBody }, ctx)
    const lorebookAccordion = await Accordion({ styled: true, name: 'Preview Lorebook', children: lorebookBody }, ctx)

    // 칸 밖의 단추(원본 304-316행)
    const previewModuleButton = await Button({ className: 'mt-2', onclick: { name: DEV_TOOL_ACTION.previewModule }, children: html`Preview Module` }, ctx)
    const requestLogButton = await Button({ className: 'mt-2', onclick: { name: DEV_TOOL_ACTION.requestLog }, children: html`Request Log` }, ctx)

    // 원본 템플릿은 요소 사이에 줄바꿈이 있어, 블록(칸)과 인라인(단추) 사이에 공백 글이 남는다. 같은 모양으로 낸다.
    return html`${variablesAccordion}
${tokensAccordion}
${autopilotAccordion}
${previewAccordion}
${lorebookAccordion}
${previewModuleButton}
${requestLogButton}`
}
