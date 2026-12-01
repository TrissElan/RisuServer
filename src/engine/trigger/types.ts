// 트리거 처리가 바깥에서 받는 값과 함수의 타입.
import type { Chat, OpenAIChat } from '../../domain/chat'
import type { character } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { RisuModule } from '../../domain/module'
import type { ClientInfo } from '../../ports/clientInfo'
import type { Logger } from '../../ports/logger'
import type { RandomSource } from '../../ports/random'
import type { ScreenRefresh } from '../../ports/screenRefresh'
import type { UserDialog } from '../../ports/userDialog'
import type { RisuChatParser } from '../contracts/cbs'
import type { ImageGenerator } from '../contracts/imagegen'
import type { InlayWriteFromSource } from '../contracts/inlay'
import type { RequestChatData } from '../contracts/llmRequest'
import type { RunLuaScript } from '../contracts/lua'
import type { SimilarityIndexFactory } from '../contracts/similarity'
import type { TokenCounter } from '../contracts/tokenizer'

// 원본: getDatabase()/DBState.db 중 이 폴더가 읽고 쓰는 필드. 원본처럼 이 객체를 제자리에서 고친다.
export type TriggerDatabase = Pick<Database, 'characters'|'personas'|'selectedPersona'|'personaPrompt'|'templateDefaultVariables'>

// 원본: reference/src/ts/stores.svelte.ts:28-28 (CurrentTriggerIdStore).
// CBS 의 {{trigger_id}} 도 같은 저장소를 읽는다(reference/src/ts/cbs.ts:186-190).
export interface TriggerIdStore {
    get(): string | null
    set(id: string | null): void
}

// 원본: reference/src/ts/process/tts.ts:80 (sayTTS)
export type TriggerSpeaker = (char: character, text: string) => Promise<void>

// 원본: reference/src/ts/process/index.svelte.ts:99 (sendChat(-1))
export type TriggerChatSender = (chatProcessIndex: number) => Promise<unknown>

// 원본: reference/src/ts/process/lorebook.svelte.ts (loadLoreBookV3Prompt). 돌려받은 객체 전체를 JSON.stringify 한다.
export type TriggerLorebookTester = () => Promise<{ actives: { prompt: string }[] }>

// 한 번의 처리에 쓰이는 바깥 것 전부
export interface TriggerContext {
    // 원본: getDatabase() (reference/src/ts/storage/database.svelte.ts:735-744)
    db: TriggerDatabase
    // 원본: get(selectedCharID). 원본처럼 쓰는 자리마다 다시 읽는다.
    getSelectedCharIndex(): number
    // 원본: reference/src/ts/process/modules.ts 의 getModules(). 항목이 비어 있을 수 있다.
    getModules(): (RisuModule | null | undefined)[]
    // 원본: risuChatParser
    parseCbs: RisuChatParser
    // 원본: tokenize (reference/src/ts/tokenizer.ts:394-397)
    tokenize: TokenCounter
    // 원본: reference/src/ts/parser/chatML.ts (parseChatML). 연결하는 쪽이 CBS 해석기를 묶어 넘긴다.
    parseChatML(text: string): OpenAIChat[] | null
    // 원본: reference/src/ts/process/infunctions.ts:143-160 (calcString). 연결하는 쪽이 그 채팅의 변수 읽기를 묶어 넘긴다.
    calcString(text: string): number
    // 원본: requestChatData (reference/src/ts/process/triggers.ts:1491, 1918)
    requestChatData: RequestChatData
    // 원본: generateAIImage(value, char, neg, 'inlay') (reference/src/ts/process/triggers.ts:1546, 1884). 실패 시 false 나 '' 를 준다.
    generateAIImage: ImageGenerator
    // 원본: writeInlayImage(imgHTML) (reference/src/ts/process/triggers.ts:1553, 1891; inlays.ts:83-125). 인레이 id 를 돌려준다.
    // 그릴 수 없는 그림이면 reject 한다(AGENTS.md '고치는 원본 결함'). 트리거는 이 오류를 잡지 않는다.
    writeInlayImage: InlayWriteFromSource
    // 원본: new HypaProcesser() + addText
    createSimilarityIndex: SimilarityIndexFactory
    // 원본: runScripted (reference/src/ts/process/scriptings.ts:53-63, 반환 1225-1227)
    runLua: RunLuaScript
    // 원본: sayTTS (command.ts)
    speak: TriggerSpeaker
    // 원본: sendChat (command.ts)
    sendChat: TriggerChatSender
    // 원본: loadLoreBookV3Prompt (command.ts)
    loadLorebookPrompt: TriggerLorebookTester
    // 원본: alertNormal, alertError, alertMd, alertInput, alertSelect
    dialog: UserDialog
    // 원본: ReloadGUIPointer, ReloadChatPointer
    screen: ScreenRefresh
    // 원본: CurrentTriggerIdStore
    triggerId: TriggerIdStore
    // 원본: setDatabase(db) (command.ts). 같은 db 를 이미 고친 뒤 다시 넣는 호출. 연결하는 쪽은 저장 시점 표시만 한다.
    commitDatabase(): void
    // 원본: Math.random() 자리
    random: RandomSource
    // 원본: 브라우저의 값
    clientInfo: ClientInfo
    // 원본: console.log 자리
    logger: Logger
    // 원본: reference/src/ts/util.ts:40-42 (sleep)
    sleep(ms: number): Promise<void>
}
