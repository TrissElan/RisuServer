// 토큰 수, CBS, 해시 API.
import { hasher } from '../../../shared/crypto'
import type { LuaApiScope, LuaDeclare } from './scope'

// 원본: reference/src/ts/process/scriptings.ts:249-254,283-285,497-499
export function declareUtilApi(declare: LuaDeclare, scope: LuaApiScope): void {
    const { state, keys } = scope

    declare('getTokens', async (id: string, value: string) => {
        if (!keys.safe.has(id)) {
            return
        }
        return await state.env!.tokenize(value)
    })

    // 첫 인자가 값이다. 대상은 arg.char 가 아니라 선택된 캐릭터다.
    declare('cbs', (value: string) => {
        const env = state.env!
        return env.parseCbs(value, { chara: env.db.characters[env.selectedCharID] })
    })

    declare('hash', async (id: string, value: string) => {
        return await hasher(new TextEncoder().encode(value))
    })
}
