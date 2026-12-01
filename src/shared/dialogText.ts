// 사용자에게 알리고 묻는 창에 넣을 글을 다듬고 만드는 순수 함수들. 창을 띄우고 답을 기다리는 일은 UserDialog 구현의 몫이다.
import type { LanguageTable } from './lang'

export interface ErrorAlertData {
    type: 'error'
    msg: string
    submsg: string
    stackTrace: string | undefined
}

// 원본: reference/src/ts/alert.ts:31-74 (alertError 가 오류를 창에 넣을 글로 다듬는 부분)
// Error 면 message 와 stack, 문자열이 아니면 JSON 문자열(바꿀 수 없으면 문자열 변환), trim, '{}' 는 알리지 않는다(null).
// 'Failed to fetch' 류이면 설명 한 줄(submsg)을 붙인다. Node 서버판이므로 usePlainFetch 가 아니면 networkFetch 이다.
// 원본의 console.error(msg) 는 부르는 쪽이 Logger 로 한다.
export function buildErrorAlertData(msg: string | Error, options: { usePlainFetch?: boolean }, lang: LanguageTable): ErrorAlertData | null {
    let stackTrace: string | undefined = undefined;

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
        return null
    }

    let submsg = ''

    //check if it's a known error
    if (msg.includes('Failed to fetch') || msg.includes("NetworkError when attempting to fetch resource.")) {
        submsg = options.usePlainFetch ? lang.errors.networkFetchPlain : lang.errors.networkFetch
    }

    return {
        'type': 'error',
        'msg': msg,
        'submsg': submsg,
        'stackTrace': stackTrace
    }
}

// 원본: reference/src/ts/alert.ts:130-140 (alertSelect 가 창에 넣는 글). display 가 있으면 앞에 __DISPLAY__ 와 제목을 붙인다.
export function encodeSelectMessage(msg: string[], display?: string): string {
    return display !== undefined ? `__DISPLAY__${display}||${msg.join('||')}` : msg.join('||')
}

// 원본: reference/src/ts/alert.ts:235-259 (alertTOS 의 유예 기간 판정)
// 사용자가 이전 약관(tos2)에 동의한 적이 있으면 2026-05-15 전까지는 새 약관에 동의하지 않아도 통과시킨다.
// tos2Value 는 원본이 localStorage.getItem('tos2') 로 읽던 값(없으면 null), nowMs 는 현재 시각(밀리초)이다.
export function isTosGracePeriod(tos2Value: string | null | undefined, nowMs: number): boolean {
    return !!(tos2Value && nowMs - new Date('2026-05-15').getTime() < 0)
}
