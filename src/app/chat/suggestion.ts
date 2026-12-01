// 제안(suggestion): 채팅이 끝난 뒤 다음에 보낼 말을 보조 모델에게 물어 단추로 보여 준다.
// 원본: reference/src/lib/ChatScreens/Suggestion.svelte:17-157(스크립트), 160-203(단추 핸들러), reference/src/lib/ChatScreens/DefaultChatScreen.svelte:781-787
//
// 원본에서 이 화면이 스스로 AI 요청을 내는 자리와 서버의 처리(AGENTS.md 서버: 사용자가 보낸 요청 없이 AI 요청을 스스로 보내지 않는다):
//   원본 자리                                                   원본의 조건                                   서버
//   Suggestion.svelte:126-133 doingChat.subscribe 가 꺼짐을 받음  제안 화면이 만들어져 있을 때(useAutoSuggestions 가 참)     채팅 보내기(sendChatMain)가 끝난 뒤에만 요청한다
//   Suggestion.svelte:126-133 같은 구독이 만들어질 때 바로 부름     화면이 처음 그려질 때, 자동 제안을 켤 때            옮기지 않는다(채팅을 보내지 않았으므로 서버가 스스로 요청하는 일이 된다). 사용자는 새로고침 단추로 요청한다
//   Suggestion.svelte:180-188 새로고침 단추                      사용자가 누르고 확인창에 yes                     사용자가 눌렀으므로 그대로 옮긴다(refreshSuggestions)
//   Suggestion.svelte:157 번역 효과(translateSuggest)             제안이 바뀌거나 번역 단추를 누를 때(번역 설정이 켜져 있으면)       제안이 도착한 뒤와 번역 단추를 누를 때만 부른다
import type { OpenAIChat } from '../../domain/chat'
import { defaultAutoSuggestPrompt } from '../../domain/defaultPrompts'
import { replacePlaceholders } from '../../engine/prompt/placeholders'
import type { ChatCtx } from './context'
import { suggestionState } from './state'
import type { SuggestionState } from './state'

function stateOf(ctx: ChatCtx): SuggestionState {
    const sel = ctx.selectedCharID()
    const char = ctx.deps.getDb().characters[sel]
    const chat = char?.chats[char.chatPage]
    return suggestionState(ctx.deps.session.local, {
        suggestMessages: chat?.suggestMessages,
    })
}

// 원본: Suggestion.svelte:32-37
export function cancelSuggestionRequest(ctx: ChatCtx): void {
    const st = stateOf(ctx)
    ctx.rt.suggestionRequestId += 1
    st.progress.set(false)
    ctx.rt.suggestionAbortController?.abort()
    ctx.rt.suggestionAbortController = undefined
}

// 원본: Suggestion.svelte:126-131 (doingChat 이 켜졌을 때)
export function cancelSuggestionAndClear(ctx: ChatCtx): void {
    cancelSuggestionRequest(ctx)
    stateOf(ctx).suggestMessages.set([])
}

// 원본: Suggestion.svelte:39-47 와 151-156 의 $effect.pre (선택이 바뀌면 chatPage 를 맞추고 제안 목록을 채팅에서 읽는다)
export function updateSuggestions(ctx: ChatCtx): void {
    const st = stateOf(ctx)
    const selected = ctx.selectedCharID()
    if (selected > -1) {
        st.chatPage.set(ctx.deps.getDb().characters[selected].chatPage)
    }
    if (selected > -1 && !ctx.deps.session.stores.doingChat.get()) {
        if (ctx.rt.progressChatPage > 0 && ctx.rt.progressChatPage != st.chatPage.get()) {
            cancelSuggestionRequest(ctx)
        }
        const currentChar = ctx.deps.getDb().characters[selected]
        st.suggestMessages.set(currentChar?.chats[currentChar.chatPage].suggestMessages)
    }
}

// 원본: Suggestion.svelte:49-124
// 요청을 보내고 끝나기까지의 약속을 돌려준다(원본은 .then 으로 이어 두고 기다리지 않는다. 호출하는 쪽도 기다리지 않아도 된다).
export function requestSuggestions(ctx: ChatCtx): Promise<void> {
    const { deps, rt } = ctx
    const st = stateOf(ctx)
    const db = deps.getDb()
    const suggestMessages = st.suggestMessages.get()
    if (deps.session.stores.doingChat.get() || ctx.selectedCharID() <= -1 || (suggestMessages && suggestMessages.length > 0) || st.progress.get()) {
        return Promise.resolve()
    }

    const requestCharId = ctx.selectedCharID()
    const currentChar = db.characters[requestCharId]
    if (!currentChar) {
        return Promise.resolve()
    }
    const requestChatPage = currentChar.chatPage
    const currentChat = currentChar.chats[requestChatPage]
    if (!currentChat) {
        return Promise.resolve()
    }
    let messages: typeof currentChat.message = []

    messages = [...messages, ...currentChat.message]
    const lastMessages = messages.slice(Math.max(messages.length - 10, 0))
    if (lastMessages.length === 0) {
        return Promise.resolve()
    }
    const prompt = db.autoSuggestPrompt && db.autoSuggestPrompt.length > 0 ? db.autoSuggestPrompt : defaultAutoSuggestPrompt
    const userName = deps.getUserName()
    let promptbody: OpenAIChat[] = [
        {
            role: 'system',
            content: replacePlaceholders(prompt, currentChar.name, userName),
        },
        {
            role: 'user',
            content: lastMessages.map((b) => (b.role === 'char' ? currentChar.name : userName) + ':' + b.data).reduce((a, b) => a + ',' + b),
        },
    ]

    if (db.subModel === 'textgen_webui' || db.subModel === 'mancer' || db.subModel.startsWith('local_')) {
        promptbody = [
            {
                role: 'system',
                content: replacePlaceholders(db.autoSuggestPrompt, currentChar.name, userName),
            },
            ...lastMessages.map(({ role, data }) => ({
                role: role === 'user' ? 'user' as const : 'assistant' as const,
                content: data,
            })),
        ]
    }

    const requestId = rt.suggestionRequestId + 1
    // 원본: isTauri ? undefined : new AbortController(). Node 서버판은 데스크톱 앱이 아니다(isTauri 거짓).
    const requestController = new AbortController()
    rt.suggestionRequestId = requestId
    rt.suggestionAbortController = requestController
    st.progress.set(true)
    rt.progressChatPage = requestChatPage

    return deps.requestChatData({
        formated: promptbody,
        bias: {},
        currentChar: currentChar as never,
    }, 'submodel', requestController.signal).then((rq2) => {
        const stillCurrentRequest = rt.suggestionRequestId === requestId && ctx.selectedCharID() === requestCharId && deps.getDb().characters[requestCharId]?.chatPage === requestChatPage
        const currentTargetChat = deps.getDb().characters[requestCharId]?.chats[requestChatPage]
        if (rq2.type !== 'fail' && rq2.type !== 'streaming' && rq2.type !== 'multiline' && st.progress.get() && stillCurrentRequest && currentTargetChat) {
            const suggestMessagesNew = rq2.result.split('\n').filter((msg) => msg.startsWith('-')).map((msg) => msg.replace('-', '').trim())
            currentTargetChat.suggestMessages = suggestMessagesNew
            st.suggestMessages.set(suggestMessagesNew)
            deps.notifyDatabaseChanged()
            deps.markDatabaseChanged()
        }
    }).catch((error) => {
        if (!requestController.signal.aborted && rt.suggestionRequestId === requestId) {
            deps.logger.error(error)
        }
    }).finally(() => {
        if (rt.suggestionRequestId === requestId) {
            st.progress.set(false)
            rt.suggestionAbortController = undefined
        }
    }).then(() => translateSuggestions(ctx)).catch((error) => {
        deps.logger.error(error)
    })
}

// 채팅 보내기가 끝난 뒤(원본: doingChat 이 꺼질 때의 구독). 제안 화면이 있을 때(useAutoSuggestions)만 요청한다.
export function requestSuggestionsAfterSend(ctx: ChatCtx): Promise<void> {
    if (!ctx.deps.getDb().useAutoSuggestions) {
        return Promise.resolve()
    }
    return requestSuggestions(ctx)
}

// 원본: Suggestion.svelte:135-144, 157
export async function translateSuggestions(ctx: ChatCtx): Promise<void> {
    const st = stateOf(ctx)
    const messages = st.suggestMessages.get()
    if (st.toggleTranslate.get() && messages && messages.length > 0) {
        const translatedAll: string[] = []
        st.suggestMessagesTranslated.set([])
        for (let i = 0; i < messages.length; i++) {
            const translated = await ctx.deps.translate(messages[i], false)
            translatedAll[i] = translated
            st.suggestMessagesTranslated.set([...translatedAll])
        }
    }
}

// 원본: Suggestion.svelte:166-175 (번역 단추)
export async function toggleSuggestTranslate(ctx: ChatCtx): Promise<void> {
    const st = stateOf(ctx)
    st.toggleTranslate.set(!st.toggleTranslate.get())
    await translateSuggestions(ctx)
}

// 원본: Suggestion.svelte:177-190 (새로고침 단추: 확인창이 yes 이면 목록을 비우고 다시 요청한다)
export async function refreshSuggestions(ctx: ChatCtx): Promise<void> {
    const result = await ctx.deps.session.dialog.alertConfirm(ctx.deps.getLanguage().askReRollAutoSuggestions)
    if (result) {
        const st = stateOf(ctx)
        st.suggestMessages.set([])
        cancelSuggestionRequest(ctx)
        void requestSuggestions(ctx)
    }
}

// 원본: DefaultChatScreen.svelte:782-786 (제안 글을 입력칸에 넣을 때의 정리)
export function cleanSuggestion(ctx: ChatCtx, msg: string): string {
    const db = ctx.deps.getDb()
    return (db.subModel === 'textgen_webui' || db.subModel === 'mancer' || db.subModel.startsWith('local_')) && db.autoSuggestClean
        ? msg.replace(/ +\(.+?\) *$| - [^"'*]*?$/, '')
        : msg
}

// 원본: Suggestion.svelte:208-212 (복사 단추)
export function copySuggestionToInput(ctx: ChatCtx, suggest: string): void {
    ctx.screen().messageInput.set(cleanSuggestion(ctx, suggest))
}

// 원본: Suggestion.svelte:195-199 (제안 단추: 목록을 비우고 입력칸에 넣은 뒤 보낸다). send 는 DefaultChatScreen 의 send.
export async function useSuggestion(ctx: ChatCtx, suggest: string, send: () => Promise<void>): Promise<void> {
    stateOf(ctx).suggestMessages.set([])
    copySuggestionToInput(ctx, suggest)
    await send()
}
