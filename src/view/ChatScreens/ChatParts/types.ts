// 원본: reference/src/lib/ChatScreens/Chat.svelte 의 Props 인터페이스
import type { MessageGenerationInfo, StreamingDisplayOptimizationMode } from '../../../domain/chat'
import type { simpleCharacterArgument } from '../../../domain/simpleCharacter'
import type { ActRef } from '../../core'

export interface ChatProps {
    message?: string
    name?: string
    largePortrait?: boolean
    isLastMemory: boolean
    img?: string
    idx?: number
    messageGenerationInfo?: MessageGenerationInfo | null
    rerollIcon?: boolean | 'dynamic'
    role?: string | null
    totalLength?: number
    // 오른쪽 화살표: 다음 응답 후보로 간다(새 응답을 만들지 않는다)
    onReroll?: ActRef
    // 재생성 단추: 새 응답을 만든다. 주지 않으면 재생성 단추를 그리지 않는다(첫 메시지 등)
    onRegenerate?: ActRef
    // 왼쪽 화살표: 앞 응답 후보로 간다
    unReroll?: ActRef
    character?: simpleCharacterArgument | string | null
    firstMessage?: boolean
    altGreeting?: boolean
    currentPage?: number
    totalPages?: number
    isComment?: boolean
    disabled?: boolean | 'allBefore'
    isOptimizedStreamingMessage?: boolean
    streamingOptimizationMode?: StreamingDisplayOptimizationMode
    rawStreamingText?: string
}

// 원본: ChatBody.svelte 의 Props 인터페이스.
export interface ChatBodyProps {
    character?: simpleCharacterArgument | string | null
    firstMessage?: boolean
    idx?: number
    msgDisplay?: string
    name?: string
    role: string | null
    translated: boolean
    translating: boolean
    retranslate: boolean
    renderRevision?: number
    bodyRoot?: unknown
    modelShortName: string
    renderRawStreaming?: boolean
    rawStreamingText?: string
}

// Chat.svelte 의 화면 상태(스크립트 $state 변수에서 서버가 읽는 것)
export interface ChatState {
    statusMessage: string
    translated: boolean
    translating: boolean
    editMode: boolean
    editTranslationMode: boolean
    translationViewControlsDisabled: boolean
    originalEditControlDisabled: boolean
    translationEditControlDisabled: boolean
    isBookmarked: boolean
    blankMessage: boolean
    isOptimizedStreamingMessage: boolean
    renderRawStreaming: boolean
    msgDisplay: string
}
