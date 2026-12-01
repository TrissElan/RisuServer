// sendChat 한 번의 처리 동안 단계들이 함께 쓰는 지역 변수 모음.
// 원본 reference/src/ts/process/index.svelte.ts 의 sendChat(99-2207)은 한 함수이고 지역 변수를 끝까지 함께 쓴다.
// 필드 이름은 원본 지역 변수 이름 그대로다. 원본과 줄 단위로 대조하기 위해서다.
import type { MessageGenerationInfo, MessagePresetInfo, OpenAIChat, Chat } from '../../../domain/chat'
import type { character, groupChat } from '../../../domain/character'
import type { PromptItem } from '../../../domain/prompt'
import type { requestDataResponse } from '../../contracts/llmRequest'
import type { LoreBookPromptActive, LoreBookPromptResult } from '../../contracts/lorebook'
import type { ChatTokenizer } from '../../contracts/tokenizer'
import type { SendChatArg } from '../../contracts/chat'

// 원본: reference/src/ts/process/index.svelte.ts:118-127
export interface StageTimings {
    stage1Start: number
    stage2Start: number
    stage3Start: number
    stage4Start: number
    stage1Duration: number
    stage2Duration: number
    stage3Duration: number
    stage4Duration: number
}

// 원본: reference/src/ts/process/index.svelte.ts:349-360
export interface Unformated {
    main: OpenAIChat[]
    jailbreak: OpenAIChat[]
    chats: OpenAIChat[]
    lorebook: OpenAIChat[]
    globalNote: OpenAIChat[]
    authorNote: OpenAIChat[]
    lastChat: OpenAIChat[]
    description: OpenAIChat[]
    postEverything: OpenAIChat[]
    personaPrompt: OpenAIChat[]
}

// 원본 sendChat 의 지역 변수 중 둘 이상의 구획에 걸쳐 쓰이는 것(99-2207 전체를 훑어 모았다).
// 어느 단계가 채우는지는 필드마다 적었다. "준비 단계가 채운다"고 적힌 필드는 그 단계가 끝나기 전에는 값이 없다
// (원본의 `let currentChar:character` 처럼 선언만 되어 있다).
export interface SendChatState {
    // ── 인자와 중단 ──
    // 원본: chatProcessIndex (99). 그룹 채팅이면 이번에 말할 캐릭터의 순번, 아니면 -1
    chatProcessIndex: number
    // 원본: arg (99-106)
    arg: SendChatArg
    // 원본: abortSignal (109)
    abortSignal: AbortSignal
    // 원본이 sendChat 을 다시 부르는 자리(그룹, 자동 이어 쓰기, 다시 보내기)에 쓴다. 단계 파일이 sendChat.ts 를 가져오면 파일이 서로 물리므로
    // sendChat.ts 가 (index, arg) => sendChat(index, arg, deps) 로 채워 넣는다.
    sendChatAgain: (chatProcessIndex: number, arg: SendChatArg) => Promise<boolean>

    // ── 준비 단계(prepare)가 채운다 ──
    // 원본: selectedChar, selectedChat (113-114, 252-255). 시작은 -1
    selectedChar: number
    selectedChat: number
    // 원본: currentChar (115, 330·338). 이번 응답을 말할 캐릭터
    currentChar: character
    // 원본: generationInfo (116, 1533). 조립 단계가 채우고, throwError 가 읽는다.
    generationInfo: MessageGenerationInfo | undefined
    // 원본: stageTimings (118-127)
    stageTimings: StageTimings
    // 원본: isAborted (129). 원본에서 읽는 곳이 없다.
    isAborted: boolean
    // 원본: findCharCache (130). id 로 찾은 캐릭터를 이번 처리 동안 기억한다.
    findCharCache: { [key: string]: character }
    // 원본: nowChatroom (253). 선택된 캐릭터 방(캐릭터 또는 그룹)
    nowChatroom: character | groupChat
    // 원본: promptInfo (261-285). 메시지에 저장될 프롬프트 정보. 조립 단계가 promptText 를 더한다.
    promptInfo: MessagePresetInfo
    // 원본: tokenizer (342)
    tokenizer: ChatTokenizer
    // 원본: currentChat (343). 이후 단계에서 DB 의 채팅으로 다시 바뀌기도 한다.
    currentChat: Chat
    // 원본: maxContextTokens (345)
    maxContextTokens: number

    // ── 프롬프트 재료 단계(buildUnformated)가 채운다 ──
    // 원본: unformated (349-360)
    unformated: Unformated
    // 원본: promptTemplate (362-408). 없으면 undefined
    promptTemplate: PromptItem[] | undefined
    // 원본: usingPromptTemplate (363). 유틸리티 봇이 틀을 바꾸기 전, DB 에 틀이 있었는지
    usingPromptTemplate: boolean
    // 원본: baseDescriptionPrompt, beforeDescriptionPrompts, afterDescriptionPrompts (442-444, 483, 551, 555)
    baseDescriptionPrompt: OpenAIChat | null
    beforeDescriptionPrompts: OpenAIChat[]
    afterDescriptionPrompts: OpenAIChat[]
    // 원본: lorepmt (498)
    lorepmt: LoreBookPromptResult
    // 원본: injectionLorebooks, injectionLorePosSet (597-604). positionParser 가 읽는다.
    injectionLorebooks: LoreBookPromptActive[]
    injectionLorePosSet: Set<string>

    // ── 토큰 계산과 메시지 변환 단계(collectChats) ──
    // 원본: currentTokens (614-618)
    currentTokens: number
    // 원본: supaMemoryCardUsed (615, 812)
    supaMemoryCardUsed: boolean
    // 원본: hasCachePoint (647, 816)
    hasCachePoint: boolean
    // 원본: memories (1160, 1174)
    memories: OpenAIChat[]
    // 원본: biases (1156-1158)
    biases: [string, number][]

    // ── 조립 단계(assemble) ──
    // 원본: formated (1221)
    formated: OpenAIChat[]
    // 원본: promptBodyformatedForChatStore (1260)
    promptBodyformatedForChatStore: OpenAIChat[]
    // 원본: inputTokens, outputTokens (1501, 1526)
    inputTokens: number
    outputTokens: number
    // 원본: generationId (1530)
    generationId: string

    // ── 요청 단계(request)와 마무리 단계(finish) ──
    // 원본: req (1554). 마무리 단계가 req.special 을 읽는다.
    req: requestDataResponse | undefined
    // 원본: result, emoChanged, resendChat (1580-1582)
    result: string
    emoChanged: boolean
    resendChat: boolean
}

// 원본: reference/src/ts/process/index.svelte.ts:99-141 (인자를 받고 지역 변수를 선언하는 자리)
export function createSendChatState(
    chatProcessIndex: number,
    arg: SendChatArg,
    sendChatAgain: SendChatState['sendChatAgain'],
): SendChatState {
    // 원본: reference/src/ts/process/index.svelte.ts:109
    const abortSignal = arg.signal ?? (new AbortController()).signal
    // 준비 단계가 채우는 필드는 원본의 `let currentChar:character` 처럼 선언만 해 둔다.
    const unset = <T>() => undefined as unknown as T
    return {
        chatProcessIndex,
        arg,
        abortSignal,
        sendChatAgain,

        selectedChar: -1,
        selectedChat: -1,
        currentChar: unset<character>(),
        generationInfo: undefined,
        stageTimings: {
            stage1Start: 0,
            stage2Start: 0,
            stage3Start: 0,
            stage4Start: 0,
            stage1Duration: 0,
            stage2Duration: 0,
            stage3Duration: 0,
            stage4Duration: 0,
        },
        isAborted: false,
        findCharCache: {},
        nowChatroom: unset<character | groupChat>(),
        promptInfo: {},
        tokenizer: unset<ChatTokenizer>(),
        currentChat: unset<Chat>(),
        maxContextTokens: 0,

        unformated: {
            main: [],
            jailbreak: [],
            chats: [],
            lorebook: [],
            globalNote: [],
            authorNote: [],
            lastChat: [],
            description: [],
            postEverything: [],
            personaPrompt: [],
        },
        promptTemplate: undefined,
        usingPromptTemplate: false,
        baseDescriptionPrompt: null,
        beforeDescriptionPrompts: [],
        afterDescriptionPrompts: [],
        lorepmt: { actives: [], matchLog: [] },
        injectionLorebooks: [],
        injectionLorePosSet: new Set<string>(),

        currentTokens: 0,
        supaMemoryCardUsed: false,
        hasCachePoint: false,
        memories: [],
        biases: [],

        formated: [],
        promptBodyformatedForChatStore: [],
        inputTokens: 0,
        outputTokens: 0,
        generationId: '',

        req: undefined,
        result: '',
        emoChanged: false,
        resendChat: false,
    }
}
