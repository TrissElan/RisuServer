// 채팅 입력 영역과 메뉴, 첫 메시지(인사말) 넘기기 등 DefaultChatScreen 이 직접 하던 나머지 일.
// 원본: reference/src/lib/ChatScreens/DefaultChatScreen.svelte:404-448 (입력 번역), 616-654·1019-1031 (파일 붙이기), 689-695 (놀이터 +), 766-777 (스티커),
//       862-887 (첫 메시지 넘기기), 899-905 (제작자 글 닫기), 912-1073 (메뉴)
//
// 원본에서 브라우저에서만 되는 일이라 옮기지 않은 것(보고에 적었다):
//   DefaultChatScreen.svelte:380-402 입력칸 높이 맞추기(updateInputSize*)
//   DefaultChatScreen.svelte:450-504 스크린샷(html-to-image, canvas 합치기, 파일 내려받기)
//   DefaultChatScreen.svelte:96-132 메시지로 스크롤(요소 찾기, scrollIntoView, 강조)
import type { PostFileResult, ChatFileInput } from '../../engine/inlay/chatFiles'
import type { ChatCtx } from './context'
import { updateSuggestions } from './suggestion'

// 원본: DefaultChatScreen.svelte:404-448 (updateInputTransateMessage)
// 입력칸의 글은 이 함수가 불리기 전에 지역 상태(messageInput, messageInputTranslate)에 들어와 있다(입력 동작이 먼저 쓴다).
export async function updateInputTranslateMessage(ctx: ChatCtx, reverse: boolean): Promise<void> {
    const { deps } = ctx
    const st = ctx.screen()
    if (!deps.getDb().useAutoTranslateInput) {
        return
    }
    const applyTranslated = (translatedMessage: string) => {
        if (translatedMessage) {
            if (reverse) {
                st.messageInput.set(translatedMessage)
            }
            else {
                st.messageInputTranslate.set(translatedMessage)
            }
        }
    }
    if (deps.isExpTranslator()) {
        if (!reverse) {
            st.messageInputTranslate.set('')
            return
        }
        if (st.messageInputTranslate.get() === '') {
            st.messageInput.set('')
            return
        }
        const lastMessageInputTranslate = st.messageInputTranslate.get()
        await deps.sleep(1500)
        if (lastMessageInputTranslate === st.messageInputTranslate.get()) {
            applyTranslated(await deps.translate(reverse ? st.messageInputTranslate.get() : st.messageInput.get(), reverse))
        }
        return
    }
    if (reverse && st.messageInputTranslate.get() === '') {
        st.messageInput.set('')
        return
    }
    if (!reverse && st.messageInput.get() === '') {
        st.messageInputTranslate.set('')
        return
    }
    applyTranslated(await deps.translate(reverse ? st.messageInputTranslate.get() : st.messageInput.get(), reverse))
}

// 원본: DefaultChatScreen.svelte:640-647, 1022-1029 (postChatFile 의 결과를 입력칸에 반영)
function applyPostFileResults(ctx: ChatCtx, results: PostFileResult[] | null): void {
    if (!results) {
        return
    }
    const st = ctx.screen()
    for (const res of results) {
        if (res?.type === 'asset') {
            st.fileInput.set([...st.fileInput.get(), res.data])
        }
        if (res?.type === 'text') {
            st.messageInput.set(st.messageInput.get() + `{{file::${res.name}::${res.data}}}`)
        }
    }
}

// 원본: DefaultChatScreen.svelte:1019-1031 (메뉴의 파일 올리기). 원본은 postChatFile(messageInput) 이 파일 고르기 창을 띄운다.
// 서버는 창을 띄우지 못하므로 브라우저가 고른 파일(picked)을 받는다. 고르지 않았으면 null.
export async function postFileFromMenu(ctx: ChatCtx, picked: ChatFileInput[] | null): Promise<void> {
    const results = await ctx.deps.postChatFile(ctx.screen().messageInput.get(), picked)
    applyPostFileResults(ctx, results)
}

// 원본: DefaultChatScreen.svelte:616-654 (입력칸에 그림을 붙여 넣을 때). 브라우저가 파일을 읽어 이름과 바이트를 보낸다.
export async function postPastedFile(ctx: ChatCtx, file: ChatFileInput): Promise<void> {
    const results = await ctx.deps.postChatFile({ name: file.name, data: file.data }, null)
    applyPostFileResults(ctx, results)
}

// 원본: DefaultChatScreen.svelte:751-754 (붙인 파일의 X 단추)
export function removeFileInput(ctx: ChatCtx, index: number): void {
    const st = ctx.screen()
    const next = [...st.fileInput.get()]
    next.splice(index, 1)
    st.fileInput.set(next)
}

// 원본: DefaultChatScreen.svelte:766-777 (스티커 고르기). additionalAsset 은 [이름, 경로, 확장자?].
export function addStickerToInput(ctx: ChatCtx, additionalAsset: string[]): void {
    let fileType = 'img'
    if (additionalAsset.length > 2 && additionalAsset[2]) {
        const fileExtension = additionalAsset[2]
        if (fileExtension === 'mp4' || fileExtension === 'webm') {
            fileType = 'video'
        }
        else if (fileExtension === 'mp3' || fileExtension === 'wav') {
            fileType = 'audio'
        }
    }
    const st = ctx.screen()
    st.messageInput.set(st.messageInput.get() + `<span class='notranslate' translate='no'>{{${fileType}::${additionalAsset[0]}}}</span> *${additionalAsset[0]} added*`)
}

// 원본: DefaultChatScreen.svelte:592-594 (스티커 단추)
export function toggleStickers(ctx: ChatCtx): void {
    const st = ctx.screen()
    st.toggleStickers.set(!st.toggleStickers.get())
}

// 원본: DefaultChatScreen.svelte:679-682, 513-515 (메뉴 단추는 열고 닫는다. 바깥을 누르면 닫는다)
export function toggleMenu(ctx: ChatCtx): void {
    const st = ctx.screen()
    st.openMenu.set(!st.openMenu.get())
}

export function closeMenu(ctx: ChatCtx): void {
    ctx.screen().openMenu.set(false)
}

// 원본: DefaultChatScreen.svelte:689-695 (놀이터의 + 단추: 빈 char 메시지를 더한다)
export function addPlaygroundMessage(ctx: ChatCtx): void {
    ctx.messages().push({
        role: 'char',
        data: '',
    })
    ctx.char().chats[ctx.char().chatPage] = ctx.chat()
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: DefaultChatScreen.svelte:862-874 (첫 메시지 다음 인사말)
export function rerollFirstMessage(ctx: ChatCtx): void {
    const cha = ctx.char()
    const chat = ctx.chat()
    if (cha.type !== 'group') {
        if (chat.fmIndex! >= (cha.alternateGreetings.length - 1)) {
            chat.fmIndex = -1
        }
        else {
            chat.fmIndex! += 1
        }
    }
    cha.chats[cha.chatPage] = chat
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: DefaultChatScreen.svelte:875-887 (첫 메시지 이전 인사말)
export function unRerollFirstMessage(ctx: ChatCtx): void {
    const cha = ctx.char()
    const chat = ctx.chat()
    if (cha.type !== 'group') {
        if (chat.fmIndex === -1) {
            chat.fmIndex = (cha.alternateGreetings.length - 1)
        }
        else {
            chat.fmIndex! -= 1
        }
    }
    cha.chats[cha.chatPage] = chat
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: DefaultChatScreen.svelte:899-905 (제작자 글 닫기)
export function removeCreatorQuote(ctx: ChatCtx): void {
    const cha = ctx.char()
    if (cha.type !== 'group') {
        cha.removedQuotes = true
    }
    ctx.deps.getDb().characters[ctx.selectedCharID()] = cha
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: DefaultChatScreen.svelte:1003-1005 (메뉴의 입력 자동 번역 켜기/끄기)
export function toggleAutoTranslateInput(ctx: ChatCtx): void {
    const db = ctx.deps.getDb()
    db.useAutoTranslateInput = !db.useAutoTranslateInput
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: DefaultChatScreen.svelte:1038-1040 (메뉴의 자동 제안 켜기/끄기). 켠다고 요청을 보내지는 않는다(src/app/chat/suggestion.ts 머리 주석).
export function toggleAutoSuggestions(ctx: ChatCtx): void {
    const db = ctx.deps.getDb()
    db.useAutoSuggestions = !db.useAutoSuggestions
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: DefaultChatScreen.svelte:1046-1050 (메뉴의 모듈 단추: 채팅의 modules 를 비어 있게라도 만들고 목록 창을 연다)
// 목록 창을 여는 일(openModuleList)은 부모의 상태라 화면이 한다.
export function prepareModuleList(ctx: ChatCtx): void {
    ctx.chat().modules ??= []
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: DefaultChatScreen.svelte:980-993 (메뉴의 기억 창 단추)
export function openHypaMemoryModal(ctx: ChatCtx): void {
    const { deps } = ctx
    const db = deps.getDb()
    if (db.hypav2) {
        ctx.chat().hypaV2Data ??= {
            lastMainChunkID: 0,
            mainChunks: [],
            chunks: [],
        }
        deps.session.dialog.showHypaV2Alert()
    }
    else if (db.hypaV3) {
        deps.session.stores.hypaV3ModalOpen.set(true)
    }
    ctx.screen().openMenu.set(false)
    deps.notifyDatabaseChanged()
}

// 원본: DefaultChatScreen.svelte:815-822 (보관된 채팅이면 불러오는 동안 안내를 보이고 불러온다). 불러온 뒤 화면을 다시 그린다.
export async function preLoadCurrentChat(ctx: ChatCtx): Promise<void> {
    const sel = ctx.selectedCharID()
    await ctx.deps.preLoadChat(sel, ctx.char().chatPage)
    ctx.deps.notifyDatabaseChanged()
}

// 원본: DefaultChatScreen.svelte:151-156 의 $effect.pre / Suggestion.svelte:151-156 처럼 선택이 바뀐 뒤 제안 목록을 맞춘다. 화면이 열릴 때와 선택이 바뀔 때 부른다.
export function syncSuggestions(ctx: ChatCtx): void {
    updateSuggestions(ctx)
}
