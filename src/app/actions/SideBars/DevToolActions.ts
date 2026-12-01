// 개발 도구 쪽(원본 reference/src/lib/SideBars/DevTool.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   Variables 칸의 scriptstate[key] bind:value (119, 121행)                                  → setScriptState (DB 의 그 채팅 scriptstate[key] 를 고친다)
//   Autopilot 칸의 autopilot[i] bind:value (166행)                                            → setAutopilot (지역 상태)
//   Autopilot 지우기 단추 onclick (170-175행: autopilot.pop())                                → removeAutopilot
//   Autopilot 더하기 단추 onclick (177-182행: autopilot.push(''))                             → addAutopilot
//   Autopilot 파일 가져오기 단추 onclick (184-211행: selectSingleFile(['txt','csv','json']))   → importAutopilot
//   Autopilot Run 단추 onclick (213-238행: 메시지를 밀어 넣고 sendChat(i))                     → run
//   Preview Prompt 의 previewMode bind:value (244행)                                          → setPreviewMode
//   Preview Prompt 의 instructType bind:value (250행)                                         → setInstructType
//   Preview Prompt 의 instructCustom bind:value (258행)                                       → setInstructCustom
//   Preview Prompt 의 previewJoin bind:value (262행)                                          → setPreviewJoin
//   Preview Prompt 의 Run 단추 onclick (267행: preview())                                     → preview
//   Preview Lorebook 의 Test Lore 단추 onclick (271-279행)                                    → testLore
//   Preview Lorebook 의 Match Sources 단추 onclick (280-301행)                                → matchSources
//   Preview Module 단추 onclick (304-312행)                                                   → previewModule
//   Request Log 단추 onclick (314-316행)                                                      → requestLog
//
// 원본에서 하지 않거나 달라진 것
//   preview(28-106행)와 run(213-238행)은 단추를 눌렀을 때만 AI 요청(sendChat)을 보낸다. 그리는 중에는 아무 AI 요청도 보내지 않는다(원본에 onMount·$effect 가 없다).
//   preview 의 applyChatTemplate 은 원본의 모듈 전역(getDatabase, getCurrentCharacter, getUserName) 대신 이 세션의 DB·선택으로 묶어 넘긴다.
//   run 의 sendChat(i) 은 원본 그대로 첫 인자에 autopilot 순번을 넘긴다.
//   파일 가져오기의 TextDecoder 는 원본과 같은 브라우저 기본 TextDecoder 다.
import type { Database } from '../../../domain/database'
import type { OpenAIChat } from '../../../domain/chat'
import type { RisuModule } from '../../../domain/module'
import { getUserName } from '../../../domain/userName'
import type { SendChat } from '../../../engine/contracts/chat'
import type { LorebookResult } from '../../../engine/lorebook/types'
import { applyChatTemplate, chatTemplates } from '../../../engine/prompt/chatTemplate'
import type { FetchLogEntry } from '../../../ports/http'
import type { Logger } from '../../../ports/logger'
import { safeStructuredClone } from '../../../shared/clone'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import type { SettingEnv } from '../../setting/env'
import { isRecord, parseNone, parseText } from '../core/args'
import { getRequestLog } from '../Setting/Pages/Advanced/requestLog'

export const DEV_TOOL = 'lib/SideBars/DevTool.svelte'

export const DEV_TOOL_ACTION = {
    setScriptState: `${DEV_TOOL}#setScriptState`,
    setAutopilot: `${DEV_TOOL}#setAutopilot`,
    setPreviewMode: `${DEV_TOOL}#setPreviewMode`,
    setInstructType: `${DEV_TOOL}#setInstructType`,
    setInstructCustom: `${DEV_TOOL}#setInstructCustom`,
    setPreviewJoin: `${DEV_TOOL}#setPreviewJoin`,
    removeAutopilot: `${DEV_TOOL}#removeAutopilot`,
    addAutopilot: `${DEV_TOOL}#addAutopilot`,
    importAutopilot: `${DEV_TOOL}#importAutopilot`,
    run: `${DEV_TOOL}#run`,
    preview: `${DEV_TOOL}#preview`,
    testLore: `${DEV_TOOL}#testLore`,
    matchSources: `${DEV_TOOL}#matchSources`,
    previewModule: `${DEV_TOOL}#previewModule`,
    requestLog: `${DEV_TOOL}#requestLog`,
} as const

// 원본 컴포넌트 안의 $state. view 와 동작이 같은 키로 얻는다.
// 원본: reference/src/lib/SideBars/DevTool.svelte:23-26, 108
export function devToolLocalState(local: LocalStateAccess) {
    return {
        previewMode: local.store(DEV_TOOL, 'previewMode', () => 'chat'),
        previewJoin: local.store(DEV_TOOL, 'previewJoin', () => 'yes'),
        instructType: local.store(DEV_TOOL, 'instructType', () => 'chatml'),
        instructCustom: local.store(DEV_TOOL, 'instructCustom', () => ''),
        autopilot: local.reactive(DEV_TOOL, 'autopilot', () => [] as string[]),
    }
}

export interface DevToolActionDeps {
    logger: Logger
    getDatabase: () => Database
    // 원본: reference/src/ts/process/index.svelte.ts:99 (sendChat). preview 와 run 이 단추를 눌렀을 때만 부른다. 단추를 누른 세션의 것을 쓴다.
    sendChat: (session: Session, ...args: Parameters<SendChat>) => ReturnType<SendChat>
    // 원본: reference/src/ts/process/lorebook.svelte.ts:75-671 (loadLoreBookV3Prompt). 단추를 누른 세션의 선택으로 묶어 넘긴다.
    loadLoreBookV3Prompt: (session: Session) => Promise<LorebookResult>
    // 원본: reference/src/ts/process/modules.ts:403-433 (getModules). 단추를 누른 세션의 선택으로 묶어 넘긴다.
    getModules: (session: Session) => RisuModule[]
    // 원본: reference/src/ts/globalApi.svelte.ts:1303-1313 (getRequestLog) 가 읽는 요청 기록. 새 것이 앞이다.
    getFetchLogs: () => readonly FetchLogEntry[]
    // 원본: reference/src/ts/util.ts:44-99 (selectSingleFile). 그 동작을 일으킨 세션을 위한 것이다.
    getFiles: (session: Session) => Pick<SettingEnv, 'pickFiles'>
}

function parseKeyArgs(raw: unknown): { key: string } {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { key: parseText(raw.key) }
}

function parseIndexArgs(raw: unknown): { index: number } {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('번호가 틀렸다')
    }
    return { index: raw.index }
}

// 원본의 bind:value 는 글 칸이면 글, 숫자 칸이면 숫자(빈 칸이면 null)를 넣는다.
function parseScriptValue(raw: unknown): string | number | null {
    if (raw === null || raw === undefined) {
        return null
    }
    if (typeof raw === 'string' || typeof raw === 'number') {
        return raw
    }
    throw new ActionInputError('값이 글도 숫자도 아니다')
}

function oneOf<T extends string>(allowed: readonly T[], what: string): (raw: unknown) => T {
    return (raw) => {
        if (typeof raw !== 'string' || !(allowed as readonly string[]).includes(raw)) {
            throw new ActionInputError(`${what} 의 값이 틀렸다`)
        }
        return raw as T
    }
}

const INSTRUCT_TYPES: readonly string[] = [...Object.keys(chatTemplates), 'jinja']

// 원본: reference/src/lib/SideBars/DevTool.svelte:28-106 (preview)
async function preview(session: Session, deps: DevToolActionDeps): Promise<void> {
    const state = devToolLocalState(session.local)
    if (session.stores.doingChat.get()) {
        return
    }
    session.dialog.alertWait('Loading...')
    await deps.sendChat(session, -1, {
        preview: state.previewJoin.get() !== 'prompt',
        previewPrompt: state.previewJoin.get() === 'prompt',
    })

    let md = ''
    const styledRole: Record<string, string> = {
        function: '📐 Function',
        user: '😐 User',
        system: '⚙️ System',
        assistant: '✨ Assistant',
    }

    if (state.previewJoin.get() === 'prompt') {
        md += '### Prompt\n'
        md += '```json\n' + JSON.stringify(JSON.parse(session.stores.previewBody.get()), null, 2).replaceAll('```', '\\`\\`\\`') + '\n```\n'
        session.stores.doingChat.set(false)
        session.dialog.alertMd(md)
        return
    }

    let formated = safeStructuredClone(session.stores.previewFormated.get())

    if (state.previewJoin.get() === 'yes') {
        const newFormated: OpenAIChat[] = []
        let latestRole = ''
        for (let i = 0; i < formated.length; i++) {
            if (formated[i].role === latestRole) {
                newFormated[newFormated.length - 1].content += '\n' + formated[i].content
            } else {
                newFormated.push(formated[i])
                latestRole = formated[i].role
            }
        }
        formated = newFormated
    }

    if (state.previewMode.get() === 'instruct') {
        const db = deps.getDatabase()
        const selected = session.stores.selectedCharID.get()
        const instructed = applyChatTemplate(
            { db, currentCharName: db.characters[selected]?.name ?? '', userName: getUserName(db, selected) },
            formated,
            { type: state.instructType.get(), custom: state.instructCustom.get() },
        )
        md += '### Instruction\n'
        md += '```\n' + instructed.replaceAll('```', '\\`\\`\\`') + '\n```\n'
        session.stores.doingChat.set(false)
        session.dialog.alertMd(md)
        return
    }

    for (let i = 0; i < formated.length; i++) {
        const message = formated[i]
        if (!message) {
            continue
        }
        md += '### ' + (styledRole[message.role] ?? '🤔 Unknown role') + '\n'
        const modals = message.multimodals
        if (modals && modals.length > 0) {
            md += `> ${modals.length} non-text content(s) included\n`
        }
        if (message.thoughts && message.thoughts.length > 0) {
            md += `> ${message.thoughts.length} thought(s) included\n`
        }
        if (message.cachePoint) {
            md += `> Cache point\n`
        }
        md += '```\n' + message.content.replaceAll('```', '\\`\\`\\`') + '\n```\n'
    }
    session.stores.doingChat.set(false)
    session.dialog.alertMd(md)
}

// 원본: reference/src/lib/SideBars/DevTool.svelte:213-238 (Run)
async function run(session: Session, deps: DevToolActionDeps, notifyDatabaseChanged: (field?: string) => void): Promise<void> {
    const state = devToolLocalState(session.local)
    if (session.stores.doingChat.get()) {
        return
    }
    const db = deps.getDatabase()
    for (let i = 0; i < state.autopilot.length; i++) {
        const selected = session.stores.selectedCharID.get()
        let currentChar = db.characters[selected]
        let currentChat = currentChar.chats[currentChar.chatPage]
        currentChat.message.push({ role: 'user', data: state.autopilot[i] })
        currentChar.chats[currentChar.chatPage] = currentChat
        db.characters[selected] = currentChar
        notifyDatabaseChanged()
        if (session.stores.doingChat.get()) {
            return
        }
        currentChar.chats[currentChar.chatPage] = currentChat
        db.characters[selected] = currentChar
        session.stores.doingChat.set(false)
        await deps.sendChat(session, i)
        currentChar = db.characters[selected]
        currentChat = currentChar.chats[currentChar.chatPage]
    }
    session.stores.doingChat.set(false)
}

// 원본: reference/src/lib/SideBars/DevTool.svelte:184-211 (파일 가져오기)
async function importAutopilot(session: Session, deps: DevToolActionDeps): Promise<void> {
    const [selected] = await deps.getFiles(session).pickFiles(['txt', 'csv', 'json'])
    if (!selected) {
        return
    }
    const state = devToolLocalState(session.local)
    const file = new TextDecoder().decode(selected.data)
    if (selected.name.endsWith('.json')) {
        const parsed = JSON.parse(file)
        if (Array.isArray(parsed)) {
            state.autopilot.splice(0, state.autopilot.length, ...parsed.map((v) => String(v)))
        }
    }
    if (selected.name.endsWith('.csv')) {
        state.autopilot.splice(0, state.autopilot.length, ...file.split('\n').map((x) => {
            return x.replace(/\r/g, '')
                .replace(/\\n/g, '\n')
                .replace(/\\t/g, '\t')
                .replace(/\\r/g, '\r')
        }))
    }
    if (selected.name.endsWith('.txt')) {
        state.autopilot.splice(0, state.autopilot.length, ...file.split('\n'))
    }
}

// 원본: reference/src/lib/SideBars/DevTool.svelte:271-279 (Test Lore)
async function testLore(session: Session, deps: DevToolActionDeps): Promise<void> {
    const lorebookResult = await deps.loadLoreBookV3Prompt(session)
    const html = `
        ${lorebookResult.actives.map((v) => {
            return `## ${v.source}\n\n\`\`\`\n${v.prompt}\n\`\`\`\n`
        }).join('\n')}
        `.trim()
    session.dialog.alertMd(html)
}

// 원본: reference/src/lib/SideBars/DevTool.svelte:280-301 (Match Sources)
async function matchSources(session: Session, deps: DevToolActionDeps): Promise<void> {
    const lorebookResult = await deps.loadLoreBookV3Prompt(session)
    const html = `
        <table>
            <thead>
                <tr>
                    <th>Key</th>
                    <th>Source</th>
                </tr>
            </thead>
            <tbody>
                ${lorebookResult.matchLog.map((v) => {
                    return `<tr>
                        <td><pre>${v.activated.trim()}</pre></td>
                        <td><pre>${v.source.trim()}</pre></td>
                    </tr>`
                }).join('\n')}
            </tbody>
        </table>
        `.trim()
    session.dialog.alertMd(html)
}

// 원본: reference/src/lib/SideBars/DevTool.svelte:304-312 (Preview Module)
function previewModule(session: Session, deps: DevToolActionDeps): void {
    const modules = deps.getModules(session)
    const html = `
    ${modules.map((v) => {
        return `## ${v.name}\n\n\`\`\`\n${v.description}\n\`\`\`\n`
    }).join('\n')}
    `.trim()
    session.dialog.alertMd(html)
}

// 원본: reference/src/lib/SideBars/DevTool.svelte:314-316 (Request Log)
function requestLog(session: Session, deps: DevToolActionDeps): void {
    session.dialog.alertMd(getRequestLog(deps.getFetchLogs()))
}

export function registerDevToolActions(registry: ActionRegistry, deps: DevToolActionDeps): void {
    const A = DEV_TOOL_ACTION

    // 원본 119, 121행: scriptstate[key] 의 bind:value. DB 의 그 채팅을 고친다.
    registry.register<{ key: string }, string | number | null>({
        name: A.setScriptState,
        parseArgs: parseKeyArgs,
        parseInput: parseScriptValue,
        run({ session, args, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const selected = session.stores.selectedCharID.get()
            const char = db.characters[selected]
            const chat = char.chats[char.chatPage]
            if (!chat.scriptstate || !Object.hasOwn(chat.scriptstate, args.key)) {
                return
            }
            // 원본의 bind:value 는 숫자 칸을 비우면 null 을 넣는다(그래서 typeof null === 'object' 로 'Object' 가 그려진다).
            ;(chat.scriptstate as Record<string, string | number | boolean | null>)[args.key] = input
            notifyDatabaseChanged()
        },
    })

    // 원본 166행: autopilot[i] 의 bind:value. 지역 상태이다.
    registry.register<{ index: number }, string>({
        name: A.setAutopilot,
        touchesDatabase: false,
        parseArgs: parseIndexArgs,
        parseInput: parseText,
        run({ session, args, input }) {
            const autopilot = devToolLocalState(session.local).autopilot
            if (args.index >= autopilot.length) {
                return
            }
            autopilot[args.index] = input
        },
    })

    // 원본 244, 250, 258, 262행: 미리보기 방식의 bind:value. 지역 상태이다.
    registry.register<null, 'chat' | 'instruct'>({
        name: A.setPreviewMode,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: oneOf(['chat', 'instruct'] as const, '미리보기 방식'),
        run({ session, input }) {
            devToolLocalState(session.local).previewMode.set(input)
        },
    })
    registry.register<null, string>({
        name: A.setInstructType,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: oneOf(INSTRUCT_TYPES, '지시 템플릿'),
        run({ session, input }) {
            devToolLocalState(session.local).instructType.set(input)
        },
    })
    registry.register<null, string>({
        name: A.setInstructCustom,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            devToolLocalState(session.local).instructCustom.set(input)
        },
    })
    registry.register<null, 'yes' | 'no' | 'prompt'>({
        name: A.setPreviewJoin,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: oneOf(['yes', 'no', 'prompt'] as const, '합치는 방식'),
        run({ session, input }) {
            devToolLocalState(session.local).previewJoin.set(input)
        },
    })

    // 원본 170-182행: autopilot 지우기·더하기. 지역 상태이다.
    registry.register<null, null>({
        name: A.removeAutopilot,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            devToolLocalState(session.local).autopilot.pop()
        },
    })
    registry.register<null, null>({
        name: A.addAutopilot,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            devToolLocalState(session.local).autopilot.push('')
        },
    })

    // 원본 184-211행
    registry.register<null, null>({
        name: A.importAutopilot,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            await importAutopilot(session, deps)
        },
    })

    // 원본 213-238행: 메시지를 밀어 넣고 sendChat(i) 을 부른다. DB 를 고친다.
    registry.register<null, null>({
        name: A.run,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            await run(session, deps, notifyDatabaseChanged)
        },
    })

    // 원본 267행: preview(). sendChat 이 statics.messages 를 올리므로 DB 를 고친다.
    registry.register<null, null>({
        name: A.preview,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            await preview(session, deps)
        },
    })

    // 원본 271-301행
    registry.register<null, null>({
        name: A.testLore,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            await testLore(session, deps)
        },
    })
    registry.register<null, null>({
        name: A.matchSources,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            await matchSources(session, deps)
        },
    })

    // 원본 304-316행
    registry.register<null, null>({
        name: A.previewModule,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            previewModule(session, deps)
        },
    })
    registry.register<null, null>({
        name: A.requestLog,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            requestLog(session, deps)
        },
    })
}
