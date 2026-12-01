import { ASSET_INPUT_ACTION } from '../../../app/actions/ChatScreens/AssetInputActions'
import { DEFAULT_CHAT_ACTION as A, defaultChatViewState } from '../../../app/actions/ChatScreens/DefaultChatScreenActions'
import { defaultChatScreenState } from '../../../app/chat'
import type { character, groupChat } from '../../../domain/character'
import { isOnboardingPending } from '../../../domain/onboardingModel'
import { act, acts, classAttr, each, EMPTY, icon, item, raw, scopeClass, styleAttr, when } from '../../core'
import type { Html, ViewContext } from '../../core'
import { AssetInput } from '../AssetInput'
import { Suggestion } from '../Suggestion'
import { requireInlayAsset } from './services'
import { createScopedHtml } from './scope'

const SCOPE = scopeClass('lib/ChatScreens/DefaultChatScreen.svelte')
const html = createScopedHtml(SCOPE)
const KEY_FIELDS = ['key', 'ctrlKey', 'shiftKey', 'isComposing'] as const

async function attachment(file: string, ctx: ViewContext): Promise<Html> {
    const asset = await requireInlayAsset(ctx)(file)
    let preview: Html
    if (!asset) preview = html`<div class="max-w-24 max-h-24">${file}</div>`
    else if (asset.type === 'image') preview = html`<img src="${asset.data}" alt="Inlay" class="max-w-48 max-h-48 border border-darkborderc">`
    else if (asset.type === 'video') preview = html`<video controls class="max-w-48 max-h-48 border border-darkborderc"><source src="${asset.data}" type="video/mp4" /><track kind="captions" />Your browser does not support the video tag.</video>`
    else if (asset.type === 'audio') preview = html`<audio controls class="max-w-48 max-h-24 border border-darkborderc"><source src="${asset.data}" type="audio/mpeg" />Your browser does not support the audio tag.</audio>`
    else preview = html`<div class="max-w-24 max-h-24">${file}</div>`
    return preview
}

export async function renderChatInput(ctx: ViewContext, currentCharacter: character | groupChat): Promise<Html> {
    const db = ctx.getDatabase()!
    const state = defaultChatScreenState(ctx.local, db)
    const view = defaultChatViewState(ctx.local)
    const inputHeight = view.inputHeight.get()
    const translateHeight = view.inputTranslateHeight.get()
    const files = state.fileInput.get()
    const fixed = db.fixedChatTextarea
    // Shift+Enter 는 항상 줄바꿈 고정(exact+Enter 로 수식키 없는 Enter 만 전송에 매칭).
    const submitKeys = db.sendWithEnter ? ['exact+Enter', 'exact+ctrl+m'] : ['exact+ctrl+m']
    const inputEvents = acts(
        { name: A.setMessageInput, event: 'input', value: 'self', measure: ['self'], delay: 0 },
        { name: A.syncInputSize, event: 'elresize', args: { reverse: false }, measure: ['self'] },
        { name: A.keydown, event: 'keydown', keys: submitKeys, fields: [...KEY_FIELDS], prevent: true, detach: true },
        { name: A.postPastedFile, event: 'paste' },
        { name: A.postPastedFile, event: 'drop', dragtype: 'Files', prevent: true },
    )
    const translateEvents = acts(
        { name: A.setMessageInputTranslate, event: 'input', value: 'self', measure: ['self'], delay: 0 },
        { name: A.syncInputSize, event: 'elresize', args: { reverse: true }, measure: ['self'] },
        { name: A.keydownTranslate, event: 'keydown', keys: submitKeys, fields: [...KEY_FIELDS], prevent: true, detach: true },
    )
    const attachments = await Promise.all(files.map((file) => attachment(file, ctx)))

    return html`<div${classAttr(`${fixed ? 'sticky pt-2 pb-2 right-0 bottom-0 bg-bgcolor' : 'mt-2 mb-2'} flex items-stretch w-full`)}${styleAttr(fixed ? 'z-index:29;' : '')}>${
        when(db.useChatSticker && currentCharacter.type !== 'group', () => html`<div${classAttr('ml-4 bg-textcolor2 flex justify-center items-center  w-12 h-12 rounded-md hover:bg-blue-500 transition-colors ' + (state.toggleStickers.get() ? 'text-green-500' : 'text-textcolor'))}${act({ name: A.toggleStickers })}>${icon('Laugh')}</div>`)
    }<textarea class="peer text-input-area focus:border-textcolor transition-colors outline-hidden text-textcolor p-2 min-w-0 border border-r-0 bg-transparent rounded-md rounded-r-none input-text text-xl grow ml-4 border-darkborderc resize-none overflow-y-hidden overflow-x-hidden max-w-full placeholder:text-sm"${inputEvents}${styleAttr('', { height: inputHeight })}>${state.messageInput.get()}</textarea>${
        ctx.stores.doingChat.get()
            ? html`<button aria-labelledby="cancel" class="peer-focus:border-textcolor  flex justify-center border-y border-darkborderc items-center text-textcolor p-3 hover:bg-blue-500 hover:text-white transition-colors"${act({ name: A.abortChat })}${styleAttr('', { height: inputHeight })}><div${classAttr(`loadmove chat-process-stage-${ctx.stores.chatProcessStage.get()} ${SCOPE}`, { autoload: state.autoMode.get() })}></div></button>`
            : html`<button class="flex justify-center border-y border-darkborderc items-center text-textcolor p-3 peer-focus:border-textcolor hover:bg-blue-500 hover:text-white transition-colors button-icon-send"${act({ name: A.send, detach: true })}${styleAttr('', { height: inputHeight })}>${icon('Send')}</button>`
    }${
        currentCharacter.chaId !== '§playground'
            ? html`<button class="peer-focus:border-textcolor mr-2 flex border-y border-r border-darkborderc justify-center items-center text-textcolor p-3 rounded-r-md hover:bg-blue-500 hover:text-white transition-colors"${act({ name: A.toggleMenu, stop: true })}${styleAttr('', { height: inputHeight })}>${icon('MenuIcon')}</button>`
            : html`<div class="peer-focus:border-textcolor mr-2 flex border-y border-r border-darkborderc justify-center items-center text-textcolor p-3 rounded-r-md hover:bg-blue-500 hover:text-white transition-colors"${act({ name: A.addPlaygroundMessage })}${styleAttr('', { height: inputHeight })}>${icon('Plus')}</div>`
    }</div>${
        when(db.useAutoTranslateInput && currentCharacter.chaId !== '§playground', () => html`<div class="flex items-center mt-2 mb-2"><label for="messageInputTranslate" class="text-textcolor ml-4">${icon('LanguagesIcon')}</label><textarea id="messageInputTranslate" class="text-textcolor rounded-md p-2 min-w-0 bg-transparent input-text text-xl grow ml-4 mr-2 border-darkbutton resize-none focus:bg-selected overflow-y-hidden overflow-x-hidden max-w-full"${translateEvents} placeholder="${ctx.language.enterMessageForTranslateToEnglish}"${styleAttr('', { height: translateHeight })}>${state.messageInputTranslate.get()}</textarea></div>`)
    }${
        when(files.length > 0, () => html`<div class="flex items-center ml-4 flex-wrap p-2 m-2 border-darkborderc border rounded-md">${each(attachments, (preview, i) => html`<div class="relative"${item(files[i])}>${preview}<button class="absolute -right-1 -top-1 p-1 bg-darkbg text-textcolor rounded-md transition-colors hover:text-draculared focus:text-draculared"${act({ name: A.removeFileInput, args: { index: i } })}>${icon('XIcon', { size: 18 })}</button></div>`)}</div>`)
    }${
        state.toggleStickers.get() ? html`<div class="ml-4 flex flex-wrap">${await AssetInput({ currentCharacter, onSelect: { name: ASSET_INPUT_ACTION.select } }, ctx)}</div>` : EMPTY
    }${
        db.useAutoSuggestions ? await Suggestion({}, ctx) : EMPTY
    }${
        when(ctx.stores.chatPanelStore.length > 0, () => html`<div class="mx-4 my-2 flex flex-col gap-2">${each(ctx.stores.chatPanelStore, (panel) => html`<section${classAttr(`rounded-md border border-darkborderc bg-darkbg/80 p-3 text-textcolor ${panel.className ?? ''}`)} data-plugin-chat-panel="${panel.id}">${raw(panel.html)}</section>`)}</div>`)
    }${
        when(isOnboardingPending(currentCharacter, currentCharacter.chats[currentCharacter.chatPage]), () => html`<div class="mx-4 my-2 flex justify-center"><button class="w-full max-w-xl flex items-center gap-3 px-4 py-3 rounded-md border border-darkborderc bg-darkbg text-left text-textcolor hover:bg-selected transition-colors"${act({ name: A.openOnboarding, args: { closeMenu: false } })}>${icon('CompassIcon', { size: 20, class: 'shrink-0 text-textcolor2' })}<span class="flex flex-col min-w-0 flex-1"><span class="text-sm font-semibold">${ctx.language.onboardingAvailable}</span><span class="text-xs text-textcolor2">${ctx.language.onboardingAvailableDesc}</span></span>${icon('ChevronRightIcon', { size: 18, class: 'shrink-0 text-textcolor2' })}</button></div>`)
    }`
}
