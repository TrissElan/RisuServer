// 알림, 묻는 창, 대기, 로그, 화면 갱신 API.
import type { LuaApiScope, LuaDeclare } from './scope'

// 원본: reference/src/ts/process/scriptings.ts:137-166,272-281,313-332
export function declareUiApi(declare: LuaDeclare, scope: LuaApiScope): void {
    const { state, keys, deps } = scope
    const safe = (id: string) => keys.safe.has(id)

    declare('alertError', (id: string, value: string) => {
        if (!safe(id)) {
            return
        }
        state.env!.dialog.alertError(value)
    })
    declare('alertNormal', (id: string, value: string) => {
        if (!safe(id)) {
            return
        }
        state.env!.dialog.alertNormal(value)
    })
    declare('alertInput', (id: string, value: string, defaultValue?: string) => {
        if (!safe(id)) {
            return
        }
        return state.env!.dialog.alertInput(value, undefined, defaultValue)
    })
    declare('alertSelect', (id: string, value: string[]) => {
        if (!safe(id)) {
            return
        }
        return state.env!.dialog.alertSelect(value)
    })
    declare('alertConfirm', (id: string, value: string) => {
        if (!safe(id)) {
            return
        }
        return state.env!.dialog.alertConfirm(value).then(res => res ? true : false)
    })

    // 원본: 272-281 (safe 키가 아니면 undefined, 맞으면 기다린 뒤 true 로 끝난다. 기다리기는 deps.sleep. shared/async.ts 의 sleep 은 undefined 로 끝나므로 쓰지 않는다)
    declare('sleep', (id: string, time: number) => {
        if (!safe(id)) {
            return
        }
        return deps.sleep(time).then(() => true)
    })

    // 첫 인자가 id 가 아니다
    declare('logMain', (value: string) => {
        deps.logger.info(JSON.parse(value))
    })

    declare('reloadDisplay', (id: string) => {
        if (!safe(id)) {
            return
        }
        state.env!.screen.reloadGui()
    })

    declare('reloadChat', (id: string, index: number) => {
        if (!safe(id)) {
            return
        }
        state.env!.screen.reloadChatAt(index)
    })
}
