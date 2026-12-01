// 페이지 수 설정 보정.

// 원본: reference/src/ts/chatLoadPages.ts:1-1
export const DEFAULT_CHAT_LOAD_INITIAL_PAGES = 30
// 원본: reference/src/ts/chatLoadPages.ts:2-2
export const DEFAULT_CHAT_LOAD_ADDITIONAL_PAGES = 15

// 원본: reference/src/ts/chatLoadPages.ts:4-15
export function normalizeChatLoadPages(value: unknown, fallback: number): number {
    const fallbackValue = Number.isFinite(fallback) && fallback >= 1
        ? Math.floor(fallback)
        : 1
    const numberValue = typeof value === 'number' ? value : Number(value)

    if (!Number.isFinite(numberValue) || numberValue < 1) {
        return fallbackValue
    }

    return Math.floor(numberValue)
}

// 원본: reference/src/ts/chatLoadPages.ts:17-19
export function getInitialChatLoadPages(db: { chatLoadInitialPages?: number }): number {
    return normalizeChatLoadPages(db.chatLoadInitialPages, DEFAULT_CHAT_LOAD_INITIAL_PAGES)
}

// 원본: reference/src/ts/chatLoadPages.ts:21-23
export function getAdditionalChatLoadPages(db: { chatLoadAdditionalPages?: number }): number {
    return normalizeChatLoadPages(db.chatLoadAdditionalPages, DEFAULT_CHAT_LOAD_ADDITIONAL_PAGES)
}
