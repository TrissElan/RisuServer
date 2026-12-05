// 채팅과 메시지의 저장 형식. OpenAIChat 은 메시지의 promptInfo.promptText 에 저장되므로 함께 둔다.
import type { SerializableHypaV2Data, SerializableHypaV3Data } from './memory'
import type { loreBook } from './lorebook'
import type { MessageIllustration } from './illustration'
import type { ChatUnifiedModelBinding } from './unifiedModel'

// 원본: reference/src/ts/storage/database.svelte.ts:28-28
export type StreamingDisplayOptimizationMode = 'off'|'balanced'|'strong'

// 원본: reference/src/ts/storage/database.svelte.ts:1831-1856
export interface Chat{
    message: Message[]
    note:string
    name:string
    localLore: loreBook[]
    sdData?:string
    supaMemoryData?:string
    hypaV2Data?:SerializableHypaV2Data
    lastMemory?:string
    suggestMessages?:string[]
    isStreaming?:boolean
    activeStreamingDisplayOptimizationMode?:StreamingDisplayOptimizationMode
    scriptstate?:{[key:string]:string|number|boolean}
    modules?:string[]
    id?:string
    bindedPersona?:string
    fmIndex?:number
    hypaV3Data?:SerializableHypaV3Data
    folderId?:string
    lastDate?:number
    bookmarks?: string[];
    bookmarkNames?: { [chatId: string]: string };
    useLocallySetGlobalVariables?: boolean
    GLGlobalVariables?: { [key: string]: string }
    onboardingDone?: boolean
    // 채팅방별 통합 모델·프롬프트 프리셋 바인딩(비어 있으면 전역 기본 설정 사용)
    unifiedModelBinding?: ChatUnifiedModelBinding
    bindedBotPreset?: string
    // 채팅방별 삽화 외형·복장 기억 메모(등장인물 이름 -> 외형 태그)
    illustrationChunks?: Record<string, string>
}

// 원본: reference/src/ts/storage/database.svelte.ts:1886-1891
export interface ChatFolder{
    id:string
    name?:string
    color?:string
    folded:boolean
}

// 원본: reference/src/ts/storage/database.svelte.ts:1893-1905
export interface Message{
    role: 'user'|'char'
    data: string
    // DB 에 별도 보존되는 생각의 사슬(편집 모드·AI 요청 본문에서는 제외하고 뇌 아이콘 창에서만 조회)
    thoughts?: string[]
    // 서버 내장 삽화(본문 data 와 분리해 저장하여 채팅 AI 요청·편집 모드에 섞이지 않도록 한다)
    illustrations?: MessageIllustration[]
    saying?: string
    chatId?:string
    time?: number
    generationInfo?: MessageGenerationInfo
    promptInfo?: MessagePresetInfo
    name?:string
    otherUser?:boolean
    disabled?:false|true|'allBefore'
    isComment?:boolean
}

// 원본: reference/src/ts/storage/database.svelte.ts:1907-1919
export interface MessageGenerationInfo{
    model?: string
    generationId?: string
    inputTokens?: number
    outputTokens?: number
    maxContext?: number
    stageTiming?: {
        stage1?: number
        stage2?: number
        stage3?: number
        stage4?: number
    }
}

// 원본: reference/src/ts/storage/database.svelte.ts:1921-1925
export interface MessagePresetInfo{
    promptName?: string,
    promptToggles?: {key: string, value: string}[],
    promptText?: OpenAIChat[],
}

// 원본: reference/src/ts/process/index.svelte.ts:37-47
export interface OpenAIChat{
    role: 'system'|'user'|'assistant'|'function'
    content: string
    memo?:string
    name?:string
    removable?:boolean
    attr?:string[]
    multimodals?: MultiModal[]
    thoughts?: string[]
    cachePoint?: boolean
}

// 원본: reference/src/ts/process/index.svelte.ts:80-85
export interface MultiModal{
    type:'image'|'video'|'audio'|'signature'
    base64:string,
    height?:number,
    width?:number
}
