// 채팅 화면의 사용 사례가 바깥에서 받는 것 전부.
// 원본 reference/src/lib/ChatScreens 의 컴포넌트들이 전역(DBState.db, svelte 스토어, alert, Date.now, uuid, 다른 처리 파일의 함수, 브라우저 API)에서 읽고 부르던 것을
// 한곳에 모았다. 세션 하나마다 하나씩 만든다. 선택된 캐릭터·채팅은 세션의 스토어(session.stores.selectedCharID)에서 읽는다.
// 다른 영역(engine)의 기능은 함수 타입으로 받는다. 실제 구현은 src/app/compose/chatUseCases.ts 가 묶어 넘긴다.
import type { character } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { Prereroller } from '../../engine/chat/prereroll'
import type { CbsConditions } from '../../engine/contracts/cbs'
import type { SendChat } from '../../engine/contracts/chat'
import type { RunLuaInteractionTrigger } from '../../engine/contracts/lua'
import type { RequestChatData } from '../../engine/contracts/llmRequest'
import type { ProcessScript } from '../../engine/contracts/script'
import type { IsExpTranslator, SetLLMCache, GetLLMCache, Translate } from '../../engine/contracts/translate'
import type { MultiCommandRunner, TriggerRunner } from '../../engine/contracts/trigger'
import type { SayTTS, StopTTS } from '../../engine/contracts/tts'
import type { ChatFileInput, PostFileResult } from '../../engine/inlay/chatFiles'
import type { Clock } from '../../ports/clock'
import type { HtmlDomWindow } from '../../ports/htmlDom'
import type { IdGenerator } from '../../ports/id'
import type { Logger } from '../../ports/logger'
import type { RandomSource } from '../../ports/random'
import type { LanguageTable } from '../../shared/lang'
import type { Session } from '../session/session'

export interface ChatUseCaseDeps {
    // 이 세션: 스토어(selectedCharID, doingChat, chatProcessStage 등), 지역 상태, 알림·입력창(원본 alert.ts), 화면 갱신
    session: Session
    // 원본: DBState.db. 백업을 되살리면 객체가 바뀌므로 쓸 때마다 읽는다.
    getDb(): Database
    // 원본: language (src/lang). 쓸 때마다 지금 언어를 읽는다.
    getLanguage(): LanguageTable
    // 원본: Date.now()
    clock: Clock
    // 원본: uuid 의 v4()
    ids: IdGenerator
    // 원본: Math.random()
    random: RandomSource
    // 원본: reference/src/ts/util.ts 의 sleep
    sleep(ms: number): Promise<void>
    logger: Logger

    // 원본: sendChat (reference/src/ts/process/index.svelte.ts:99). 조립이 넣는 sendChat 은 reloadKeys 를 올린 자리에서 DB 바뀜 알림을 부른다.
    sendChat: SendChat
    // 원본: reference/src/ts/process/prereroll.ts. sendChat 이 addRerolls 로 적는 것과 같은 객체여야 한다.
    prereroller: Prereroller
    // 원본: processScript (reference/src/ts/process/scripts.ts:350)
    processScript: ProcessScript
    // 원본: runTrigger (reference/src/ts/process/triggers.ts:1058)
    runTrigger: TriggerRunner
    // 원본: processMultiCommand (reference/src/ts/process/command.ts:11)
    processMultiCommand: MultiCommandRunner
    // 원본: runLuaInteractionTrigger (reference/src/ts/process/scriptings.ts:1521)
    runLuaInteractionTrigger: RunLuaInteractionTrigger
    // 원본: requestChatData (reference/src/ts/process/request/request.ts:205). 제안(suggestion)이 쓴다.
    requestChatData: RequestChatData
    // 원본: translate, isExpTranslator, getLLMCache, setLLMCache (reference/src/ts/translator/translator.ts)
    translate: Translate
    isExpTranslator: IsExpTranslator
    getLLMCache: GetLLMCache
    setLLMCache: SetLLMCache
    // 원본: ParseMarkdown (reference/src/ts/parser/parser.svelte.ts:740). 번역 캐시의 열쇠를 만들 때 쓴다.
    parseMarkdown(data: string, charArg: character | string | null, mode: 'pretranslate' | 'notrim', chatID: number, cbsConditions: CbsConditions): Promise<string>
    // 원본: sayTTS(null, text), stopTTS()
    sayTTS: SayTTS
    stopTTS: StopTTS
    // 원본: postChatFile (reference/src/ts/process/files/multisend.ts:196). 원본은 query 가 글이면 파일 고르기 창을 띄운다.
    // 서버는 창을 띄울 수 없으므로 브라우저가 고른 파일(picked)을 받는다. picked 가 null 이면 고르지 않은 것이다.
    postChatFile(query: string | ChatFileInput, picked: ChatFileInput[] | null): Promise<PostFileResult[] | null>
    // 원본: preLoadChat (reference/src/ts/process/coldstorage.svelte.ts)
    preLoadChat(characterIndex: number, chatIndex: number): Promise<void>
    // 원본: 전역 document (부분 수정이 렌더된 HTML 조각을 글로 바꿀 때 쓴다). 서버의 DOM 위에서 돈다.
    htmlWindow(): HtmlDomWindow
    // 원본: getUserName() (reference/src/ts/util.ts)
    getUserName(): string
    // 원본: sendSound 를 Audio 로 틀던 자리(DefaultChatScreen.svelte:327-328). 연결된 브라우저가 없거나 틀 수 없으면 던져도 된다(원본 .catch(() => {})).
    playSendSound(): Promise<void>
    // 모든 세션에 'DB 가 바뀌었다'고 알린다(세션 관리자의 notifyDatabaseChanged). 스트리밍 중간 결과와 오래 걸리는 처리 중간 변화가 화면에 나오는 길이다.
    notifyDatabaseChanged(): void
    // 저장 시점을 올린다(원본은 DBState 의 $state 가 알아챘다).
    markDatabaseChanged(): void
    // 서버 내장 삽화 자동 생성(응답 완료 후 백그라운드 실행, 선택).
    onAutoIllustrate?(charIndex: number, chatPage: number, messageIndex: number): Promise<void>
}
