// Safe* 클래스들이 쓰는 바깥 것. 원본에서는 브라우저 DOM, DOMPurify, v4, crypto, console, 전역 pluginEventListeners 였다.
import type { IdGenerator } from '../../../../ports/id'
import type { Logger } from '../../../../ports/logger'
import type { PluginUi } from '../../../../ports/pluginUi'
import type { RandomSource } from '../../../../ports/random'
import type { SanitizeHtml } from '../../../contracts/render'
import type { TrackedEventListener } from '../runtime'

export interface SafeDomEnv {
    // 브라우저 화면. 걸러진 값만 이쪽으로 나간다.
    ui: PluginUi
    // 원본: DOMPurify.sanitize
    sanitize: SanitizeHtml
    // 원본: v4()
    ids: IdGenerator
    // 원본: crypto.getRandomValues (키보드 이벤트 전달 지연)
    random: RandomSource
    // 원본: console.warn
    logger: Logger
    // 원본: pluginEventListeners (모든 플러그인이 붙인 이벤트 등록)
    eventListeners: TrackedEventListener[]
    // 원본: 없음 — 플러그인 프로세스가 스스로 끝났을 때만 부를 함수를 등록한다(AGENTS.md 플러그인 절). 없으면 걷지 않는다.
    addExitCallback?: (callback: Function) => void
}
