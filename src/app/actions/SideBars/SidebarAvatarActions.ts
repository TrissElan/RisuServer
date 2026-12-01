// 원본: reference/src/lib/SideBars/SidebarAvatar.svelte
//
// 원본의 onclick(41행)·oncontextmenu(40행)는 컴포넌트 안에서 정의한 핸들러가 아니라 부모가 넘기는 콜백 prop 이다.
// 서버판은 그 콜백을 부모의 동작 참조(ActRef)로 받아 요소에 바로 단다(Button·BarIcon 과 같은 규약). 그래서 이 컴포넌트가
// 서버에 등록할 동작은 없다. 이 함수는 나중에 src/app/actions/SideBars/index.ts 가 다른 등록과 함께 부를 자리를 맞추기 위해 둔다.
import type { Logger } from '../../../ports/logger'
import type { ActionRegistry } from '../../session/actions'

export interface SidebarAvatarActionDeps {
    // 지금은 쓰지 않는다. 다른 SideBars 동작과 등록 모양을 맞추기 위한 자리이다.
    logger: Logger
}

export function registerSidebarAvatarActions(_registry: ActionRegistry, _deps: SidebarAvatarActionDeps): void {
    // 등록할 동작 없음(위 머리 주석).
}
