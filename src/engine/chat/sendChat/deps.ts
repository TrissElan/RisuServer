// sendChat 이 바깥에서 받는 것 전부. 원본 reference/src/ts/process/index.svelte.ts 가 전역(DBState.db, svelte 스토어, alert, Date.now, Math.random, v4,
// 다른 process 파일의 함수, 브라우저 API)에서 읽고 쓰던 것을 한곳에 모았다.
// 다른 engine 폴더의 기능은 src/engine/contracts 의 함수 타입으로 받는다. 연결하는 쪽(src/app, src/main.ts)이 실제 구현을 묶어 넘긴다.
// 화면 갱신은 원본처럼 캐릭터의 reloadKeys 만 올린다. 그것을 화면 갱신으로 바꾸는 일은 app 이 한다(AGENTS.md 연결할 때 지킬 것).
import type { OpenAIChat } from '../../../domain/chat'
import type { Database } from '../../../domain/database'
import type { ClientInfo } from '../../../ports/clientInfo'
import type { Clock } from '../../../ports/clock'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type { RandomSource } from '../../../ports/random'
import type { Store } from '../../../ports/store'
import type { UserDialog } from '../../../ports/userDialog'
import type { LanguageTable } from '../../../shared/lang'
import type { RisuChatParser } from '../../contracts/cbs'
import type { ExtractMessageInlays } from '../../contracts/inlay'
import type { FindCharacterById } from '../../contracts/character'
import type { ChatImageGenerator } from '../../contracts/imagegen'
import type { InlayReadAsset } from '../../contracts/inlay'
import type { RunInlayScreen } from '../../contracts/inlayScreen'
import type { LoadLoreBookV3Prompt } from '../../contracts/lorebook'
import type { RunLuaEditTrigger } from '../../contracts/lua'
import type { HypaMemoryV3 } from '../../contracts/memory'
import type { GetGenerationModelString, GetModelFlags } from '../../contracts/model'
import type { GetModuleAssets, GetModuleToggles } from '../../contracts/modules'
import type { PluginChatHooks } from '../../contracts/plugin'
import type { ExampleMessage, ParseChatML } from '../../contracts/prompt'
import type { RequestChatData } from '../../contracts/llmRequest'
import type { ProcessScript, ProcessScriptFull } from '../../contracts/script'
import type { ScoredSimilarityIndexFactory, SimilarityIndexFactory } from '../../contracts/similarity'
import type { CreateChatTokenizer, TokenCounter, TokenEncoder } from '../../contracts/tokenizer'
import type { TriggerRunner } from '../../contracts/trigger'
import type { SayTTS } from '../../contracts/tts'
import type { Prereroller } from '../prereroll'

// 원본: reference/src/ts/stores.svelte.ts:29 (CharEmotion 스토어가 담는 값. 돌려준 객체와 그 안의 배열은 원본처럼 제자리에서 고쳐진다)
export type CharEmotionState = { [key: string]: [string, string, number][] }

// 원본의 svelte 스토어 자리. 이름은 원본 그대로이고 Store<T> 의 get·set 으로 쓴다(get(store) → store.get(), store.set(v) → store.set(v)).
export interface SendChatStores {
    // 원본: reference/src/ts/process/index.svelte.ts:92
    doingChat: Store<boolean>
    // 원본: reference/src/ts/process/index.svelte.ts:93 (0 준비, 1 프롬프트 재료, 2 기억, 3 요청, 4 마무리)
    chatProcessStage: Store<number>
    // 원본: reference/src/ts/stores.svelte.ts 의 selectedCharID. 원본 sendChat 은 쓰는 자리마다 get(selectedCharID) 로 다시 읽는다.
    selectedCharID: Store<number>
    // 원본: reference/src/ts/stores.svelte.ts:29 (CharEmotion)
    CharEmotion: Store<CharEmotionState>
    // 원본: reference/src/ts/process/index.svelte.ts:96 (모듈 전역 previewFormated. 개발 도구와 단축키가 sendChat 뒤에 읽는다)
    previewFormated: Store<OpenAIChat[]>
    // 원본: reference/src/ts/process/index.svelte.ts:97 (모듈 전역 previewBody)
    previewBody: Store<string>
}

// 원본: reference/src/ts/process/index.svelte.ts:1671-1680 (setTimeout, clearTimeout 으로 스트리밍 화면 갱신을 늦추는 자리)
// 원본의 requestAnimationFrame 은 서버에 없으므로 쓰지 않는다. 구현하는 쪽이 setTimeout 으로 만든다.
export interface SendChatTimers {
    setTimer(fn: () => void, ms: number): unknown
    clearTimer(handle: unknown): void
}

export interface SendChatDeps {
    // 원본: DBState.db. 원본처럼 제자리에서 읽고 고친다.
    db: Database
    stores: SendChatStores
    // 원본: alertError, alertToast
    dialog: UserDialog
    // 원본: language (src/lang). 원본과 같은 경로의 글을 쓴다.
    language: LanguageTable
    // 원본: Date.now()
    clock: Clock
    // 원본: uuid 의 v4()
    ids: IdGenerator
    // 원본: Math.random()
    random: RandomSource
    // 원본: 브라우저의 언어(소문자 변환에 쓰인다)
    clientInfo: ClientInfo
    // 원본: console.log
    logger: Logger
    timers: SendChatTimers
    // 원본: reference/src/ts/process/prereroll.ts 의 addRerolls (모듈 전역 상태는 이 객체 안에 있다)
    prereroller: Prereroller
    // 원본: pluginV2.chatOutput (reference/src/ts/process/index.svelte.ts:57-77). 모양은 src/engine/contracts/plugin.ts 의 PluginChatHooks.
    pluginChat: PluginChatHooks

    // 원본: findCharacterbyId (reference/src/ts/util.ts:242-254). 못 찾으면 이름이 'Unknown Character' 인 빈 캐릭터를 돌려준다.
    findCharacterbyId: FindCharacterById
    // 원본: risuChatParser (reference/src/ts/parser/parser.svelte.ts:1599). 지금 선택된 캐릭터·채팅을 읽는다.
    parseCbs: RisuChatParser
    // 원본: getUserName() (reference/src/ts/util.ts)
    getUserName(): string
    // 원본: getAuthorNoteDefaultText() (reference/src/ts/util.ts:362-375)
    getAuthorNoteDefaultText(): string
    // 원본: getPersonaPrompt() (reference/src/ts/util.ts:144-151)
    getPersonaPrompt(): string
    // 원본: getModuleToggles(), getModuleAssets()
    getModuleToggles: GetModuleToggles
    getModuleAssets: GetModuleAssets
    // 원본: getModelInfo(id).flags
    getModelInfo: GetModelFlags
    // 원본: getGenerationModelString(name?)
    getGenerationModelString: GetGenerationModelString
    // 원본: exampleMessage(char, userName), parseChatML(text)
    exampleMessage: ExampleMessage
    parseChatML: ParseChatML
    // 원본: loadLoreBookV3Prompt()
    loadLoreBookV3Prompt: LoadLoreBookV3Prompt
    // 원본: processScript, processScriptFull
    processScript: ProcessScript
    processScriptFull: ProcessScriptFull
    // 원본: runTrigger(char, mode, arg)
    runTrigger: TriggerRunner
    // 원본: runLuaEditTrigger(char, mode, content)
    runLuaEditTrigger: RunLuaEditTrigger

    // 원본: tokenize, tokenizeNum, new ChatTokenizer(...)
    tokenize: TokenCounter
    tokenizeNum: TokenEncoder
    createChatTokenizer: CreateChatTokenizer

    // 원본: requestChatData(arg, model, abortSignal)
    requestChatData: RequestChatData

    // 원본: hypaMemoryV3. supaMemory·hypaMemoryV2·hanuraiMemory 는 AGENTS.md 제외하는 기능이라 받지 않는다(memoryStage.ts 가 지원하지 않는 기능 오류로 끝낸다)
    hypaMemoryV3: HypaMemoryV3
    // 원본: new HypaProcesser() 뒤 addText (추가 정보 고르기). 감정 고르기는 점수가 붙는 아래 것을 쓴다.
    createSimilarityIndex: SimilarityIndexFactory
    createScoredSimilarityIndex: ScoredSimilarityIndexFactory

    // 원본: getInlayAsset(id), runInlayScreen(char, data)
    getInlayAsset: InlayReadAsset
    runInlayScreen: RunInlayScreen
    // 원본: reference/src/ts/process/index.svelte.ts:920-978 의 인레이 처리. getInlayAsset 은 이 함수에 넘기려고 받는다
    extractMessageInlays: ExtractMessageInlays
    // 원본: reference/src/ts/process/index.svelte.ts:1947-1961 (권한이 granted 이면 new Notification(title, {body})). 반드시 부른다.
    // 연결하는 쪽이 연결된 브라우저로 보내고, 없으면 버린다(AGENTS.md 연결할 때 지킬 것). 던진 오류는 원본처럼 삼킨다.
    showNotification: (title: string, body: string) => Promise<void>
    // 원본: readImage(path) (reference/src/ts/globalApi.svelte.ts:211-224)
    readImage(path: string): Promise<Uint8Array>
    // 원본: sayTTS(char, text), stableDiff(char, prompt)
    sayTTS: SayTTS
    stableDiff: ChatImageGenerator
    // 원본에는 없다. 원본이 reloadKeys 를 올려 화면을 갱신하던 자리에서 부른다(연결하는 쪽이 세션 관리자의 DB 바뀜 알림을 넘긴다)
    notifyDatabaseChanged: () => void
}
