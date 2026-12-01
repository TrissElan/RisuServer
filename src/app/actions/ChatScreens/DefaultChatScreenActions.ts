// 원본: reference/src/lib/ChatScreens/DefaultChatScreen.svelte
// 템플릿 핸들러를 C0 사용 사례와 세션 상태로 연결한다. 보내기·자동 모드는 화면에서 detach 로 보낸다.
import { getInitialChatLoadPages } from '../../../domain/chatLoadPages'
import { chatFilePickerExts } from '../../../engine/inlay/chatFiles'
import type { ChatFileInput } from '../../../engine/inlay/chatFiles'
import { defaultChatScreenState } from '../../chat'
import { DEFAULT_CHAT_SCREEN } from '../../chat'
import { cancelSuggestionRequest } from '../../chat/suggestion'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { isRecord, parseActionRef, parseInputMeasures, requireMeasure } from '../core/args'
import { callActionRef } from '../core/callRef'
import type { ActionRef } from '../core/callRef'
import type { ChatScreensActionDeps } from './deps'

export { DEFAULT_CHAT_SCREEN }

export const DEFAULT_CHAT_ACTION = {
    scrollToBottom: `${DEFAULT_CHAT_SCREEN}#scrollToBottom`,
    scrollToMessage: `${DEFAULT_CHAT_SCREEN}#scrollToMessage`,
    send: `${DEFAULT_CHAT_SCREEN}#send`,
    sendContinue: `${DEFAULT_CHAT_SCREEN}#sendContinue`,
    reroll: `${DEFAULT_CHAT_SCREEN}#reroll`,
    swipeNext: `${DEFAULT_CHAT_SCREEN}#swipeNext`,
    regenerate: `${DEFAULT_CHAT_SCREEN}#regenerate`,
    unReroll: `${DEFAULT_CHAT_SCREEN}#unReroll`,
    rerollFirstMessage: `${DEFAULT_CHAT_SCREEN}#rerollFirstMessage`,
    unRerollFirstMessage: `${DEFAULT_CHAT_SCREEN}#unRerollFirstMessage`,
    abortChat: `${DEFAULT_CHAT_SCREEN}#abortChat`,
    runAutoMode: `${DEFAULT_CHAT_SCREEN}#runAutoMode`,
    setMessageInput: `${DEFAULT_CHAT_SCREEN}#setMessageInput`,
    setMessageInputTranslate: `${DEFAULT_CHAT_SCREEN}#setMessageInputTranslate`,
    syncInputSize: `${DEFAULT_CHAT_SCREEN}#syncInputSize`,
    keydown: `${DEFAULT_CHAT_SCREEN}#keydown`,
    keydownTranslate: `${DEFAULT_CHAT_SCREEN}#keydownTranslate`,
    postPastedFile: `${DEFAULT_CHAT_SCREEN}#postPastedFile`,
    removeFileInput: `${DEFAULT_CHAT_SCREEN}#removeFileInput`,
    toggleStickers: `${DEFAULT_CHAT_SCREEN}#toggleStickers`,
    addPlaygroundMessage: `${DEFAULT_CHAT_SCREEN}#addPlaygroundMessage`,
    toggleMenu: `${DEFAULT_CHAT_SCREEN}#toggleMenu`,
    closeMenu: `${DEFAULT_CHAT_SCREEN}#closeMenu`,
    stopTTS: `${DEFAULT_CHAT_SCREEN}#stopTTS`,
    openChatList: `${DEFAULT_CHAT_SCREEN}#openChatList`,
    toggleEasyPanel: `${DEFAULT_CHAT_SCREEN}#toggleEasyPanel`,
    pluginMenu: `${DEFAULT_CHAT_SCREEN}#pluginMenu`,
    pluginFloating: `${DEFAULT_CHAT_SCREEN}#pluginFloating`,
    openHypaMemoryModal: `${DEFAULT_CHAT_SCREEN}#openHypaMemoryModal`,
    toggleAutoTranslateInput: `${DEFAULT_CHAT_SCREEN}#toggleAutoTranslateInput`,
    screenShot: `${DEFAULT_CHAT_SCREEN}#screenShot`,
    postFileFromMenu: `${DEFAULT_CHAT_SCREEN}#postFileFromMenu`,
    toggleAutoSuggestions: `${DEFAULT_CHAT_SCREEN}#toggleAutoSuggestions`,
    openModuleList: `${DEFAULT_CHAT_SCREEN}#openModuleList`,
    openOnboarding: `${DEFAULT_CHAT_SCREEN}#openOnboarding`,
    loadFoldedMessages: `${DEFAULT_CHAT_SCREEN}#loadFoldedMessages`,
    onChatScrolled: `${DEFAULT_CHAT_SCREEN}#onChatScrolled`,
    afterMessagesChanged: `${DEFAULT_CHAT_SCREEN}#afterMessagesChanged`,
    setShowNewMessage: `${DEFAULT_CHAT_SCREEN}#setShowNewMessage`,
    preLoadCurrentChat: `${DEFAULT_CHAT_SCREEN}#preLoadCurrentChat`,
} as const

// 입력칸 높이와 마지막으로 알려진 아래쪽 위치는 브라우저 측정으로 맞추는 화면 상태다.
export function defaultChatViewState(local: LocalStateAccess) {
    return {
        inputHeight: local.store(DEFAULT_CHAT_SCREEN, 'inputHeight', () => '44px'),
        inputTranslateHeight: local.store(DEFAULT_CHAT_SCREEN, 'inputTranslateHeight', () => '44px'),
        wasAtBottom: local.store(DEFAULT_CHAT_SCREEN, 'wasAtBottom', () => true),
    }
}

interface TextMeasureInput { text: string, height: number | null }
function parseTextMeasure(raw: unknown): TextMeasureInput {
    if (typeof raw === 'string') return { text: raw, height: null }
    if (!isRecord(raw) || typeof raw.value !== 'string') throw new ActionInputError('입력 글이 없다')
    let height: number | null = null
    if (raw.measures !== undefined) height = requireMeasure(parseInputMeasures(raw), 'self').scrollHeight
    return { text: raw.value, height }
}

function parseHeight(raw: unknown): number {
    return requireMeasure(parseInputMeasures(raw), 'self').scrollHeight
}

interface KeyInput {
    key: string
    ctrlKey: boolean
    shiftKey: boolean
    isComposing: boolean
}
function parseKey(raw: unknown): KeyInput {
    if (!isRecord(raw) || !isRecord(raw.fields)) throw new ActionInputError('키 필드가 없다')
    const f = raw.fields
    if (typeof f.key !== 'string') throw new ActionInputError('key 가 글이 아니다')
    return { key: f.key, ctrlKey: f.ctrlKey === true, shiftKey: f.shiftKey === true, isComposing: f.isComposing === true }
}

interface InputFile extends ChatFileInput { type: string }
function parseFiles(raw: unknown): InputFile[] {
    if (!isRecord(raw) || raw.files === null || raw.files === undefined) return []
    if (!Array.isArray(raw.files)) throw new ActionInputError('파일 목록이 아니다')
    return raw.files.map((file) => {
        if (!isRecord(file) || typeof file.name !== 'string' || typeof file.type !== 'string' || !(file.bytes instanceof Uint8Array)) {
            throw new ActionInputError('파일 모양이 틀렸다')
        }
        return { name: file.name, type: file.type, data: file.bytes }
    })
}

function parseIndex(raw: unknown): number {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index)) throw new ActionInputError('번호가 틀렸다')
    return raw.index
}

function parseRef(raw: unknown): ActionRef | null {
    if (!isRecord(raw)) throw new ActionInputError('동작 참조 인자가 틀렸다')
    return parseActionRef(raw.ref)
}

function parsePluginIndex(raw: unknown): number {
    return parseIndex(raw)
}

function parseOnboarding(raw: unknown): boolean {
    if (raw === null || raw === undefined) return false
    if (!isRecord(raw) || typeof raw.closeMenu !== 'boolean') throw new ActionInputError('온보딩 인자가 틀렸다')
    return raw.closeMenu
}

function parseScroll(raw: unknown): { scrolled: number, isAtBottom: boolean } {
    const self = requireMeasure(parseInputMeasures(raw), 'self')
    return { scrolled: self.scrollHeight - self.clientHeight + self.scrollTop, isAtBottom: self.scrollTop >= -100 }
}

export function registerDefaultChatScreenActions(registry: ActionRegistry, deps: ChatScreensActionDeps): void {
    const noArgs = () => null
    const use = (name: string, touchesDatabase: boolean, run: (session: Parameters<ActionRegistry['start']>[0]) => void | Promise<void>) => {
        registry.register<null, null>({ name, touchesDatabase, parseArgs: noArgs, parseInput: noArgs, run: ({ session }) => run(session) })
    }

    use(DEFAULT_CHAT_ACTION.send, true, (session) => deps.chat(session).send())
    use(DEFAULT_CHAT_ACTION.sendContinue, true, (session) => deps.chat(session).continueFromMenu())
    use(DEFAULT_CHAT_ACTION.reroll, true, (session) => deps.chat(session).reroll())
    use(DEFAULT_CHAT_ACTION.swipeNext, true, (session) => deps.chat(session).swipeNext())
    use(DEFAULT_CHAT_ACTION.regenerate, true, (session) => deps.chat(session).regenerate())
    use(DEFAULT_CHAT_ACTION.unReroll, true, (session) => deps.chat(session).unReroll())
    use(DEFAULT_CHAT_ACTION.rerollFirstMessage, true, (session) => { deps.chat(session).rerollFirstMessage() })
    use(DEFAULT_CHAT_ACTION.unRerollFirstMessage, true, (session) => { deps.chat(session).unRerollFirstMessage() })
    use(DEFAULT_CHAT_ACTION.abortChat, false, (session) => { deps.chat(session).abortChat() })
    use(DEFAULT_CHAT_ACTION.runAutoMode, true, (session) => deps.chat(session).runAutoMode())
    use(DEFAULT_CHAT_ACTION.toggleStickers, false, (session) => { deps.chat(session).toggleStickers() })
    use(DEFAULT_CHAT_ACTION.addPlaygroundMessage, true, (session) => { deps.chat(session).addPlaygroundMessage() })
    use(DEFAULT_CHAT_ACTION.toggleMenu, false, (session) => { deps.chat(session).toggleMenu() })
    use(DEFAULT_CHAT_ACTION.closeMenu, false, (session) => { deps.chat(session).closeMenu() })
    use(DEFAULT_CHAT_ACTION.stopTTS, false, (session) => { deps.chat(session).stopMessageTTS() })
    use(DEFAULT_CHAT_ACTION.toggleEasyPanel, false, (session) => {
        session.stores.easyPanelStore.open = !session.stores.easyPanelStore.open
    })
    use(DEFAULT_CHAT_ACTION.openHypaMemoryModal, true, (session) => { deps.chat(session).openHypaMemoryModal() })
    use(DEFAULT_CHAT_ACTION.toggleAutoTranslateInput, true, (session) => { deps.chat(session).toggleAutoTranslateInput() })
    use(DEFAULT_CHAT_ACTION.toggleAutoSuggestions, true, (session) => {
        const chat = deps.chat(session)
        chat.toggleAutoSuggestions()
        // 원본은 Suggestion 가 사라질 때(onDestroy) 진행 중 요청을 취소한다.
        if (!deps.getDatabase().useAutoSuggestions) cancelSuggestionRequest(chat.ctx)
    })
    use(DEFAULT_CHAT_ACTION.loadFoldedMessages, false, (session) => { deps.chat(session).loadFoldedMessages() })
    use(DEFAULT_CHAT_ACTION.preLoadCurrentChat, true, (session) => deps.chat(session).preLoadCurrentChat())
    use(DEFAULT_CHAT_ACTION.scrollToBottom, false, (session) => {
        deps.chat(session).clearNewMessageButton()
        deps.scrollToLatestMessage(session)
    })
    use(DEFAULT_CHAT_ACTION.afterMessagesChanged, false, async (session) => {
        const chat = deps.chat(session)
        const pending = chat.takeScrollToMessage()
        if (pending !== null) {
            chat.beginScrollToMessage(pending)
            try {
                await deps.scrollToMessage(session, pending)
            }
            finally {
                chat.finishScrollToMessage()
            }
        }
        const result = chat.afterMessagesChanged(defaultChatViewState(session.local).wasAtBottom.get())
        if (result === 'scroll') deps.scrollToLatestMessage(session)
    })

    registry.register<null, TextMeasureInput>({
        name: DEFAULT_CHAT_ACTION.setMessageInput,
        touchesDatabase: false,
        parseArgs: noArgs,
        parseInput: parseTextMeasure,
        async run({ session, input }) {
            const chat = deps.chat(session)
            chat.ctx.screen().messageInput.set(input.text)
            if (input.height !== null) defaultChatViewState(session.local).inputHeight.set(`${input.height}px`)
            await chat.updateInputTranslateMessage(false)
        },
    })
    registry.register<null, TextMeasureInput>({
        name: DEFAULT_CHAT_ACTION.setMessageInputTranslate,
        touchesDatabase: false,
        parseArgs: noArgs,
        parseInput: parseTextMeasure,
        async run({ session, input }) {
            const chat = deps.chat(session)
            chat.ctx.screen().messageInputTranslate.set(input.text)
            if (input.height !== null) defaultChatViewState(session.local).inputTranslateHeight.set(`${input.height}px`)
            await chat.updateInputTranslateMessage(true)
        },
    })
    registry.register<{ reverse: boolean }, number>({
        name: DEFAULT_CHAT_ACTION.syncInputSize,
        touchesDatabase: false,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.reverse !== 'boolean') throw new ActionInputError('입력칸 인자가 틀렸다')
            return { reverse: raw.reverse }
        },
        parseInput: parseHeight,
        run({ session, args, input }) {
            const view = defaultChatViewState(session.local)
            ;(args.reverse ? view.inputTranslateHeight : view.inputHeight).set(`${input}px`)
        },
    })

    const keydown = async (session: Parameters<ActionRegistry['start']>[0], input: KeyInput, translated: boolean) => {
        const chat = deps.chat(session)
        const key = input.key.toLocaleLowerCase()
        const db = deps.getDatabase()
        if (translated) {
            if (key === 'enter' && !input.shiftKey && db.sendWithEnter) await chat.send()
        }
        else if (key === 'enter' && !input.isComposing && ((db.sendWithEnter && !input.shiftKey) || (!db.sendWithEnter && input.shiftKey))) {
            await chat.send()
        }
        if (key === 'm' && input.ctrlKey) await chat.reroll()
    }
    registry.register<null, KeyInput>({
        name: DEFAULT_CHAT_ACTION.keydown,
        parseArgs: noArgs,
        parseInput: parseKey,
        run: ({ session, input }) => keydown(session, input, false),
    })
    registry.register<null, KeyInput>({
        name: DEFAULT_CHAT_ACTION.keydownTranslate,
        parseArgs: noArgs,
        parseInput: parseKey,
        run: ({ session, input }) => keydown(session, input, true),
    })
    registry.register<null, InputFile[]>({
        name: DEFAULT_CHAT_ACTION.postPastedFile,
        touchesDatabase: false,
        parseArgs: noArgs,
        parseInput: parseFiles,
        async run({ session, input }) {
            const chat = deps.chat(session)
            for (const file of input) {
                if (file.type.startsWith('image')) await chat.postPastedFile({ name: file.name, data: file.data })
            }
        },
    })
    registry.register<number, null>({
        name: DEFAULT_CHAT_ACTION.removeFileInput,
        touchesDatabase: false,
        parseArgs: parseIndex,
        parseInput: noArgs,
        run({ session, args }) { deps.chat(session).removeFileInput(args) },
    })
    registry.register<null, boolean>({
        name: DEFAULT_CHAT_ACTION.setShowNewMessage,
        touchesDatabase: false,
        parseArgs: noArgs,
        parseInput(raw) {
            if (typeof raw !== 'boolean') throw new ActionInputError('새 메시지 표시가 불리언이 아니다')
            return raw
        },
        run({ session, input }) { deps.chat(session).ctx.screen().showNewMessageButton.set(input) },
    })

    registry.register<ActionRef | null, null>({
        name: DEFAULT_CHAT_ACTION.openChatList,
        touchesDatabase: false,
        parseArgs: parseRef,
        parseInput: noArgs,
        async run({ session, args }) {
            const chat = deps.chat(session)
            chat.closeMenu()
            await callActionRef(registry, deps.logger, session, 'DefaultChatScreen(openChatList)', args, true)
        },
    })
    registry.register<ActionRef | null, null>({
        name: DEFAULT_CHAT_ACTION.openModuleList,
        touchesDatabase: true,
        parseArgs: parseRef,
        parseInput: noArgs,
        async run({ session, args }) {
            const chat = deps.chat(session)
            chat.prepareModuleList()
            chat.closeMenu()
            await callActionRef(registry, deps.logger, session, 'DefaultChatScreen(openModuleList)', args, true)
        },
    })
    registry.register<number, null>({
        name: DEFAULT_CHAT_ACTION.pluginMenu,
        parseArgs: parsePluginIndex,
        parseInput: noArgs,
        async run({ session, args }) {
            const menu = session.stores.additionalChatMenu[args]
            if (!menu) return
            await menu.callback()
            deps.chat(session).closeMenu()
        },
    })
    registry.register<number, null>({
        name: DEFAULT_CHAT_ACTION.pluginFloating,
        parseArgs: parsePluginIndex,
        parseInput: noArgs,
        async run({ session, args }) {
            const button = session.stores.additionalFloatingActionButtons[args]
            if (button) await button.callback()
        },
    })
    use(DEFAULT_CHAT_ACTION.screenShot, false, async (session) => {
        const screen = defaultChatScreenState(session.local, deps.getDatabase())
        screen.loadPages.set(Infinity)
        await deps.screenShot(session)
        screen.loadPages.set(getInitialChatLoadPages(deps.getDatabase()))
    })
    use(DEFAULT_CHAT_ACTION.postFileFromMenu, true, async (session) => {
        const files = await deps.pickFiles(session, chatFilePickerExts)
        await deps.chat(session).postFileFromMenu(files)
    })
    registry.register<boolean, null>({
        name: DEFAULT_CHAT_ACTION.openOnboarding,
        touchesDatabase: false,
        parseArgs: parseOnboarding,
        parseInput: noArgs,
        run({ session, args }) {
            session.stores.onboardingModalStore.open = true
            if (args) deps.chat(session).closeMenu()
        },
    })
    registry.register<null, { scrolled: number, isAtBottom: boolean }>({
        name: DEFAULT_CHAT_ACTION.onChatScrolled,
        touchesDatabase: false,
        parseArgs: noArgs,
        parseInput: parseScroll,
        run({ session, input }) {
            defaultChatViewState(session.local).wasAtBottom.set(input.isAtBottom)
            deps.chat(session).onChatScrolled(input)
        },
    })
    registry.register<{ index: number | null }, null>({
        name: DEFAULT_CHAT_ACTION.scrollToMessage,
        touchesDatabase: false,
        parseArgs(raw) {
            if (raw === null || raw === undefined) return { index: null }
            if (!isRecord(raw) || (raw.index !== null && (typeof raw.index !== 'number' || !Number.isInteger(raw.index)))) throw new ActionInputError('메시지 번호가 틀렸다')
            return { index: raw.index as number | null }
        },
        parseInput: noArgs,
        async run({ session, args }) {
            const chat = deps.chat(session)
            const index = args.index ?? chat.takeScrollToMessage()
            if (index === null) return
            chat.beginScrollToMessage(index)
            try {
                await deps.scrollToMessage(session, index)
            }
            finally {
                chat.finishScrollToMessage()
            }
        },
    })
}
