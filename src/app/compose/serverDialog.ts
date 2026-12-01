// 서버가 스스로 하는 일(시작할 때 DB 읽기, 저장 반복, 플러그인 적재)이 사용자에게 알리고 묻는 자리.
// 서버에는 "지금 화면"이 없으므로 가장 최근에 쓰인 세션(브라우저)의 알림창으로 보낸다. 세션이 하나도 없으면 알림은 기록에 남기고,
// 답이 필요한 물음은 던진다(답할 사람이 없다).
import type { Logger } from '../../ports/logger'
import type { UserDialog } from '../../ports/userDialog'
import type { Session } from '../session/session'

// 가장 최근에 쓰인 세션. 같으면 먼저 만들어진 것.
export function pickActiveSession(sessions: readonly Session[]): Session | undefined {
    let best: Session | undefined
    for (const session of sessions) {
        if (!best || session.lastUsed() > best.lastUsed()) {
            best = session
        }
    }
    return best
}

export class NoActiveSessionError extends Error {
    constructor(method: string) {
        super(`답할 브라우저가 없어 ${method} 를 할 수 없다`)
        this.name = 'NoActiveSessionError'
    }
}

export function createServerDialog(deps: { getSessions: () => readonly Session[], logger: Logger }): UserDialog {
    const active = () => pickActiveSession(deps.getSessions())
    const ask = <T>(method: string, fn: (dialog: UserDialog) => T): T => {
        const session = active()
        if (!session) {
            throw new NoActiveSessionError(method)
        }
        return fn(session.dialog)
    }
    const tell = (method: string, args: unknown[], fn: (dialog: UserDialog) => void) => {
        const session = active()
        if (!session) {
            deps.logger.warn(`[알림 ${method}]`, ...args)
            return
        }
        fn(session.dialog)
    }
    const text = (value: unknown) => value instanceof Error ? value.message : String(value)

    return {
        setAlert: (data) => tell('setAlert', [data.msg], (d) => d.setAlert(data)),
        alertError: (msg) => {
            const session = active()
            if (!session) {
                deps.logger.error('[오류]', text(msg))
                return
            }
            session.dialog.alertError(msg)
        },
        waitAlert: () => ask('waitAlert', (d) => d.waitAlert()),
        alertNormal: (msg) => tell('alertNormal', [msg], (d) => d.alertNormal(msg)),
        alertNormalWait: (msg) => ask('alertNormalWait', (d) => d.alertNormalWait(msg)),
        alertAddCharacter: () => ask('alertAddCharacter', (d) => d.alertAddCharacter()),
        alertChatOptions: () => ask('alertChatOptions', (d) => d.alertChatOptions()),
        alertSelect: (msg, display) => ask('alertSelect', (d) => d.alertSelect(msg, display)),
        alertErrorWait: (msg) => ask('alertErrorWait', (d) => d.alertErrorWait(msg)),
        alertMd: (msg) => tell('alertMd', [msg], (d) => d.alertMd(msg)),
        doingAlert: () => active()?.dialog.doingAlert() ?? false,
        alertToast: (msg) => tell('alertToast', [msg], (d) => d.alertToast(msg)),
        alertWait: (msg) => tell('alertWait', [msg], (d) => d.alertWait(msg)),
        alertClear: () => tell('alertClear', [], (d) => d.alertClear()),
        alertSelectChar: () => ask('alertSelectChar', (d) => d.alertSelectChar()),
        alertConfirm: (msg) => ask('alertConfirm', (d) => d.alertConfirm(msg)),
        alertPluginConfirm: (msg) => ask('alertPluginConfirm', (d) => d.alertPluginConfirm(msg)),
        alertCardExport: (type) => ask('alertCardExport', (d) => d.alertCardExport(type)),
        alertTOS: () => ask('alertTOS', (d) => d.alertTOS()),
        alertInput: (msg, datalist, defaultValue) => ask('alertInput', (d) => d.alertInput(msg, datalist, defaultValue)),
        alertModuleSelect: () => ask('alertModuleSelect', (d) => d.alertModuleSelect()),
        alertRequestData: (info) => tell('alertRequestData', [], (d) => d.alertRequestData(info)),
        showHypaV2Alert: () => tell('showHypaV2Alert', [], (d) => d.showHypaV2Alert()),
        alertRequestLogs: () => tell('alertRequestLogs', [], (d) => d.alertRequestLogs()),
    }
}
