// 원본의 document.dispatchEvent(new CustomEvent("mcp-sse")) / document.addEventListener("mcp-sse") 자리.
// 원본은 문서 전체가 받는 이벤트를 mcpClientObjectId 로 걸러 냈다. 여기서는 연결마다 하나씩 갖는다.
import type { SseEventDetail } from './types'

export type SseListener = (detail: SseEventDetail) => void

export class SseBus {
    private listeners = new Set<SseListener>()

    add(listener: SseListener) {
        this.listeners.add(listener)
    }

    remove(listener: SseListener) {
        this.listeners.delete(listener)
    }

    // 문서 이벤트처럼 등록 순서대로 동기로 부른다. 부르는 도중에 빠진 것은 부르지 않는다.
    dispatch(detail: SseEventDetail) {
        for (const listener of [...this.listeners]) {
            if (this.listeners.has(listener)) {
                listener(detail)
            }
        }
    }
}
