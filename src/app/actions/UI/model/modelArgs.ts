// 모델 고르기 화면의 동작들과 view 가 함께 쓰는 인자·입력 검사.
import { ActionInputError } from '../../../session/actions'
import { isRecord } from '../../core/args'

// { instance: 글, ... } 모양의 인자에서 instance 를 꺼낸다. 같은 화면이 한 화면에 여럿일 때 지역 상태를 가르는 이름이다(원본에는 없다. 각 view 의 머리 주석 참고).
export function parseInstance(raw: unknown): string {
    if (!isRecord(raw) || typeof raw.instance !== 'string') {
        throw new ActionInputError('인자가 틀렸다')
    }
    return raw.instance
}

// 영역 id 와 지역 상태 항목 식별자에 쓸 instance 글. 영역 id 에 쓸 수 있는 글자만 남긴다(regionId 가 % 를 @ 로 바꾸므로, encodeURIComponent 가 그대로 두는 느낌표 따옴표 괄호 별표 물결도 % 꼴로 바꾼다).
export function instanceKey(value: string): string {
    return encodeURIComponent(value).replace(/[!'()*~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
}
