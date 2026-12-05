// 채팅 보내기, 다시 만들기(reroll), 되돌리기(unreroll), 이어 쓰기, 멈추기, 자동 이어가기.
// 원본: reference/src/lib/ChatScreens/DefaultChatScreen.svelte:138-351 (send, sendContinue, sendMain, reroll, unReroll, sendChatMain, abortChat, runAutoMode)
//
// 브라우저가 죽어도 끝까지 돈다(AGENTS.md 서버): 이 함수들은 브라우저 연결을 읽지 않는다. 세션 스토어와 DB 만 읽고 쓴다.
// 오래 걸리는 sendChatMain 은 스트리밍 중간 결과를 sendChat 안의 DB 바뀜 알림(deps.sendChat 이 부른다)으로 화면에 보인다.
import { safeStructuredClone } from '../../shared/clone'
import type { ChatCtx } from './context'
import { cancelSuggestionAndClear, requestSuggestionsAfterSend } from './suggestion'

// 원본: DefaultChatScreen.svelte:138-140
export async function send(ctx: ChatCtx): Promise<void> {
    return sendMain(ctx, false)
}

// 원본: DefaultChatScreen.svelte:141-143
export async function sendContinue(ctx: ChatCtx): Promise<void> {
    return sendMain(ctx, true)
}

// 원본: DefaultChatScreen.svelte:934-939 (메뉴의 '이어 쓰기' 항목: 메시지가 2개 미만이거나 마지막이 캐릭터의 말이 아니면 아무 일도 하지 않는다)
export async function continueFromMenu(ctx: ChatCtx): Promise<void> {
    const msgs = ctx.messages()
    if (msgs.length < 2 || msgs[msgs.length - 1].role !== 'char') {
        return
    }
    return sendContinue(ctx)
}

// 보내기·다시 만들기·후보 이동의 공통 앞머리(원본: DefaultChatScreen.svelte:147-153, 220-226, 275-281 에 같은 글이 되풀이된다).
// 채팅이 진행 중이면 거짓을 돌려준다(부른 쪽은 아무것도 하지 않는다). 지난번과 다른 캐릭터면 응답 후보를 비운다.
function beginChatAction(ctx: ChatCtx): boolean {
    const { deps, rt } = ctx
    if (deps.session.stores.doingChat.get()) {
        return false
    }
    if (rt.lastCharId !== ctx.selectedCharID()) {
        rt.rerolls = []
        rt.rerollid = -1
    }
    return true
}

// 원본: DefaultChatScreen.svelte:145-217
export async function sendMain(ctx: ChatCtx, continueResponse: boolean): Promise<void> {
    const { deps, rt } = ctx
    const st = ctx.screen()
    const selectedChar = ctx.selectedCharID()
    if (!beginChatAction(ctx)) {
        return
    }

    const db = deps.getDb()
    let cha = db.characters[selectedChar].chats[db.characters[selectedChar].chatPage].message

    if (st.messageInput.get().startsWith('/')) {
        const commandProcessed = await deps.processMultiCommand(st.messageInput.get())
        if (commandProcessed !== false) {
            st.messageInput.set('')
            return
        }
    }

    if (st.fileInput.get().length > 0) {
        let input = st.messageInput.get()
        for (const file of st.fileInput.get()) {
            input += `{{inlayed::${file}}}`
        }
        st.messageInput.set(input)
        st.fileInput.set([])
    }

    if (st.messageInput.get() === '') {
        if (db.characters[selectedChar].type !== 'group') {
            if (cha.length === 0 || cha[cha.length - 1].role !== 'user') {
                if (db.useSayNothing) {
                    cha.push({
                        role: 'user',
                        data: '*says nothing*',
                        // 원본: $ConnectionOpenStore ? DBState.db.username : null. 다중 사용자 방은 제외 기능이라 늘 거짓이다.
                        name: null as unknown as string,
                    })
                }
            }
        }
    }
    else {
        const char = db.characters[selectedChar]
        if (char.type === 'character') {
            const triggerResult = await deps.runTrigger(char, 'input', { chat: char.chats[char.chatPage] })
            if (triggerResult) {
                cha = triggerResult.chat.message
            }

            cha.push({
                role: 'user',
                data: await deps.processScript(char, st.messageInput.get(), 'editinput'),
                time: deps.clock.now(),
                name: null as unknown as string,
            })
        }
        else {
            cha.push({
                role: 'user',
                data: st.messageInput.get(),
                time: deps.clock.now(),
                name: null as unknown as string,
            })
        }
    }
    st.messageInput.set('')
    st.messageInputTranslate.set('')
    db.characters[selectedChar].chats[db.characters[selectedChar].chatPage].message = cha
    rt.rerolls = []
    // 원본: await sleep(10); updateInputSizeAll() (입력칸 높이는 브라우저 일)
    deps.notifyDatabaseChanged()
    deps.markDatabaseChanged()
    await deps.sleep(10)
    await sendChatMain(ctx, continueResponse)
}

function trySwipeNext(ctx: ChatCtx): boolean {
    const { deps, rt } = ctx
    const genId = ctx.messages().at(-1)?.generationInfo?.generationId
    if (genId) {
        const r = deps.prereroller.Prereroll(genId)
        if (r) {
            const msgs = ctx.messages()
            msgs[msgs.length - 1].data = r
            deps.notifyDatabaseChanged()
            deps.markDatabaseChanged()
            return true
        }
    }
    if (rt.rerollid < rt.rerolls.length - 1) {
        if (Array.isArray(rt.rerolls[rt.rerollid + 1])) {
            rt.rerollid += 1
            const rerollData = safeStructuredClone(rt.rerolls[rt.rerollid])
            const msgs = ctx.messages()
            for (let i = 0; i < rerollData.length; i++) {
                msgs[msgs.length - rerollData.length + i] = rerollData[i]
            }
            ctx.char().chats[ctx.char().chatPage].message = msgs
            deps.notifyDatabaseChanged()
            deps.markDatabaseChanged()
        }
        return true
    }
    return false
}

async function runRegenerate(ctx: ChatCtx): Promise<void> {
    const { deps, rt } = ctx
    const currentMsgs = ctx.messages()
    if (currentMsgs.length === 0) {
        return
    }
    if (rt.rerolls.length === 0) {
        rt.rerolls.push(safeStructuredClone([currentMsgs.at(-1)!]))
        rt.rerollid = rt.rerolls.length - 1
    }
    const cha = safeStructuredClone(currentMsgs)
    ctx.screen().openMenu.set(false)
    const saying = cha[cha.length - 1].saying
    let sayingQu = 2
    while (cha[cha.length - 1].role !== 'user') {
        if (cha[cha.length - 1].saying === saying) {
            sayingQu -= 1
            if (sayingQu === 0) {
                break
            }
        }
        const msg = cha.pop()
        if (!msg) {
            return
        }
    }
    ctx.char().chats[ctx.char().chatPage].message = cha
    deps.notifyDatabaseChanged()
    deps.markDatabaseChanged()
    await sendChatMain(ctx)
}

// 원본: DefaultChatScreen.svelte:219-272 (다음 후보가 있으면 그리로 가고, 없으면 새 응답을 만든다). Ctrl+M 이 부른다.
export async function reroll(ctx: ChatCtx): Promise<void> {
    if (!beginChatAction(ctx)) {
        return
    }
    if (trySwipeNext(ctx)) {
        return
    }
    await runRegenerate(ctx)
}

// 오른쪽 화살표: 이미 있는 다음 후보로만 가고 새 응답은 만들지 않는다(원본 reroll 의 앞 절반. AGENTS.md 바꾸는 기능 > 재생성과 응답 후보 이동).
export async function swipeNext(ctx: ChatCtx): Promise<void> {
    if (!beginChatAction(ctx)) {
        return
    }
    trySwipeNext(ctx)
}

// 재생성 단추(메시지 우하단, 사이드 메뉴): 후보 이동 없이 새 응답을 만든다(원본 reroll 의 뒤 절반).
export async function regenerate(ctx: ChatCtx): Promise<void> {
    if (!beginChatAction(ctx)) {
        return
    }
    await runRegenerate(ctx)
}

// 원본: DefaultChatScreen.svelte:274-302
export async function unReroll(ctx: ChatCtx): Promise<void> {
    const { deps, rt } = ctx
    if (!beginChatAction(ctx)) {
        return
    }
    const genId = ctx.messages().at(-1)?.generationInfo?.generationId
    if (genId) {
        const r = deps.prereroller.PreUnreroll(genId)
        if (r) {
            const msgs = ctx.messages()
            msgs[msgs.length - 1].data = r
            deps.notifyDatabaseChanged()
            deps.markDatabaseChanged()
            return
        }
    }
    if (rt.rerollid <= 0) {
        return
    }
    if (Array.isArray(rt.rerolls[rt.rerollid - 1])) {
        rt.rerollid -= 1
        const rerollData = safeStructuredClone(rt.rerolls[rt.rerollid])
        const msgs = ctx.messages()
        for (let i = 0; i < rerollData.length; i++) {
            msgs[msgs.length - rerollData.length + i] = rerollData[i]
        }
        ctx.char().chats[ctx.char().chatPage].message = msgs
        deps.notifyDatabaseChanged()
        deps.markDatabaseChanged()
    }
}

// 원본: DefaultChatScreen.svelte:306-330
// 중단 신호는 AGENTS.md "연결할 때 지킬 것"의 문구로 끝난다(abortChat). 오류(UnsupportedFeatureError 포함)는 원본처럼 알림으로 띄우고 doingChat 을 정리한다.
export async function sendChatMain(ctx: ChatCtx, continued = false): Promise<void> {
    const { deps, rt } = ctx
    const stores = deps.session.stores
    // 실행 중 사용자가 뒤로가기로 홈(-1)이나 다른 캐릭터로 이동해도 원래 대상 캐릭터·채팅으로 안전하게 끝맺는다.
    const targetCharId = ctx.selectedCharID()
    const targetChar = deps.getDb().characters?.[targetCharId]
    const targetChatPage = targetChar?.chatPage ?? 0
    const getTargetMessages = () => deps.getDb().characters?.[targetCharId]?.chats?.[targetChatPage]?.message

    const previousLength = getTargetMessages()?.length ?? 0
    ctx.screen().messageInput.set('')
    rt.abortController = new AbortController()
    // 원본 Suggestion.svelte:126-131 (doingChat 이 켜지면 제안 요청을 취소하고 목록을 비운다)
    cancelSuggestionAndClear(ctx)
    try {
        await deps.sendChat(-1, {
            signal: rt.abortController.signal,
            continue: continued,
        })
        const afterMsgs = getTargetMessages()
        if (afterMsgs && previousLength < afterMsgs.length) {
            rt.rerolls.push(safeStructuredClone(afterMsgs.slice(previousLength)))
            rt.rerollid = rt.rerolls.length - 1
        }
    } catch (error) {
        deps.logger.error(error)
        deps.session.dialog.alertError(error as Error)
    }
    rt.lastCharId = targetCharId
    stores.doingChat.set(false)
    if (deps.getDb().playMessage) {
        // 원본: new Audio(sendSound).play().catch(() => {})
        try {
            await deps.playSendSound()
        } catch {
            // 원본도 재생 실패를 무시한다
        }
    }
    deps.notifyDatabaseChanged()
    deps.markDatabaseChanged()
    // 응답 완료 후 서버 내장 삽화 자동 생성 스위치가 켜져 있으면 백그라운드로 실행한다(브라우저 종료와 무관하게 완주).
    const finalMsgs = getTargetMessages()
    if (
        deps.onAutoIllustrate
        && finalMsgs
        && previousLength < finalMsgs.length
        && finalMsgs[finalMsgs.length - 1]?.role === 'char'
        && deps.getDb().illustrationSettings?.enabled !== false
        && deps.getDb().illustrationSettings?.autoGenerate === true
    ) {
        void deps.onAutoIllustrate(targetCharId, targetChatPage, finalMsgs.length - 1).catch((err) => {
            deps.logger.error('[삽화 자동 생성 오류]', err)
        })
    }
    // 사용자가 아직 같은 캐릭터를 보고 있을 때만 제안을 요청한다.
    if (ctx.selectedCharID() === targetCharId) {
        void requestSuggestionsAfterSend(ctx)
    }
}

// 원본: DefaultChatScreen.svelte:332-336
export function abortChat(ctx: ChatCtx): void {
    if (ctx.rt.abortController) {
        ctx.rt.abortController.abort(new DOMException('signal is aborted without reason', 'AbortError'))
    }
}

// 원본: DefaultChatScreen.svelte:338-351
export async function runAutoMode(ctx: ChatCtx): Promise<void> {
    const st = ctx.screen()
    if (st.autoMode.get()) {
        st.autoMode.set(false)
        return
    }
    const selectedChar = ctx.selectedCharID()
    st.autoMode.set(true)
    while (st.autoMode.get()) {
        await sendChatMain(ctx)
        if (selectedChar !== ctx.selectedCharID()) {
            st.autoMode.set(false)
        }
    }
}
