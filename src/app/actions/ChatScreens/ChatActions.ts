// 원본: reference/src/lib/ChatScreens/Chat.svelte
// 메시지 하나의 동작: 지우기, 고치기, 번역, 북마크, 갈라내기, 끄기, 읽어 주기, 트리거, 생성 정보.
import type { MessageGenerationInfo } from '../../../domain/chat'
import type { IllustrationOrientation, MessageIllustrationCharacter } from '../../../domain/illustration'
import { extractThoughtsFromMessage } from '../../../domain/thoughts'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry, ActionValue } from '../../session/actions'
import { CHAT, chatState } from '../../chat'
import { beginChatEdit, messageOriginOf, reconcileChatEdit } from '../../chat/state'
import type { ChatMessageOrigin } from '../../chat/state'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import type { ChatScreensActionDeps } from './deps'

// 편집 상태를 읽거나 쓰는 동작은 먼저 편집이 가리키는 메시지가 지금 것과 같은지 본다(다르면 편집을 끊고, 아무것도 쓰지 않는다).
// 돌려주는 값은 지금 메시지의 원점이다(없으면 null).
function settleChatEdit(session: Session, deps: ChatScreensActionDeps, idx: number): ChatMessageOrigin | null {
    const current = messageOriginOf(deps.getDatabase(), session.stores.selectedCharID.get(), idx)
    reconcileChatEdit(session.local, idx, current)
    return current
}

// 원본: Chat.svelte:65 (message = $bindable('')). 편집 입력칸의 지역 초안. 메시지 번호마다 하나씩이다.
// 원본은 message prop 자체를 고쳤지만, 서버판은 DB 값을 건드리지 않고 이 초안을 고친 뒤 저장할 때만 DB 에 쓴다.
export function chatDraftState(local: LocalStateAccess, idx: number) {
    return {
        messageDraft: local.store(CHAT, 'messageDraft', () => '', String(idx)),
    }
}

export interface IllustrationEditCharacterDraft {
    name: string
    prompt: string
    uc: string
    x: string
    y: string
}

export interface IllustrationEditDraft {
    idx: number
    illustrationId: string
    basePrompt: string
    globalUc: string
    orientation: IllustrationOrientation
    afterParagraph: string
    stylePresetId: string
    characters: IllustrationEditCharacterDraft[]
    finalBasePrompt?: string
    finalGlobalUc?: string
    finalCharacters?: { name?: string, prompt: string, uc: string, center?: { x: number, y: number } }[]
}

export function chatIllustrationEditorState(local: LocalStateAccess) {
    return {
        draft: local.store<IllustrationEditDraft | null>(CHAT, 'illustrationEditDraft', () => null),
    }
}

export const CHAT_ACTION = {
    removeMessage: 'lib/ChatScreens/Chat.svelte#removeMessage',
    editMessage: 'lib/ChatScreens/Chat.svelte#editMessage',
    toggleOriginalEdit: 'lib/ChatScreens/Chat.svelte#toggleOriginalEdit',
    startOriginalEdit: 'lib/ChatScreens/Chat.svelte#startOriginalEdit',
    leaveEditModeWithoutSave: 'lib/ChatScreens/Chat.svelte#leaveEditModeWithoutSave',
    setMessageDraft: 'lib/ChatScreens/Chat.svelte#setMessageDraft',
    setEditTranslationText: 'lib/ChatScreens/Chat.svelte#setEditTranslationText',
    toggleTranslation: 'lib/ChatScreens/Chat.svelte#toggleTranslation',
    requestRetranslation: 'lib/ChatScreens/Chat.svelte#requestRetranslation',
    loadTranslationForEdit: 'lib/ChatScreens/Chat.svelte#loadTranslationForEdit',
    saveTranslationEdit: 'lib/ChatScreens/Chat.svelte#saveTranslationEdit',
    savePartialEdit: 'lib/ChatScreens/Chat.svelte#savePartialEdit',
    toggleBookmark: 'lib/ChatScreens/Chat.svelte#toggleBookmark',
    branchChat: 'lib/ChatScreens/Chat.svelte#branchChat',
    toggleMessageDisabled: 'lib/ChatScreens/Chat.svelte#toggleMessageDisabled',
    toggleDisableAbove: 'lib/ChatScreens/Chat.svelte#toggleDisableAbove',
    swapPlaygroundRole: 'lib/ChatScreens/Chat.svelte#swapPlaygroundRole',
    sayTTS: 'lib/ChatScreens/Chat.svelte#sayTTS',
    runButtonTrigger: 'lib/ChatScreens/Chat.svelte#runButtonTrigger',
    runFormTrigger: 'lib/ChatScreens/Chat.svelte#runFormTrigger',
    showGenerationInfo: 'lib/ChatScreens/Chat.svelte#showGenerationInfo',
    showThoughts: 'lib/ChatScreens/Chat.svelte#showThoughts',
    goToBranchSource: 'lib/ChatScreens/Chat.svelte#goToBranchSource',
    copyMessage: 'lib/ChatScreens/Chat.svelte#copyMessage',
    generateIllustration: 'lib/ChatScreens/Chat.svelte#generateIllustration',
    regenerateIllustration: 'lib/ChatScreens/Chat.svelte#regenerateIllustration',
    redraftIllustration: 'lib/ChatScreens/Chat.svelte#redraftIllustration',
    selectIllustrationVariant: 'lib/ChatScreens/Chat.svelte#selectIllustrationVariant',
    deleteIllustration: 'lib/ChatScreens/Chat.svelte#deleteIllustration',
    openIllustrationEditor: 'lib/ChatScreens/Chat.svelte#openIllustrationEditor',
    setIllustrationDraftField: 'lib/ChatScreens/Chat.svelte#setIllustrationDraftField',
    addIllustrationDraftCharacter: 'lib/ChatScreens/Chat.svelte#addIllustrationDraftCharacter',
    removeIllustrationDraftCharacter: 'lib/ChatScreens/Chat.svelte#removeIllustrationDraftCharacter',
    setIllustrationDraftCharacterField: 'lib/ChatScreens/Chat.svelte#setIllustrationDraftCharacterField',
    saveIllustrationEdit: 'lib/ChatScreens/Chat.svelte#saveIllustrationEdit',
    generateIllustrationAtDraftParagraph: 'lib/ChatScreens/Chat.svelte#generateIllustrationAtDraftParagraph',
    closeIllustrationEditor: 'lib/ChatScreens/Chat.svelte#closeIllustrationEditor',
} as const

function parseIdx(raw: unknown): number {
    if (typeof raw === 'number' && Number.isInteger(raw)) return raw
    if (typeof raw === 'object' && raw !== null && 'idx' in raw) {
        const idx = (raw as Record<string, unknown>).idx
        if (typeof idx === 'number' && Number.isInteger(idx)) return idx
    }
    throw new ActionInputError('메시지 번호(idx)가 없다')
}

function argOf(args: ActionValue): Record<string, unknown> {
    return typeof args === 'object' && args !== null && !Array.isArray(args) ? args as Record<string, unknown> : {}
}

// 화면이 보낸 생성 정보(idx 가 0 미만일 때만 쓴다). 모델 이름이 글이 아니면 없는 것으로 본다.
function parseGenInfoArg(raw: unknown): MessageGenerationInfo | null {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
    return typeof (raw as Record<string, unknown>).model === 'string' ? raw as MessageGenerationInfo : null
}

function preserveThoughtsBeforeEdit(deps: ChatScreensActionDeps, session: Session, idx: number): void {
    if (idx < 0) return
    const db = deps.getDatabase()
    const char = db.characters[session.stores.selectedCharID.get()]
    const msg = char?.chats?.[char.chatPage]?.message?.[idx]
    if (!msg) return
    const inline = extractThoughtsFromMessage(msg.data).thoughts
    if (inline.length > 0 && (!msg.thoughts || msg.thoughts.length === 0)) {
        msg.thoughts = inline
    }
}

export function registerChatActions(registry: ActionRegistry, deps: ChatScreensActionDeps): void {
    // 원본: Chat.svelte:106-133 (rm). shiftKey 는 원본이 누른 이벤트(e.shiftKey)에서 읽는다.
    // 화면은 data-fields 로 shiftKey 를 보내고, 시험처럼 인자로만 줄 때는 args.shiftKey 를 쓴다.
    registry.register({
        name: CHAT_ACTION.removeMessage,
        touchesDatabase: true,
        run: async ({ session, args, input }) => {
            const a = argOf(args)
            const fields = typeof input === 'object' && input !== null && !Array.isArray(input)
                ? (input as Record<string, unknown>).fields
                : undefined
            const shiftKey = typeof fields === 'object' && fields !== null && typeof (fields as Record<string, unknown>).shiftKey === 'boolean'
                ? (fields as Record<string, unknown>).shiftKey as boolean
                : typeof a.shiftKey === 'boolean' ? a.shiftKey : false
            await deps.chat(session).removeMessage(parseIdx(a.idx ?? a), {
                shiftKey,
                rec: typeof a.rec === 'boolean' ? a.rec : false,
            })
        },
    })

    // 원본: Chat.svelte:135-137 (edit)
    registry.register({
        name: CHAT_ACTION.editMessage,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const data = typeof a.data === 'string' ? a.data : typeof a.message === 'string' ? a.message : ''
            preserveThoughtsBeforeEdit(deps, session, idx)
            deps.chat(session).editMessage(idx, extractThoughtsFromMessage(data).stripped)
        },
    })

    // 원본: Chat.svelte:144-153 (toggleOriginalEdit). 편집을 시작할 때 생각의 사슬을 뺀 본문으로 초안을 채우고,
    // 편집을 끝낼 때 기존 추론은 msg.thoughts 에 보존한 채 깨끗한 본문만 메시지에 쓴다.
    registry.register({
        name: CHAT_ACTION.toggleOriginalEdit,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const message = typeof a.message === 'string' ? a.message : ''
            const current = settleChatEdit(session, deps, idx)
            const draft = chatDraftState(session.local, idx)
            if (chatState(session.local, idx).editMode.get()) {
                preserveThoughtsBeforeEdit(deps, session, idx)
                deps.chat(session).toggleOriginalEdit(idx, extractThoughtsFromMessage(draft.messageDraft.get()).stripped)
            } else {
                const clean = extractThoughtsFromMessage(message).stripped
                beginChatEdit(session.local, idx, current)
                draft.messageDraft.set(clean)
                deps.chat(session).toggleOriginalEdit(idx, clean)
            }
        },
    })

    // 원본: Chat.svelte:139-142 (startOriginalEdit). 본문을 누르면 생각의 사슬을 뺀 본문으로 편집을 시작한다(clickToEdit).
    registry.register({
        name: CHAT_ACTION.startOriginalEdit,
        touchesDatabase: false,
        run: async ({ session, args }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const current = settleChatEdit(session, deps, idx)
            beginChatEdit(session.local, idx, current)
            const clean = extractThoughtsFromMessage(typeof a.message === 'string' ? a.message : '').stripped
            chatDraftState(session.local, idx).messageDraft.set(clean)
            deps.chat(session).startOriginalEdit(idx)
        },
    })

    // 원본: Chat.svelte:505 (bind:value={message}). 편집 입력칸의 글을 지역 초안에 쓴다.
    registry.register({
        name: CHAT_ACTION.setMessageDraft,
        touchesDatabase: false,
        run: async ({ session, args, input }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            settleChatEdit(session, deps, idx)
            const text = typeof input === 'string' ? input : typeof a.text === 'string' ? a.text : ''
            chatDraftState(session.local, idx).messageDraft.set(text)
        },
    })

    // 원본: Chat.svelte:500 (bind:value={editTranslationText}). 번역 편집 입력칸의 글을 상태에 쓴다.
    registry.register({
        name: CHAT_ACTION.setEditTranslationText,
        touchesDatabase: false,
        run: async ({ session, args, input }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            settleChatEdit(session, deps, idx)
            const text = typeof input === 'string' ? input : typeof a.text === 'string' ? a.text : ''
            chatState(session.local, idx).editTranslationText.set(text)
        },
    })

    // 원본: Chat.svelte:505-507 (편집 입력칸을 길게 눌러 편집 상태를 끄는 자리)
    registry.register({
        name: CHAT_ACTION.leaveEditModeWithoutSave,
        touchesDatabase: false,
        run: async ({ session, args }) => {
            const idx = parseIdx(argOf(args).idx ?? args)
            settleChatEdit(session, deps, idx)
            deps.chat(session).leaveEditModeWithoutSave(idx)
        },
    })

    // 원본: Chat.svelte:155-158 (toggleTranslation)
    registry.register({
        name: CHAT_ACTION.toggleTranslation,
        touchesDatabase: false,
        run: async ({ session, args }) => {
            const idx = parseIdx(argOf(args).idx ?? args)
            settleChatEdit(session, deps, idx)
            deps.chat(session).toggleTranslation(idx)
        },
    })

    // 원본: Chat.svelte:160-163 (requestRetranslation)
    registry.register({
        name: CHAT_ACTION.requestRetranslation,
        touchesDatabase: false,
        run: async ({ session, args }) => {
            const idx = parseIdx(argOf(args).idx ?? args)
            settleChatEdit(session, deps, idx)
            deps.chat(session).requestRetranslation(idx)
        },
    })

    // 원본: Chat.svelte:229-245 (loadTranslationForEdit)
    registry.register({
        name: CHAT_ACTION.loadTranslationForEdit,
        touchesDatabase: false,
        run: async ({ session, args }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const current = settleChatEdit(session, deps, idx)
            beginChatEdit(session.local, idx, current)
            await deps.chat(session).loadTranslationForEdit(idx, typeof a.firstMessage === 'boolean' ? a.firstMessage : false)
        },
    })

    // 원본: Chat.svelte:247-253 (saveTranslationEdit). 원본은 인자 없이 editTranslationText 를 쓴다.
    // 편집이 이 메시지의 것이 아니면 settleChatEdit 가 편집을 끊어 editTranslationKey 가 비고, 저장은 아무것도 쓰지 않는다.
    registry.register({
        name: CHAT_ACTION.saveTranslationEdit,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            settleChatEdit(session, deps, idx)
            await deps.chat(session).saveTranslationEdit(idx, chatState(session.local, idx).editTranslationText.get())
        },
    })

    // 원본: Chat.svelte:165-178 (handlePartialEditSave)
    registry.register({
        name: CHAT_ACTION.savePartialEdit,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            const a = argOf(args)
            const detail = typeof a.detail === 'object' && a.detail !== null ? a.detail as Record<string, unknown> : {}
            await deps.chat(session).savePartialEdit(parseIdx(a.idx ?? a), {
                newData: typeof detail.newData === 'string' ? detail.newData : '',
                target: detail.target === 'translation' ? 'translation' : 'original',
                translationKey: typeof detail.translationKey === 'string' ? detail.translationKey : undefined,
            })
        },
    })

    // 원본: Chat.svelte:394-443 (toggleBookmark)
    registry.register({
        name: CHAT_ACTION.toggleBookmark,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            await deps.chat(session).toggleBookmark(parseIdx(argOf(args).idx ?? args))
        },
    })

    // 원본: Chat.svelte:948-978 (갈라내기 단추)
    registry.register({
        name: CHAT_ACTION.branchChat,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            await deps.chat(session).branchChat(parseIdx(argOf(args).idx ?? args))
        },
    })

    // 원본: Chat.svelte:985-994 (이 메시지 끄기/켜기)
    registry.register({
        name: CHAT_ACTION.toggleMessageDisabled,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            await deps.chat(session).toggleMessageDisabled(parseIdx(argOf(args).idx ?? args))
        },
    })

    // 원본: Chat.svelte:996-1005 (이 메시지 위쪽 전부 끄기/켜기)
    registry.register({
        name: CHAT_ACTION.toggleDisableAbove,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            await deps.chat(session).toggleDisableAbove(parseIdx(argOf(args).idx ?? args))
        },
    })

    // 원본: Chat.svelte:1248-1254 (놀이터에서 메시지의 역할을 바꾸는 단추)
    registry.register({
        name: CHAT_ACTION.swapPlaygroundRole,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            deps.chat(session).swapPlaygroundRole(parseIdx(argOf(args).idx ?? args))
        },
    })

    // 원본: Chat.svelte:864-866 (읽어 주기)
    registry.register({
        name: CHAT_ACTION.sayTTS,
        touchesDatabase: false,
        run: async ({ session, args }) => {
            const a = argOf(args)
            await deps.chat(session).sayMessageTTS(typeof a.text === 'string' ? a.text : '')
        },
    })

    // 원본: Chat.svelte:306-346 (handleButtonTriggerWithin)
    registry.register({
        name: CHAT_ACTION.runButtonTrigger,
        touchesDatabase: true,
        run: async ({ session, args, input }) => {
            const a = argOf(args)
            const i = argOf(input)
            const triggerName = typeof i.triggerName === 'string' ? i.triggerName : typeof a.triggerName === 'string' ? a.triggerName : null
            const triggerId = typeof i.triggerId === 'string' ? i.triggerId : typeof a.triggerId === 'string' ? a.triggerId : null
            const btnEvent = typeof i.btnEvent === 'string' ? i.btnEvent : typeof a.btnEvent === 'string' ? a.btnEvent : null
            await deps.chat(session).runButtonTrigger(parseIdx(a.idx ?? a), {
                triggerName,
                triggerId,
                btnEvent,
            })
        },
    })

    // 원본: Chat.svelte:348-386 (handleFormTriggerWithin)
    registry.register({
        name: CHAT_ACTION.runFormTrigger,
        touchesDatabase: true,
        run: async ({ session, args, input }) => {
            const a = argOf(args)
            const i = argOf(input)
            const formEvent = typeof i.formEvent === 'string' ? i.formEvent : typeof a.formEvent === 'string' ? a.formEvent : null
            const rawData = (typeof i.data === 'object' && i.data !== null) ? i.data : (typeof a.data === 'object' && a.data !== null ? a.data : {})
            await deps.chat(session).runFormTrigger(parseIdx(a.idx ?? a), {
                formEvent,
                data: rawData as Record<string, unknown>,
            })
        },
    })

    // 원본: Chat.svelte:452-467 (생성 정보 단추 → alertRequestData)
    // 원본은 idx 가 0 이상이면 DB 의 그 메시지 생성 정보를, 0 미만(채팅 밖의 메시지)이면 화면의 props messageGenerationInfo 를 쓴다.
    // 서버는 props 를 모르므로 0 미만일 때는 화면이 args.genInfo 로 보낸 값을 쓴다(모양만 검사한다).
    registry.register({
        name: CHAT_ACTION.showGenerationInfo,
        touchesDatabase: false,
        run: async ({ session, args }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const chat = deps.chat(session)
            const genInfo = idx >= 0 ? chat.ctx.chat().message[idx]?.generationInfo : parseGenInfoArg(a.genInfo)
            if (genInfo) {
                chat.ctx.deps.session.dialog.alertRequestData({ genInfo, idx })
            }
        },
    })

    // 생각의 사슬(<Thoughts>/<think> 또는 msg.thoughts)을 별도 창(마크다운 모달)으로 보여준다.
    registry.register({
        name: CHAT_ACTION.showThoughts,
        touchesDatabase: false,
        run: async ({ session, args }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const db = deps.getDatabase()
            const char = db.characters[session.stores.selectedCharID.get()]
            const msg = idx >= 0 ? char?.chats?.[char.chatPage]?.message?.[idx] : undefined
            const saved = msg?.thoughts ?? []
            const inline = extractThoughtsFromMessage(msg?.data ?? '').thoughts
            const thoughts = saved.length > 0 ? saved : inline
            if (thoughts.length === 0) {
                return
            }
            const body = thoughts.map((t, i) => (thoughts.length > 1 ? `#### 생각 ${i + 1}\n\n${t}` : t)).join('\n\n---\n\n')
            session.stores.alertStore.set({
                type: 'markdown',
                msg: `### 생각의 사슬\n\n${body}`,
            })
        },
    })

    // 원본: Chat.svelte:515-526 (이 채팅이 갈라져 나온 곳으로 가기).
    // changeChatTo 가 chatPage 를 바꾸고 DB 바뀜을 알리며, foldChatToMessage 가 접힌 상태를 쓴다. 그래서 DB 를 고친다.
    registry.register({
        name: CHAT_ACTION.goToBranchSource,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            const a = argOf(args)
            const parts = Array.isArray(a.parts) ? a.parts.map(String) : []
            deps.chat(session).goToBranchSource(parts)
        },
    })

    // 원본: Chat.svelte:630-861 (복사 단추). 원본은 copyText = msgDisplay(번역 표시와 상관없이 원본 글의 risuChatParser 결과)를
    // navigator.clipboard 에 쓰고 alertNormal(copied) 를 띄운다. 여기서는 같은 글을 클립보드 수단(deps.copyText)으로 쓰고 같은 알림을 띄운다.
    // 원본의 HTML 복사(본문을 다시 파싱해 그림을 canvas 로 옮긴 text/html)는 브라우저 일이라 아직 옮기지 않았다(보고에 적음).
    registry.register({
        name: CHAT_ACTION.copyMessage,
        touchesDatabase: false,
        run: async ({ session, args }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            if (!deps.copyText) {
                throw new Error('복사 단추: 클립보드 쓰기가 아직 연결되지 않았다')
            }
            const text = chatState(session.local, idx).msgDisplay.get()
            await deps.copyText(session, text)
            const chat = deps.chat(session)
            await session.dialog.alertNormal(chat.ctx.deps.getLanguage().copied)
        },
    })

    // ---- 서버 내장 삽화 생성·재생성·후보 전환·편집·삭제 ----
    registry.register({
        name: CHAT_ACTION.generateIllustration,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            if (!deps.illustrations) return
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const targetParagraph = typeof a.targetParagraph === 'number' && Number.isInteger(a.targetParagraph) && a.targetParagraph >= 1
                ? a.targetParagraph
                : undefined
            const charIndex = session.stores.selectedCharID.get()
            const char = deps.getDatabase().characters?.[charIndex]
            if (!char || idx < 0) return
            await deps.illustrations(session).generateForMessage(charIndex, char.chatPage, idx, {
                auto: false,
                targetParagraph,
            })
        },
    })

    registry.register({
        name: CHAT_ACTION.regenerateIllustration,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            if (!deps.illustrations) return
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const illustrationId = typeof a.illustrationId === 'string' ? a.illustrationId : ''
            if (!illustrationId) return
            const charIndex = session.stores.selectedCharID.get()
            const char = deps.getDatabase().characters?.[charIndex]
            if (!char || idx < 0) return
            await deps.illustrations(session).regenerate(charIndex, char.chatPage, idx, illustrationId)
        },
    })

    registry.register({
        name: CHAT_ACTION.redraftIllustration,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            if (!deps.illustrations) return
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const illustrationId = typeof a.illustrationId === 'string' ? a.illustrationId : ''
            if (!illustrationId) return
            const charIndex = session.stores.selectedCharID.get()
            const char = deps.getDatabase().characters?.[charIndex]
            if (!char || idx < 0) return
            await deps.illustrations(session).redraft(charIndex, char.chatPage, idx, illustrationId)
        },
    })

    registry.register({
        name: CHAT_ACTION.selectIllustrationVariant,
        touchesDatabase: true,
        run: ({ session, args }) => {
            if (!deps.illustrations) return
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const illustrationId = typeof a.illustrationId === 'string' ? a.illustrationId : ''
            if (!illustrationId) return
            const delta = typeof a.delta === 'number' && Number.isInteger(a.delta) ? a.delta : 1
            const charIndex = session.stores.selectedCharID.get()
            const char = deps.getDatabase().characters?.[charIndex]
            if (!char || idx < 0) return
            deps.illustrations(session).selectVariant(charIndex, char.chatPage, idx, illustrationId, delta)
        },
    })

    registry.register({
        name: CHAT_ACTION.deleteIllustration,
        touchesDatabase: true,
        run: async ({ session, args }) => {
            if (!deps.illustrations) return
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const illustrationId = typeof a.illustrationId === 'string' ? a.illustrationId : ''
            if (!illustrationId) return
            const charIndex = session.stores.selectedCharID.get()
            const char = deps.getDatabase().characters?.[charIndex]
            if (!char || idx < 0) return
            await deps.illustrations(session).deleteIllustration(charIndex, char.chatPage, idx, illustrationId)
        },
    })

    registry.register({
        name: CHAT_ACTION.openIllustrationEditor,
        touchesDatabase: false,
        run: ({ session, args }) => {
            const a = argOf(args)
            const idx = parseIdx(a.idx ?? a)
            const illustrationId = typeof a.illustrationId === 'string' ? a.illustrationId : ''
            const char = deps.getDatabase().characters?.[session.stores.selectedCharID.get()]
            const item = char?.chats?.[char.chatPage]?.message?.[idx]?.illustrations?.find((x) => x.id === illustrationId)
            if (!item) return
            chatIllustrationEditorState(session.local).draft.set({
                idx,
                illustrationId,
                basePrompt: item.prompt.basePrompt,
                globalUc: item.prompt.globalUc,
                orientation: item.prompt.orientation,
                afterParagraph: item.afterParagraph !== undefined ? String(item.afterParagraph) : '',
                stylePresetId: item.prompt.stylePresetId ?? '',
                characters: (item.prompt.characters ?? []).map((c) => ({
                    name: c.name ?? '',
                    prompt: c.prompt,
                    uc: c.uc,
                    x: c.center ? String(c.center.x) : '',
                    y: c.center ? String(c.center.y) : '',
                })),
                finalBasePrompt: item.finalBasePrompt,
                finalGlobalUc: item.finalGlobalUc,
                finalCharacters: item.finalCharacters,
            })
        },
    })

    registry.register({
        name: CHAT_ACTION.setIllustrationDraftField,
        touchesDatabase: false,
        run: ({ session, args, input }) => {
            const a = argOf(args)
            const field = typeof a.field === 'string' ? a.field : ''
            const st = chatIllustrationEditorState(session.local)
            const cur = st.draft.get()
            if (!cur) return
            const val = typeof input === 'string' ? input : String(input ?? '')
            if (field === 'basePrompt') st.draft.set({ ...cur, basePrompt: val })
            else if (field === 'globalUc') st.draft.set({ ...cur, globalUc: val })
            else if (field === 'orientation' && (val === 'portrait' || val === 'landscape' || val === 'square')) {
                st.draft.set({ ...cur, orientation: val })
            } else if (field === 'afterParagraph') st.draft.set({ ...cur, afterParagraph: val })
            else if (field === 'stylePresetId') st.draft.set({ ...cur, stylePresetId: val })
        },
    })

    registry.register({
        name: CHAT_ACTION.addIllustrationDraftCharacter,
        touchesDatabase: false,
        run: ({ session }) => {
            const st = chatIllustrationEditorState(session.local)
            const cur = st.draft.get()
            if (!cur) return
            st.draft.set({
                ...cur,
                characters: [
                    ...cur.characters,
                    { name: '', prompt: '', uc: '', x: '0.5', y: '0.5' },
                ],
            })
        },
    })

    registry.register({
        name: CHAT_ACTION.removeIllustrationDraftCharacter,
        touchesDatabase: false,
        run: ({ session, args }) => {
            const a = argOf(args)
            const charIdx = typeof a.charIdx === 'number' && Number.isInteger(a.charIdx) ? a.charIdx : -1
            const st = chatIllustrationEditorState(session.local)
            const cur = st.draft.get()
            if (!cur || charIdx < 0 || charIdx >= cur.characters.length) return
            st.draft.set({
                ...cur,
                characters: cur.characters.filter((_, i) => i !== charIdx),
            })
        },
    })

    registry.register({
        name: CHAT_ACTION.setIllustrationDraftCharacterField,
        touchesDatabase: false,
        run: ({ session, args, input }) => {
            const a = argOf(args)
            const charIdx = typeof a.charIdx === 'number' && Number.isInteger(a.charIdx) ? a.charIdx : -1
            const field = typeof a.field === 'string' ? a.field : ''
            const st = chatIllustrationEditorState(session.local)
            const cur = st.draft.get()
            if (!cur || charIdx < 0 || charIdx >= cur.characters.length) return
            if (field !== 'name' && field !== 'prompt' && field !== 'uc' && field !== 'x' && field !== 'y') return
            const val = typeof input === 'string' ? input : String(input ?? '')
            const nextChars = cur.characters.map((c, i) => (i === charIdx ? { ...c, [field]: val } : c))
            st.draft.set({ ...cur, characters: nextChars })
        },
    })

    registry.register({
        name: CHAT_ACTION.saveIllustrationEdit,
        touchesDatabase: true,
        run: async ({ session }) => {
            const st = chatIllustrationEditorState(session.local)
            const draft = st.draft.get()
            if (!draft || !deps.illustrations) return
            const charIndex = session.stores.selectedCharID.get()
            const char = deps.getDatabase().characters?.[charIndex]
            const msg = char?.chats?.[char.chatPage]?.message?.[draft.idx]
            const existing = msg?.illustrations?.find((x) => x.id === draft.illustrationId)
            if (!char || !existing) {
                st.draft.set(null)
                return
            }
            const parsedPara = Number(draft.afterParagraph.trim())
            const afterParagraph = Number.isInteger(parsedPara) && parsedPara >= 1 ? parsedPara : 0
            const characters: MessageIllustrationCharacter[] = []
            for (const c of draft.characters) {
                const prompt = c.prompt.trim()
                if (!prompt) continue
                const xNum = c.x.trim() !== '' ? Number(c.x.trim()) : Number.NaN
                const yNum = c.y.trim() !== '' ? Number(c.y.trim()) : Number.NaN
                const center = Number.isFinite(xNum) && Number.isFinite(yNum)
                    ? {
                        x: Math.max(0.05, Math.min(0.95, xNum)),
                        y: Math.max(0.05, Math.min(0.95, yNum)),
                    }
                    : undefined
                characters.push({
                    name: c.name.trim() || undefined,
                    prompt,
                    uc: c.uc.trim(),
                    center,
                })
            }
            st.draft.set(null)
            await deps.illustrations(session).regenerate(
                charIndex,
                char.chatPage,
                draft.idx,
                draft.illustrationId,
                {
                    ...existing.prompt,
                    basePrompt: draft.basePrompt.trim(),
                    globalUc: draft.globalUc.trim(),
                    characters,
                    orientation: draft.orientation,
                    stylePresetId: draft.stylePresetId,
                },
                afterParagraph,
            )
        },
    })

    registry.register({
        name: CHAT_ACTION.generateIllustrationAtDraftParagraph,
        touchesDatabase: true,
        run: async ({ session }) => {
            const st = chatIllustrationEditorState(session.local)
            const draft = st.draft.get()
            if (!draft || !deps.illustrations) return
            const charIndex = session.stores.selectedCharID.get()
            const char = deps.getDatabase().characters?.[charIndex]
            if (!char || draft.idx < 0) {
                st.draft.set(null)
                return
            }
            const parsedPara = Number(draft.afterParagraph.trim())
            const targetParagraph = Number.isInteger(parsedPara) && parsedPara >= 1 ? parsedPara : undefined
            st.draft.set(null)
            await deps.illustrations(session).generateForMessage(charIndex, char.chatPage, draft.idx, {
                auto: false,
                targetParagraph,
            })
        },
    })

    registry.register({
        name: CHAT_ACTION.closeIllustrationEditor,
        touchesDatabase: false,
        run: ({ session }) => {
            chatIllustrationEditorState(session.local).draft.set(null)
        },
    })
}
