// 다른 형식 로어북을 이 앱의 로어북 항목으로 바꾼다.
import type { loreBook } from '../../domain/lorebook'

// 원본: reference/src/ts/process/lorebook.svelte.ts:709-730
export interface CCLorebook {
    key: string[]
    comment: string
    content: string
    order: number
    constant: boolean,
    name: string,
    keywords: string[],
    priority: number
    entry: string
    secondary_keys: string[]
    selective: boolean
    forceActivation: boolean
    keys: string[]
    displayName: string
    text: string
    contextConfig?: {
        budgetPriority: number
        prefix: string
        suffix: string
    }
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:732-750
export function convertExternalLorebook(entries: { [key: string]: CCLorebook }) {
    const lore: loreBook[] = []
    for (const key in entries) {
        const currentLore = entries[key]
        lore.push({
            key: currentLore.key ? currentLore.key.join(', ') :
                currentLore.keys ? currentLore.keys.join(', ') :
                currentLore.keywords ? currentLore.keywords.join(', ') : '',
            insertorder: currentLore.order ?? currentLore.priority ?? currentLore?.contextConfig?.budgetPriority ?? 0,
            comment: currentLore.comment || currentLore.name || currentLore.displayName || '',
            content: currentLore.content || currentLore.entry || currentLore.text || '',
            mode: "normal",
            alwaysActive: currentLore.constant ?? currentLore.forceActivation ?? false,
            secondkey: currentLore.secondary_keys ? currentLore.secondary_keys.join(', ') : "",
            selective: currentLore.selective ?? false,
        })
    }
    return lore
}
