// 원본 reference/src/lib/Mobile 의 컴포넌트(MobileHeader, MobileBody, MobileFooter, MobileCharacters) 동작의 등록을 한 곳에 모은다.
// 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
import type { ActionRegistry } from '../../session/actions'
import { registerMobileBodyActions } from './MobileBodyActions'
import { registerMobileCharactersActions } from './MobileCharactersActions'
import type { MobileCharactersActionDeps } from './MobileCharactersActions'
import { registerMobileFooterActions } from './MobileFooterActions'
import { registerMobileHeaderActions } from './MobileHeaderActions'

export function registerMobileActions(registry: ActionRegistry, deps: MobileCharactersActionDeps): void {
    registerMobileHeaderActions(registry)
    registerMobileBodyActions(registry)
    registerMobileFooterActions(registry)
    registerMobileCharactersActions(registry, deps)
}
