// 부모가 준 동작 참조를 받아 부르는 공용 도우미(공용 위젯과 설정 화면 등 여러 폴더가 함께 쓴다).
//
// 원본 위젯은 부모가 준 콜백(onChange, onchange, onInput ...)과 bind: 로 묶은 변수를 핸들러 안에서 직접 고치거나 불렀다.
// 서버판 위젯은 그 자리에 부모의 동작 참조 { name, args? } 를 요소의 동작 인자에 싣는다(화면 쪽 도우미: src/view/core/refArg.ts). 위젯의 동작은 이 참조를 받아
// 같은 세션에서 그 동작을 새 값(입력)과 함께 시작하고 끝나기를 기다린다. 값을 넘긴다는 것은 부모의 bind 동작에 새 값을 입력으로 주어 부르는 것이다
// (본보기: src/app/session/textAreaInputActions.ts). 인자 검사(parseActionRef 등)는 args.ts.
import type { Logger } from '../../../ports/logger'
import type { ActionRegistry, ActionValue } from '../../session/actions'
import type { Session } from '../../session/session'

export interface ActionRef {
    name: string
    args?: ActionValue
}

// 부모의 동작을 입력과 함께 부르고 끝나기를 기다린다. 거절되면 서버 기록에 남기고 끝낸다.
export async function callActionRef(
    registry: ActionRegistry,
    logger: Logger,
    session: Session,
    who: string,
    ref: ActionRef | null,
    input: ActionValue,
): Promise<void> {
    if (!ref) {
        return
    }
    const result = registry.start(session, ref.name, ref.args ?? null, input)
    if (result.status === 'rejected') {
        logger.error(`${who} 가 부르는 동작이 거절됐다: ${ref.name} ${result.reason}`)
        return
    }
    await result.done
}
