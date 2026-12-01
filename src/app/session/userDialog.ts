// 세션 하나의 UserDialog 구현. 원본 alert.ts 의 함수 전부를 세션의 alertStore 위에 옮겼다.
//
// 원본이 답을 기다리는 방식: alertStore 의 type 이 'none' 이 될 때까지 10밀리초(alertModuleSelect 는 20밀리초)마다 확인한다.
// 서버판은 alertStore 의 type 이 'none' 이 된 순간 기다리는 호출을 시작한 순서대로 하나씩 깨워 같은 확인을 시킨다(기다리는 시간이 없다).
// 확인하는 식과 확인 뒤에 msg 를 읽는 순서는 원본 그대로이다. 깨우는 사이에는 인자로 받은 yieldTurn 으로 다른 일이 돌 차례를 준다.
// 브라우저가 연결돼 있지 않아도 기다림은 유지된다(기다림은 세션의 스토어만 본다).
//
// 겹친 알림의 동작(원본 alert.ts 를 읽은 것)
// 1. alertStore 는 칸이 하나이다. 어떤 알림이든 set 하면 지금 보이던 알림을 덮어쓴다. 덮어쓰인 알림의 기다림은 끝나지 않고 계속 기다린다.
// 2. 기다리는 함수(alertConfirm, alertInput, alertSelect, alertNormalWait 등)는 type 이 'none' 이 되는 것을 본 순간 끝난다.
//    그래서 알림 A 가 떠 있는 중에 알림 B 를 띄우면 화면에는 B 만 보이고, 사용자가 B 에 답하면(화면이 {type:'none', msg:답} 을 넣는다) A 와 B 의 기다림이 모두 끝난다.
//    둘 다 그때 alertStore 의 msg 를 읽으므로 A 의 호출자도 B 에 한 답을 받는다(예: A 가 alertConfirm 이면 B 에 한 'yes' 로 참을 받는다).
// 3. 기다림이 끝나는 순서는 기다리기 시작한 순서이다. 앞선 호출자가 끝난 뒤 곧바로 새 알림을 띄우면(type 이 'none' 이 아니게 되면)
//    아직 확인하지 않은 뒤 호출자는 'none' 이 아니라고 보고 계속 기다린다. 그 호출자는 새 알림의 답을 받는다.
// 4. toast·wait·none 은 doingAlert() 가 거짓이다. toast 나 wait 를 띄우면 떠 있던 묻는 창도 덮어쓰이고, 그 기다림은 계속된다(2번과 같다).
// 5. alertClear() 는 {type:'none', msg:''} 을 넣는다. 기다리는 호출자는 모두 끝나고 빈 글(alertConfirm 은 거짓, alertCardExport 는 JSON.parse('') 오류)을 받는다.
import type { Database } from '../../domain/database'
import type { BlobStore } from '../../ports/blobStore'
import type { Clock } from '../../ports/clock'
import type { Logger } from '../../ports/logger'
import type { Store } from '../../ports/store'
import type { AlertGenerationInfoStoreData, UserDialog, alertData } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import type { SessionStore } from './store'

export interface SessionUserDialogDeps {
    alertStore: SessionStore<alertData>
    alertGenerationInfoStore: Store<AlertGenerationInfoStoreData | null>
    // 원본 getDatabase()
    getDatabase: () => Pick<Database, 'usePlainFetch'>
    // 원본의 모듈 전역 language(지금 고른 언어의 표)
    getLanguage: () => LanguageTable
    // 원본의 브라우저 localStorage('tos4', 'tos2') 자리
    blobStore: BlobStore
    clock: Clock
    logger: Logger
    // 다른 일이 돌 차례를 한 번 준다(Node 에서는 setImmediate 로 만든다). 기다리는 호출을 하나씩 깨우는 사이에 부른다.
    yieldTurn: () => Promise<void>
    // 'wait'·'progress'·'none' 이 아닌 새 알림을 띄우기 직전에 부른다(같은 종류여도 부른다). 세션이 알림 번호를 올린다.
    onAlertOpened: () => void
}

// 원본 localStorage 의 키는 이 이름 앞에 붙여 BlobStore 에 둔다.
const LOCAL_STORAGE_PREFIX = 'localStorage/'

// 원본: reference/src/ts/alert.ts:253 (new Date('2026-05-15'))
export const TOS2_GRACE_END = new Date('2026-05-15').getTime()

// 답을 기다리는 호출의 수를 더 알려 준다(세션을 치울지 정하는 데 쓴다).
export interface SessionUserDialog extends UserDialog {
    pendingWaits(): number
}

// 원본: reference/src/ts/alert.ts:23-312
export function createSessionUserDialog(deps: SessionUserDialogDeps): SessionUserDialog {
    const { alertStore, alertGenerationInfoStore, blobStore } = deps

    const text = new TextDecoder()
    const encoder = new TextEncoder()

    const readLocal = async (key: string): Promise<string | null> => {
        const data = await blobStore.get(LOCAL_STORAGE_PREFIX + key)
        return data === null ? null : text.decode(data)
    }
    // 약관 동의 기억('tos4', 'tos2')은 만들어질 때 미리 읽어 둔다. 원본의 localStorage.getItem 은 동기라서, 값이 준비돼 있으면 alertTOS 가 기다리지 않고 바로 비교해 alertStore 를 고친다.
    // 준비 전에 쓴 값은 미리 읽은 값보다 새것이다(written 이 이긴다).
    const written: Record<string, string> = {}
    const tos: { value: { tos4: string | null, tos2: string | null } | null } = { value: null }
    const preloadTos = Promise.all([readLocal('tos4'), readLocal('tos2')]).then(([tos4, tos2]) => {
        tos.value = { tos4: written.tos4 ?? tos4, tos2: written.tos2 ?? tos2 }
    }, () => {
        // 읽기가 실패하면 준비되지 않은 채로 둔다. alertTOS 가 직접 읽어 같은 오류를 받는다.
    })
    const writeLocal = (key: string, value: string) => {
        written[key] = value
        if (tos.value && (key === 'tos4' || key === 'tos2')) {
            tos.value[key] = value
        }
        return blobStore.set(LOCAL_STORAGE_PREFIX + key, encoder.encode(value))
    }
    // 값이 준비되기 전에만 쓴다: 준비를 기다린 뒤 읽는다(준비가 실패했으면 직접 읽는다).
    const readTosSlow = async (key: 'tos4' | 'tos2'): Promise<string | null> => {
        await preloadTos
        return tos.value ? tos.value[key] : readLocal(key)
    }

    let waiting = 0

    // 기다리는 호출들이 각자 '다음에 확인할 때'를 기다리는 자리(원본의 sleep(10) 자리). 기다리기 시작한 순서로 들어 있다.
    const sleepers: Array<() => void> = []
    let dispatching = false
    let again = false

    // alertStore 의 type 이 'none' 이 되면 기다리는 호출을 시작한 순서대로 하나씩 깨운다.
    // 원본은 호출마다 따로 도는 타이머가 확인했으므로 한 호출이 깬 뒤 이어지는 일(새 알림 띄우기 등)이 끝난 다음에야 다음 호출이 확인했다.
    // 그 순서를 지키려고 한 호출을 깨운 뒤 yieldTurn 으로 다른 일이 돌 차례를 준 다음에 다음 호출을 깨운다.
    // 깨어난 호출은 원본처럼 그 순간의 type 을 다시 확인하고, 'none' 이 아니면 계속 기다린다.
    async function dispatch() {
        if (dispatching) {
            again = true
            return
        }
        dispatching = true
        try {
            do {
                again = false
                const batch = sleepers.splice(0)
                for (const wake of batch) {
                    wake()
                    await deps.yieldTurn()
                }
            } while (again)
        } finally {
            dispatching = false
        }
    }
    alertStore.onChange((v) => {
        if (v.type === 'none') {
            void dispatch()
        }
    })

    const nextCheck = () => new Promise<void>((resolve) => {
        sleepers.push(resolve)
    })

    // 원본: reference/src/ts/alert.ts:76-83
    async function waitAlert() {
        waiting++
        try {
            while (true) {
                if (alertStore.get().type === 'none') {
                    break
                }
                await nextCheck()
            }
        } finally {
            waiting--
        }
    }

    const dialog: SessionUserDialog = {
        pendingWaits: () => waiting,
        // 원본: reference/src/ts/alert.ts:25-29
        setAlert(d) {
            if (d.type !== 'wait' && d.type !== 'progress' && d.type !== 'none') {
                deps.onAlertOpened()
            }
            alertStore.set(d)
        },

        // 원본: reference/src/ts/alert.ts:31-74
        alertError(msg: string | Error) {
            deps.logger.error(msg)
            const db = deps.getDatabase()

            let stackTrace: string | undefined = undefined

            if (typeof (msg) !== 'string') {
                try {
                    if (msg instanceof Error) {
                        stackTrace = msg.stack
                        msg = msg.message
                    } else {
                        msg = JSON.stringify(msg)
                    }
                } catch {
                    msg = `${msg}`
                }
            }

            msg = msg.trim()

            const ignoredErrors = [
                '{}'
            ]

            if (ignoredErrors.includes(msg)) {
                return
            }

            let submsg = ''

            //check if it's a known error
            if (msg.includes('Failed to fetch') || msg.includes("NetworkError when attempting to fetch resource.")) {
                const language = deps.getLanguage()
                // 원본은 (!isTauri && !isNodeServer) 이면 networkFetchWeb. 서버판은 isNodeServer 가 참이라 networkFetch.
                submsg = db.usePlainFetch ? language.errors.networkFetchPlain : language.errors.networkFetch
            }

            deps.onAlertOpened()
            alertStore.set({
                'type': 'error',
                'msg': msg,
                'submsg': submsg,
                'stackTrace': stackTrace
            })
        },

        waitAlert,

        // 원본: reference/src/ts/alert.ts:85-90
        alertNormal(msg: string) {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'normal',
                'msg': msg
            })
        },

        // 원본: reference/src/ts/alert.ts:92-98
        async alertNormalWait(msg: string) {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'normal',
                'msg': msg
            })
            await waitAlert()
        },

        // 원본: reference/src/ts/alert.ts:100-108
        async alertAddCharacter() {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'addchar',
                'msg': deps.getLanguage().addCharacter
            })
            await waitAlert()

            return alertStore.get().msg
        },

        // 원본: reference/src/ts/alert.ts:110-118
        async alertChatOptions() {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'chatOptions',
                'msg': deps.getLanguage().chatOptions
            })
            await waitAlert()

            return parseInt(alertStore.get().msg)
        },

        // 원본: reference/src/ts/alert.ts:130-140
        async alertSelect(msg: string[], display?: string) {
            const message = display !== undefined ? `__DISPLAY__${display}||${msg.join('||')}` : msg.join('||')
            deps.onAlertOpened()
            alertStore.set({
                'type': 'select',
                'msg': message
            })

            await waitAlert()

            return alertStore.get().msg
        },

        // 원본: reference/src/ts/alert.ts:142-148
        async alertErrorWait(msg: string) {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'wait2',
                'msg': msg
            })
            await waitAlert()
        },

        // 원본: reference/src/ts/alert.ts:150-155
        alertMd(msg: string) {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'markdown',
                'msg': msg
            })
        },

        // 원본: reference/src/ts/alert.ts:157-159
        doingAlert() {
            return alertStore.get().type !== 'none' && alertStore.get().type !== 'toast' && alertStore.get().type !== 'wait'
        },

        // 원본: reference/src/ts/alert.ts:161-166
        alertToast(msg: string) {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'toast',
                'msg': msg
            })
        },

        // 원본: reference/src/ts/alert.ts:168-174
        alertWait(msg: string) {
            alertStore.set({
                'type': 'wait',
                'msg': msg
            })
        },

        // 원본: reference/src/ts/alert.ts:177-182
        alertClear() {
            alertStore.set({
                'type': 'none',
                'msg': ''
            })
        },

        // 원본: reference/src/ts/alert.ts:184-193
        async alertSelectChar() {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'selectChar',
                'msg': ''
            })

            await waitAlert()

            return alertStore.get().msg
        },

        // 원본: reference/src/ts/alert.ts:195-205
        async alertConfirm(msg: string) {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'ask',
                'msg': msg
            })

            await waitAlert()

            return alertStore.get().msg === 'yes'
        },

        // 원본: reference/src/ts/alert.ts:207-217
        async alertPluginConfirm(msg: string) {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'pluginconfirm',
                'msg': msg
            })

            await waitAlert()

            return alertStore.get().msg === 'yes'
        },

        // 원본: reference/src/ts/alert.ts:219-233
        async alertCardExport(type: string = '') {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'cardexport',
                'msg': '',
                'submsg': type
            })

            await waitAlert()

            return JSON.parse(alertStore.get().msg) as {
                type: string,
                type2: string,
            }
        },

        // 원본: reference/src/ts/alert.ts:235-259 (localStorage 는 BlobStore 로 돌렸다)
        async alertTOS() {
            // 값이 준비돼 있으면 await 없이 바로 비교하고 alertStore 를 고친다(같은 동기 차례). 준비 전이면 준비를 기다린 뒤 한다.
            const tos4 = tos.value ? tos.value.tos4 : await readTosSlow('tos4')
            if (tos4 === 'true') {
                return true
            }

            deps.onAlertOpened()
            alertStore.set({
                'type': 'tos',
                'msg': 'tos'
            })

            await waitAlert()

            if (alertStore.get().msg === 'yes') {
                await writeLocal('tos4', 'true')
                return true
            }

            const tos2 = tos.value ? tos.value.tos2 : await readTosSlow('tos2')
            if (tos2 && deps.clock.now() - TOS2_GRACE_END < 0) {
                //apply grace period until 2026-05-15 for users who accepted tos2
                return true
            }

            return false
        },

        // 원본: reference/src/ts/alert.ts:261-273
        async alertInput(msg: string, datalist?: [string, string][], defaultValue?: string) {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'input',
                'msg': msg,
                'datalist': datalist ?? [],
                'defaultValue': defaultValue ?? ''
            })

            await waitAlert()

            return alertStore.get().msg
        },

        // 원본: reference/src/ts/alert.ts:275-290 (원본은 20밀리초마다 확인한다. 확인하는 식은 waitAlert 와 같다)
        async alertModuleSelect() {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'selectModule',
                'msg': ''
            })

            await waitAlert()

            return alertStore.get().msg
        },

        // 원본: reference/src/ts/alert.ts:292-298
        alertRequestData(info: AlertGenerationInfoStoreData) {
            alertGenerationInfoStore.set(info)
            deps.onAlertOpened()
            alertStore.set({
                'type': 'requestdata',
                'msg': info.genInfo.generationId ?? 'none'
            })
        },

        // 원본: reference/src/ts/alert.ts:300-305
        showHypaV2Alert() {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'hypaV2',
                'msg': ""
            })
        },

        // 원본: reference/src/ts/alert.ts:307-312
        alertRequestLogs() {
            deps.onAlertOpened()
            alertStore.set({
                'type': 'requestlogs',
                'msg': ''
            })
        },
    }
    return dialog
}
