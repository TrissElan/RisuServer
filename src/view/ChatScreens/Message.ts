// 원본: reference/src/lib/ChatScreens/Message.svelte
// Message.svelte 는 TODO stub 이다(33줄, 실제 출력 없음). 이 파일도 같은 빈 출력을 돌려준다.
import { EMPTY } from '../core'
import type { Component, Html } from '../core'

export interface MessageProps {
    characterIcon: string
    characterName: string
    characterIconType: 'normal' | 'portrait'
    onCopy: () => void
    onBookmark: () => void
    onRegenerate: () => void
    onDegenerate: () => void
    onRemove: () => void
    onDisableButtonClick: () => void
    onCutButtonClick: () => void
    pagesString: string
    isTranslation: boolean
    isBookmarked: boolean
    isComment: boolean
    isDisabled: boolean
    message: string
}

// 원본: Message.svelte:34 (<!-- TODO -->). 출력이 없다.
export const Message: Component<MessageProps> = async (_props, _ctx): Promise<Html> => {
    return EMPTY
}
