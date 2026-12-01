// 메시지 하나에 하는 일: 지우기, 고치기, 끄기, 북마크, 갈라내기(branch), 읽어 주기, 번역 고치기, 버튼·폼 트리거.
// 원본: reference/src/lib/ChatScreens/Chat.svelte:106-386 (스크립트), 394-443 (toggleBookmark), 592-1006 (단추 핸들러), 1248-1254 (놀이터 역할 바꾸기)
//
// 이 파일이 옮기지 않은 것(브라우저에서만 되는 일. 필요한 브라우저 일은 보고에 적었다):
//   Chat.svelte:630-855 복사 단추의 클립보드 쓰기와 그림 합치기(canvas, fetch, ClipboardItem, 테마 색을 읽는 :root 스타일)
//   Chat.svelte:285-293 ReloadGUIPointer 구독(그리기 일)
import type { Chat } from '../../domain/chat'
import type { CbsConditions } from '../../engine/contracts/cbs'
import { createSimpleCharacter } from '../../domain/createSimpleCharacter'
import { safeStructuredClone } from '../../shared/clone'
import { changeChatTo, createChatCopyName } from './navigation'
import type { ChatCtx } from './context'
import { chatState } from './state'

// 원본: Chat.svelte:203-217
export function getCbsCondition(ctx: ChatCtx, idx: number, firstMessage: boolean): CbsConditions {
    try {
        return {
            firstmsg: firstMessage ?? false,
            chatRole: ctx.deps.getDb().characters[ctx.selectedCharID()].chats[ctx.char().chatPage]?.message?.[idx]?.role ?? null,
        } as CbsConditions
    } catch {
        return {
            firstmsg: firstMessage ?? false,
            chatRole: null,
        } as unknown as CbsConditions
    }
}

// 브라우저가 보낸 메시지 번호가 목록 범위(0 이상 개수 미만의 정수) 안인지. 밖이면 아무것도 하지 않는다.
// 음수는 slice·splice 가 끝에서 세므로 마지막 메시지를 건드리게 된다.
export function messageIndexInRange(list: readonly unknown[] | undefined, idx: number): boolean {
    return Number.isInteger(idx) && idx >= 0 && idx < (list?.length ?? 0)
}

// 원본: Chat.svelte:106-133 (rm). 지우기 단추 하나와 길게 누르기(rec) 하나가 같은 함수를 부른다.
// shiftKey: 단추를 누를 때 Shift 를 누르고 있었는지. rec: 길게 눌렀는지(또는 주석 메시지의 지우기 단추).
export async function removeMessage(ctx: ChatCtx, idx: number, opts: { shiftKey: boolean, rec: boolean }): Promise<void> {
    const { deps } = ctx
    const db = deps.getDb()
    const dialog = deps.session.dialog
    const language = deps.getLanguage()
    const chatOf = () => db.characters[ctx.selectedCharID()].chats[db.characters[ctx.selectedCharID()].chatPage]
    if (!messageIndexInRange(chatOf().message, idx)) {
        return
    }
    if (opts.shiftKey) {
        let msg = chatOf().message
        msg = msg.slice(0, idx)
        chatOf().message = msg
        deps.notifyDatabaseChanged()
        deps.markDatabaseChanged()
        return
    }

    const rm = db.askRemoval ? await dialog.alertConfirm(language.removeChat) : true
    if (rm) {
        if (db.instantRemove || opts.rec) {
            const r = await dialog.alertConfirm(language.instantRemoveConfirm)
            let msg = chatOf().message
            if (!r) {
                msg = msg.slice(0, idx)
            }
            else {
                msg.splice(idx, 1)
            }
            chatOf().message = msg
        }
        else {
            const msg = chatOf().message
            msg.splice(idx, 1)
            chatOf().message = msg
        }
        deps.notifyDatabaseChanged()
        deps.markDatabaseChanged()
    }
}

// 원본: Chat.svelte:135-137 (edit). 입력칸의 글(data)을 메시지에 쓴다.
export function editMessage(ctx: ChatCtx, idx: number, data: string): void {
    if (!messageIndexInRange(ctx.chat().message, idx)) {
        return
    }
    ctx.chat().message[idx].data = data
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: Chat.svelte:92-93 (originalEditControlDisabled, translationViewControlsDisabled, translationEditControlDisabled)
function disabledFlags(st: ReturnType<typeof chatState>) {
    const editMode = st.editMode.get()
    const editTranslationMode = st.editTranslationMode.get()
    const loadingTranslationEdit = st.loadingTranslationEdit.get()
    return {
        translationViewControlsDisabled: editMode || editTranslationMode || loadingTranslationEdit,
        originalEditControlDisabled: editTranslationMode || loadingTranslationEdit,
        translationEditControlDisabled: editMode || loadingTranslationEdit,
    }
}

// 원본: Chat.svelte:139-153 (startOriginalEdit, toggleOriginalEdit)
// message 는 편집 입력칸의 지금 글이다. 편집을 끝낼 때만 메시지에 쓴다.
export function toggleOriginalEdit(ctx: ChatCtx, idx: number, message: string): void {
    const st = chatState(ctx.deps.session.local, idx)
    if (disabledFlags(st).originalEditControlDisabled) {
        return
    }
    if (st.editMode.get()) {
        st.editMode.set(false)
        editMessage(ctx, idx, message)
    }
    else {
        st.editMode.set(true)
    }
}

// 원본: Chat.svelte:139-142 (startOriginalEdit). 본문을 누르면 편집을 시작한다(clickToEdit).
export function startOriginalEdit(ctx: ChatCtx, idx: number): void {
    const st = chatState(ctx.deps.session.local, idx)
    if (disabledFlags(st).originalEditControlDisabled) {
        return
    }
    st.editMode.set(true)
}

// 원본: Chat.svelte:505-507 (편집 입력칸을 길게 눌러 편집 상태를 끄는 자리. 메시지에 쓰지 않는다)
export function leaveEditModeWithoutSave(ctx: ChatCtx, idx: number): void {
    chatState(ctx.deps.session.local, idx).editMode.set(false)
}

// 원본: Chat.svelte:155-158
export function toggleTranslation(ctx: ChatCtx, idx: number): void {
    const st = chatState(ctx.deps.session.local, idx)
    if (disabledFlags(st).translationViewControlsDisabled) {
        return
    }
    st.translated.set(!st.translated.get())
}

// 원본: Chat.svelte:160-163
export function requestRetranslation(ctx: ChatCtx, idx: number): void {
    const st = chatState(ctx.deps.session.local, idx)
    if (disabledFlags(st).translationViewControlsDisabled) {
        return
    }
    st.retranslate.set(true)
}

// 원본: Chat.svelte:219-227
export async function getTranslationCacheKey(ctx: ChatCtx, idx: number, firstMessage: boolean): Promise<string> {
    const { deps } = ctx
    const db = deps.getDb()
    const st = chatState(deps.session.local, idx)
    const msgDisplay = st.msgDisplay.get()
    if (db.translateBeforeHTMLFormatting) {
        return msgDisplay
    }
    const character = createSimpleCharacter(ctx.char()) as never
    if (!db.legacyTranslation) {
        return await deps.parseMarkdown(msgDisplay, character, 'pretranslate', idx, getCbsCondition(ctx, idx, firstMessage))
    }
    return await deps.parseMarkdown(msgDisplay, character, 'notrim', idx, getCbsCondition(ctx, idx, firstMessage))
}

// 원본: Chat.svelte:180-184
export async function updateTranslationCache(ctx: ChatCtx, idx: number, key: string, data: string): Promise<void> {
    const st = chatState(ctx.deps.session.local, idx)
    await ctx.deps.setLLMCache(key, data)
    st.editTranslationText.set(data)
    st.chatBodyRevision.set(st.chatBodyRevision.get() + 1)
}

// 원본: Chat.svelte:186-201 (부분 수정이 번역문을 고칠 때 쓰는 번역 캐시의 열쇠와 글)
export async function getTranslationPartialEditContext(ctx: ChatCtx, idx: number, firstMessage: boolean): Promise<{ key: string, data: string } | null> {
    const st = chatState(ctx.deps.session.local, idx)
    if (!st.translated.get() || ctx.deps.getDb().translatorType !== 'llm') {
        return null
    }

    const key = await getTranslationCacheKey(ctx, idx, firstMessage)
    if (!key) {
        return null
    }
    const data = await ctx.deps.getLLMCache(key)
    if (data === null) {
        return null
    }

    return { key, data }
}

// 원본: Chat.svelte:229-245
export async function loadTranslationForEdit(ctx: ChatCtx, idx: number, firstMessage: boolean): Promise<void> {
    const st = chatState(ctx.deps.session.local, idx)
    if (disabledFlags(st).translationViewControlsDisabled) {
        return
    }

    st.loadingTranslationEdit.set(true)
    try {
        const key = await getTranslationCacheKey(ctx, idx, firstMessage)
        const cached = await ctx.deps.getLLMCache(key)
        st.editTranslationKey.set(key)
        st.editTranslationText.set(cached ?? '')
        st.editTranslationMode.set(true)
    } catch (error) {
        st.editTranslationKey.set(null)
        throw error
    } finally {
        st.loadingTranslationEdit.set(false)
    }
}

// 원본: Chat.svelte:247-253. text 는 번역 편집 입력칸의 지금 글이다.
export async function saveTranslationEdit(ctx: ChatCtx, idx: number, text: string): Promise<void> {
    const st = chatState(ctx.deps.session.local, idx)
    const key = st.editTranslationKey.get()
    if (key === null) {
        return
    }
    await updateTranslationCache(ctx, idx, key, text)
    st.editTranslationKey.set(null)
    st.editTranslationMode.set(false)
}

// 원본: Chat.svelte:165-178 (handlePartialEditSave)
export async function savePartialEdit(ctx: ChatCtx, idx: number, detail: { newData: string, target: 'original' | 'translation', translationKey?: string }): Promise<void> {
    if (idx < 0) {
        return
    }

    if (detail.target === 'translation') {
        if (!detail.translationKey) {
            return
        }

        await updateTranslationCache(ctx, idx, detail.translationKey, detail.newData)
        return
    }

    editMessage(ctx, idx, detail.newData)
}

// 원본: Chat.svelte:388-392 (isBookmarked)
export function isBookmarked(ctx: ChatCtx, idx: number): boolean {
    const char = ctx.deps.getDb().characters[ctx.selectedCharID()]
    const chat = char?.chats[char.chatPage]
    return chat?.bookmarks?.includes(chat.message[idx]?.chatId as string) ?? false
}

// 원본: Chat.svelte:394-443 (toggleBookmark). 북마크 단추의 핸들러는 먼저 sleep(1) 을 기다린다(937-940).
export async function toggleBookmark(ctx: ChatCtx, idx: number): Promise<void> {
    const { deps } = ctx
    await deps.sleep(1)
    const language = deps.getLanguage()
    const chat = ctx.chat()

    if (!chat.message[idx]) {
        return
    }

    let messageId = chat.message[idx]?.chatId
    const messageContent = chat.message[idx]?.data

    if (!messageId) {
        messageId = deps.ids.uuid()
        chat.message[idx].chatId = messageId
    }

    chat.bookmarks ??= []
    chat.bookmarkNames ??= {}

    const bookmarkIndex = chat.bookmarks.indexOf(messageId)

    if (bookmarkIndex > -1) {
        chat.bookmarks.splice(bookmarkIndex, 1)
        delete chat.bookmarkNames[messageId]
    }
    else {
        chat.bookmarks.push(messageId)

        // 원본의 name 속성: 사용자 메시지는 현재 사용자 이름, 그 밖에는 캐릭터 이름(Chats.svelte:122)
        const msgSender = chat.message[idx]?.role === 'user' ? deps.getUserName() : ctx.char().name
        const newName = await deps.session.dialog.alertInput(language.bookmarkAskNameOrDefault, [], chat.bookmarkNames[messageId] || '')

        if (newName && newName.trim() !== '') {
            chat.bookmarkNames[messageId] = newName
        }
        else {
            let defaultName: string | undefined

            const blacklist = ['!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '_', '+', '-', '=', '[', ']', '{', '}', '|', ';', ':', '"', "'", ',', '.', '<', '>', '/', '?']
            let lines = (messageContent as string).split('\n')
            lines = lines.splice(Math.floor(lines.length * 0.5))
            for (const line of lines) {
                if (line && !blacklist.some((char) => line.startsWith(char))) {
                    defaultName = line.trim().slice(0, 50) + '...'
                    break
                }
            }
            if (!defaultName) {
                defaultName = (messageContent as string).slice(0, 50) + '...'
            }
            chat.bookmarkNames[messageId] = msgSender + '| ' + defaultName
        }
    }

    chat.bookmarks = [...chat.bookmarks]
    deps.notifyDatabaseChanged()
    deps.markDatabaseChanged()
}

// 원본: Chat.svelte:948-978 (갈라내기 단추)
export async function branchChat(ctx: ChatCtx, idx: number): Promise<void> {
    const { deps } = ctx
    await deps.sleep(1)
    const db = deps.getDb()
    const char = ctx.char()
    const currentChat = char.chats[char.chatPage]
    // 번호 검사: 범위 밖이면 폴더도 채팅도 만들지 않는다(폴더를 먼저 만들면 뒤의 slice 에서 실패해도 폴더가 남는다).
    if (!messageIndexInRange(currentChat.message, idx)) {
        return
    }

    if (db.createFolderOnBranch && !currentChat.folderId) {
        const folderId = deps.ids.uuid()
        char.chatFolders ??= []
        char.chatFolders.unshift({
            id: folderId,
            name: `Branches of ${currentChat.name}`,
            folded: false,
        })
        currentChat.folderId = folderId
    }

    const currentMessage = currentChat.message[idx]
    const newChat: Chat = safeStructuredClone(currentChat)
    newChat.name = createChatCopyName(ctx, newChat.name, 'Branch')
    newChat.id = deps.ids.uuid()
    newChat.message = newChat.message.slice(0, idx + 1)
    newChat.message.push({
        role: 'char',
        data: '{{specialcomment::branchedfrom::' + currentChat.id + '::' + currentChat.name + '::' + currentMessage.chatId + '::}}',
        isComment: true,
        disabled: true,
        chatId: deps.ids.uuid(),
    })

    char.chats.unshift(newChat)
    changeChatTo(ctx, 0)
    deps.notifyDatabaseChanged()
    deps.markDatabaseChanged()
}

// 원본: Chat.svelte:985-994 (이 메시지 끄기/켜기)
export async function toggleMessageDisabled(ctx: ChatCtx, idx: number): Promise<void> {
    await ctx.deps.sleep(1)
    if (!messageIndexInRange(ctx.chat().message, idx)) {
        return
    }
    const message = ctx.chat().message[idx]
    message.disabled = !message.disabled
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: Chat.svelte:996-1005 (이 메시지 위쪽 전부 끄기/켜기)
export async function toggleDisableAbove(ctx: ChatCtx, idx: number): Promise<void> {
    await ctx.deps.sleep(1)
    if (!messageIndexInRange(ctx.chat().message, idx)) {
        return
    }
    const message = ctx.chat().message[idx]
    message.disabled = message.disabled === 'allBefore' ? false : 'allBefore'
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: Chat.svelte:1248-1254 (놀이터에서 메시지의 역할을 바꾸는 단추)
export function swapPlaygroundRole(ctx: ChatCtx, idx: number): void {
    if (!messageIndexInRange(ctx.chat().message, idx)) {
        return
    }
    const message = ctx.chat().message[idx]
    message.role = message.role === 'char' ? 'user' : 'char'
    ctx.deps.session.refresh.reloadChatAt(idx)
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
}

// 원본: Chat.svelte:864-866 (읽어 주기). text 는 화면이 그린 메시지 글(스트리밍 최적화 중이면 원문 글)이다.
export async function sayMessageTTS(ctx: ChatCtx, text: string): Promise<void> {
    await ctx.deps.sayTTS(null, text)
}

// 원본: DefaultChatScreen.svelte:925-932 (메뉴의 읽기 멈추기)
export function stopMessageTTS(ctx: ChatCtx): void {
    ctx.deps.stopTTS()
}

// 원본: Chat.svelte:306-346 (handleButtonTriggerWithin). 브라우저가 누른 요소에서 risu-trigger, risu-id, risu-btn 속성을 읽어 보낸다.
export async function runButtonTrigger(ctx: ChatCtx, idx: number, attrs: { triggerName: string | null, triggerId: string | null, btnEvent: string | null }): Promise<void> {
    const { deps } = ctx
    const currentChar = ctx.deps.getDb().characters[ctx.selectedCharID()]
    if (!currentChar || currentChar.type === 'group') {
        return
    }

    const triggerResult =
        attrs.triggerName ?
            await deps.runTrigger(currentChar, 'manual', {
                chat: ctx.chat(),
                manualName: attrs.triggerName,
                triggerId: attrs.triggerId || undefined,
            }) :
        attrs.btnEvent ?
            await deps.runLuaInteractionTrigger('button', currentChar, attrs.btnEvent) :
        null

    if (triggerResult) {
        const char = ctx.char()
        char.chats[char.chatPage] = triggerResult.chat
        deps.session.refresh.reloadChatAt(idx)
        deps.notifyDatabaseChanged()
        deps.markDatabaseChanged()
    }

    if (attrs.triggerName && attrs.triggerId) {
        // 원본: setTimeout(100) 뒤 CurrentTriggerIdStore.set(null). 기다리지 않고 이어 간다.
        void deps.sleep(100).then(() => {
            deps.session.stores.CurrentTriggerIdStore.set(null)
        })
    }
}

// 원본: Chat.svelte:348-386 (handleFormTriggerWithin). data 는 브라우저가 폼에서 모은 값(원본 FormData 를 키별로 모은 것).
export async function runFormTrigger(ctx: ChatCtx, idx: number, form: { formEvent: string | null, data: Record<string, unknown> }): Promise<void> {
    const { deps } = ctx
    const currentChar = ctx.deps.getDb().characters[ctx.selectedCharID()]
    if (currentChar.type === 'group') {
        return
    }

    if (!form.formEvent) {
        return
    }

    const triggerResult = await deps.runLuaInteractionTrigger('form', currentChar, form.formEvent, { data: form.data })

    if (triggerResult) {
        const char = ctx.char()
        char.chats[char.chatPage] = triggerResult.chat
        deps.session.refresh.reloadChatAt(idx)
        deps.notifyDatabaseChanged()
        deps.markDatabaseChanged()
    }
}
