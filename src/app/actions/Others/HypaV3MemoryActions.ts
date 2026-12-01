// HypaV3 메모리 간소화 페이지(/chat/<chaId>/memory)의 동작.
// AGENTS.md 바꾸는 기능 > HypaV3 메모리 화면:
//   - 요약 목록 표시, 텍스트 편집 저장, 개별 삭제, 전체 삭제, 연결된 메시지(chatMemos) 기반 재요약 요청만 제공한다.
import type { Chat, OpenAIChat } from '../../../domain/chat'
import type { Database } from '../../../domain/database'
import type { Logger } from '../../../ports/logger'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import { isRecord, parseNone } from '../core/args'

export const HYPA_V3_MEMORY = 'lib/Others/HypaV3MemoryPage.svelte'

export const HYPA_V3_MEMORY_ACTION = {
    close: `${HYPA_V3_MEMORY}#close`,
    setDraft: `${HYPA_V3_MEMORY}#setDraft`,
    saveSummary: `${HYPA_V3_MEMORY}#saveSummary`,
    deleteSummary: `${HYPA_V3_MEMORY}#deleteSummary`,
    clearAllSummaries: `${HYPA_V3_MEMORY}#clearAllSummaries`,
    resummarize: `${HYPA_V3_MEMORY}#resummarize`,
} as const

export interface HypaV3MemoryActionDeps {
    getDatabase: () => Database
    logger: Logger
    // 연결된 메시지(oaiMessages)를 AI subModel 로 다시 요약한다.
    resummarize: (session: Session, oaiMessages: OpenAIChat[]) => Promise<string>
}

export function hypaV3MemoryLocalState(local: LocalStateAccess) {
    return {
        drafts: local.store<Record<number, string>>(HYPA_V3_MEMORY, 'drafts', () => ({})),
        busyIndex: local.store<number | null>(HYPA_V3_MEMORY, 'busyIndex', () => null),
        statusText: local.store<string>(HYPA_V3_MEMORY, 'statusText', () => ''),
    }
}

function currentChatOf(db: Database, session: Session): Chat | null {
    const char = db.characters?.[session.stores.selectedCharID.get()]
    if (!char) {
        return null
    }
    return char.chats?.[char.chatPage] ?? null
}

function parseIndexArgs(raw: unknown): { index: number } {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('요약 순번(index)이 0 이상의 정수가 아니다')
    }
    return { index: raw.index }
}

function parseTextInput(raw: unknown): string {
    if (typeof raw !== 'string') {
        throw new ActionInputError('요약 글이 문자열이 아니다')
    }
    return raw
}

// 요약 항목의 chatMemos 에 연결된 메시지들을 채팅에서 순서대로 모아 OpenAIChat 목록으로 만든다.
export function collectConnectedMessages(chat: Chat, chatMemos: readonly string[]): OpenAIChat[] {
    if (chatMemos.length === 0) {
        return []
    }
    const memoSet = new Set(chatMemos)
    const out: OpenAIChat[] = []
    for (const msg of chat.message ?? []) {
        if (msg.chatId && memoSet.has(msg.chatId)) {
            out.push({
                role: msg.role === 'char' ? 'assistant' : 'user',
                content: msg.data,
                memo: msg.chatId,
            })
        }
    }
    return out
}

export function registerHypaV3MemoryActions(registry: ActionRegistry, deps: HypaV3MemoryActionDeps): void {
    const A = HYPA_V3_MEMORY_ACTION

    registry.register<null, null>({
        name: A.close,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            session.stores.hypaV3ModalOpen.set(false)
        },
    })

    registry.register<{ index: number }, string>({
        name: A.setDraft,
        touchesDatabase: false,
        parseArgs: parseIndexArgs,
        parseInput: parseTextInput,
        run({ session, args, input }) {
            const st = hypaV3MemoryLocalState(session.local)
            st.drafts.set({ ...st.drafts.get(), [args.index]: input })
        },
    })

    registry.register<{ index: number }, null>({
        name: A.saveSummary,
        touchesDatabase: true,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const chat = currentChatOf(deps.getDatabase(), session)
            const summaries = chat?.hypaV3Data?.summaries
            if (!summaries || !summaries[args.index]) {
                return
            }
            const st = hypaV3MemoryLocalState(session.local)
            const drafts = st.drafts.get()
            if (Object.prototype.hasOwnProperty.call(drafts, args.index)) {
                summaries[args.index].text = drafts[args.index]
                const next = { ...drafts }
                delete next[args.index]
                st.drafts.set(next)
            }
            st.statusText.set(`#${args.index + 1} 요약을 저장했습니다.`)
            notifyDatabaseChanged('characters')
        },
    })

    registry.register<{ index: number }, null>({
        name: A.deleteSummary,
        touchesDatabase: true,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const chat = currentChatOf(deps.getDatabase(), session)
            const summaries = chat?.hypaV3Data?.summaries
            if (!summaries || args.index >= summaries.length) {
                return
            }
            summaries.splice(args.index, 1)
            const st = hypaV3MemoryLocalState(session.local)
            st.drafts.set({})
            st.statusText.set(`#${args.index + 1} 요약을 삭제했습니다.`)
            notifyDatabaseChanged('characters')
        },
    })

    registry.register<null, null>({
        name: A.clearAllSummaries,
        touchesDatabase: true,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const chat = currentChatOf(deps.getDatabase(), session)
            const summaries = chat?.hypaV3Data?.summaries
            if (!summaries || summaries.length === 0) {
                return
            }
            const ok = await session.dialog.alertConfirm('현재 채팅의 모든 HypaV3 요약을 삭제할까요?')
            if (!ok) {
                return
            }
            summaries.length = 0
            if (chat.hypaV3Data) {
                chat.hypaV3Data.metrics = undefined
            }
            const st = hypaV3MemoryLocalState(session.local)
            st.drafts.set({})
            st.statusText.set('모든 요약을 삭제했습니다.')
            notifyDatabaseChanged('characters')
        },
    })

    registry.register<{ index: number }, null>({
        name: A.resummarize,
        touchesDatabase: true,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const st = hypaV3MemoryLocalState(session.local)
            if (st.busyIndex.get() !== null) {
                return
            }
            const db = deps.getDatabase()
            const targetCharId = session.stores.selectedCharID.get()
            const targetChar = db.characters?.[targetCharId]
            const targetPage = targetChar?.chatPage ?? 0
            const chat = targetChar?.chats?.[targetPage]
            const summary = chat?.hypaV3Data?.summaries?.[args.index]
            if (!chat || !summary) {
                return
            }
            const oaiMessages = collectConnectedMessages(chat, summary.chatMemos ?? [])
            if (oaiMessages.length === 0) {
                session.dialog.alertError('연결된 원본 메시지를 찾을 수 없어 재요약할 수 없습니다.')
                return
            }
            st.busyIndex.set(args.index)
            st.statusText.set(`#${args.index + 1} 요약을 다시 생성하는 중...`)
            try {
                const nextText = await deps.resummarize(session, oaiMessages)
                // 브라우저를 이동해도 원래 채팅의 해당 요약에 안전하게 반영한다.
                const latestSummary = deps.getDatabase().characters?.[targetCharId]?.chats?.[targetPage]?.hypaV3Data?.summaries?.[args.index]
                if (latestSummary) {
                    latestSummary.text = nextText
                    const nextDrafts = { ...st.drafts.get() }
                    delete nextDrafts[args.index]
                    st.drafts.set(nextDrafts)
                    st.statusText.set(`#${args.index + 1} 요약을 다시 생성했습니다.`)
                    notifyDatabaseChanged('characters')
                }
            } catch (error) {
                deps.logger.error('HypaV3 재요약 실패', error)
                const msg = error instanceof Error ? error.message : String(error)
                st.statusText.set(`재요약 실패: ${msg}`)
                session.dialog.alertError(msg)
            } finally {
                st.busyIndex.set(null)
            }
        },
    })
}
