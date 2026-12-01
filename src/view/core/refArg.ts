// 공용 위젯이 부모의 동작 참조(ActRef)를 자기 동작의 인자에 실을 때 쓰는 모양.
// 원본에서 부모가 위젯에 넘기던 콜백과 bind: 로 묶은 변수는, 서버판에서는 부모의 동작 참조이다. 위젯의 동작이 그 참조를 받아 새 값과 함께 부른다
// (app 쪽 도우미: src/app/actions/core/callRef.ts). name 과 args 말고는 싣지 않는다.
import type { ActionValue } from '../../app/session/actions'
import type { ActRef } from './actionAttrs'

// 값이 undefined 인 키를 뺀 동작 인자. 원본의 undefined(prop 이 없는 것)는 인자에서 키가 빠진 것으로 나타낸다.
export function argsWithout(args: Record<string, ActionValue | undefined>): ActionValue {
    const out: Record<string, ActionValue> = {}
    for (const [key, value] of Object.entries(args)) {
        if (value !== undefined) {
            out[key] = value
        }
    }
    return out
}

export function refArg(ref: ActRef | null | undefined): ActionValue {
    if (!ref) {
        return null
    }
    return ref.args === undefined ? { name: ref.name } : { name: ref.name, args: ref.args }
}
