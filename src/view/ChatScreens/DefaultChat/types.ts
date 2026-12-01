import type { character, groupChat } from '../../../domain/character'
import type { Message } from '../../../domain/chat'
import type { MenuDef } from '../../../domain/pluginUi'
import type { simpleCharacterArgument } from '../../../domain/simpleCharacter'
import type { ActRef, Component, Html, ViewContext } from '../../core'

export interface ChatsViewProps {
    messages: Message[]
    loadPages: number
    onReroll: ActRef
    onRegenerate?: ActRef
    unReroll: ActRef
    currentCharacter: character | groupChat
    currentUsername: string
    userIcon: string | undefined
    userIconPortrait: boolean | undefined
    hasNewUnreadMessage: ActRef
}

export interface FirstMessageChatProps {
    character: simpleCharacterArgument | null
    name: string
    message: string
    role: 'char'
    img: string | null
    idx: -1
    altGreeting: boolean
    largePortrait: boolean | undefined
    firstMessage: true
    onReroll: ActRef
    unReroll: ActRef
    isLastMemory: false
    currentPage: number
    totalPages: number
}

export interface DefaultChatScreenProps {
    openModuleList?: ActRef
    openChatList?: ActRef
    customStyle?: string
    // 아직 옮겨지지 않은 자식과 시험 대역을 끼우는 자리(서버만 쓰는 prop).
    chats?: (props: ChatsViewProps, ctx: ViewContext) => Promise<Html>
    firstMessageChat?: (props: FirstMessageChatProps, ctx: ViewContext) => Promise<Html>
    pluginIcon?: (menu: MenuDef, ctx: ViewContext) => Promise<Html>
    playgroundMenu?: Component
}
