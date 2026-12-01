import { declareAiApi } from './aiApi'
import { declareChatApi } from './chatApi'
import { declareCharacterApi } from './characterApi'
import { declareImageApi } from './imageApi'
import { declareLoreApi } from './loreApi'
import { declareNetworkApi } from './networkApi'
import { declareUiApi } from './uiApi'
import { declareUtilApi } from './utilApi'
import type { LuaApiScope, LuaDeclare } from './scope'

// 원본: reference/src/ts/process/scriptings.ts:111-1091 (declareAPI 들)
export function declareLuaApis(declare: LuaDeclare, scope: LuaApiScope): void {
    declareChatApi(declare, scope)
    declareUiApi(declare, scope)
    declareUtilApi(declare, scope)
    declareAiApi(declare, scope)
    declareNetworkApi(declare, scope)
    declareImageApi(declare, scope)
    declareCharacterApi(declare, scope)
    declareLoreApi(declare, scope)
}
