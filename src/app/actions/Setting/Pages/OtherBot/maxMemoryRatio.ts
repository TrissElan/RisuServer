// HypaV3 설정 칸의 '최대 기억 비율'(원본 reference/src/lib/Setting/Pages/OtherBotSettings.svelte 의 getMaxMemoryRatio)을 센다.
import type { character, groupChat } from '../../../../../domain/character'
import type { Database } from '../../../../../domain/database'
import type { AccurateTokenCounter, TokenCounter } from '../../../../../engine/contracts/tokenizer'
import { tokenizePreset } from '../../../../../engine/prompt/presetTokens'
import { getCharToken } from '../../../../../engine/tokenizer/characterTokens'

export interface MaxMemoryRatioCounters {
    // 원본 tokenizer.ts 의 tokenize
    tokenize: TokenCounter
    // 원본 tokenizer.ts 의 tokenizeAccurate
    tokenizeAccurate: AccurateTokenCounter
}

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:77-93
// 원본은 DBState.db 와 $selectedCharID 를 직접 읽었다. 같은 값을 인자로 받는다. 오류(고른 캐릭터가 없을 때의 TypeError 등)는 원본처럼 던진다.
export async function computeMaxMemoryRatio(db: Database, char: character | groupChat, counters: MaxMemoryRatioCounters): Promise<number> {
    const promptTemplateToken = await tokenizePreset(counters.tokenizeAccurate, db.promptTemplate as never)
    const charToken = await getCharToken(counters.tokenize, char)
    const maxLoreToken = (char as character).loreSettings?.tokenBudget ?? db.loreBookToken
    const maxResponse = db.maxResponse
    const requiredToken = promptTemplateToken + charToken.persistant + Math.min(charToken.dynamic, maxLoreToken) + maxResponse * 3
    const maxContext = db.maxContext

    if (maxContext === 0) {
        return 0
    }

    const maxMemoryRatio = Math.max((maxContext - requiredToken) / maxContext, 0)

    return parseFloat(maxMemoryRatio.toFixed(2))
}
