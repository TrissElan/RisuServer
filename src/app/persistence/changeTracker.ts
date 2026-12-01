// 바뀐 것을 알아채는 곳. 원본은 svelte 의 $effect 가 데이터베이스를 지켜보다가 바뀌면 알려 줬다.
// 서버에는 그런 감시가 없으므로, 데이터를 바꾸는 쪽이 mark* 를 불러 알린다. 저장 시점 규칙은 원본과 같다.
import { safeStructuredClone } from '../../shared/clone'
import type { toSaveType } from '../../formats/save/encoder'

// 원본: reference/src/ts/globalApi.svelte.ts:337 (500ms 안에 또 바뀌면 다시 500ms 를 기다린다)
export const saveDebounceMs = 500

// setTimeout·clearTimeout 을 직접 쓰지 않고 받는다.
export interface ChangeTimers {
    setTimeout(fn: () => void, ms: number): unknown
    clearTimeout(handle: unknown): void
}

export interface ChangeTracker {
    /** 원본: 루트 설정 중 하나라도 바뀜(characters·botPresets·modules·loadouts·plugins·pluginCustomStorage 가 아닌 키). 저장 시점만 정한다 */
    markRoot(): void
    /** 원본: 지금 고른 캐릭터의 내용이나 그 채팅이 바뀜. 캐릭터 블록과 채팅 표시를 더하고 저장 시점을 정한다 */
    markCharacter(chaId: string, chatId: string): void
    markBotPresets(): void
    markModules(): void
    markLoadouts(): void
    markPlugins(): void
    markPluginCustomStorage(): void
    /** 원본: $effect.root 가 만들어질 때 모든 $effect 가 한 번씩 돈다 */
    markAllAtStart(): void
    /** 디바운스가 끝나 저장해야 하는 변경이 있는가 */
    isChanged(): boolean
    /** 디바운스를 기다리지 않고 지금 저장해야 하는 것으로 만든다(끝낼 때의 마지막 저장) */
    forceChanged(): void
    /** 원본: `changed = false` */
    clearChanged(): void
    /** 원본: `safeStructuredClone(changeTracker)` 로 복사한 뒤 추적 값을 되돌리는 부분 */
    takeChanges(): toSaveType
}

// 원본: reference/src/ts/globalApi.svelte.ts:317-407
export function createChangeTracker(timers: ChangeTimers): ChangeTracker {
    const tracker: toSaveType = {
        character: [],
        chat: [],
        botPreset: false,
        modules: false,
        loadouts: false,
        plugins: false,
        pluginCustomStorage: false,
    }
    let changed = false
    let saveTimeout: unknown = null

    // 원본: reference/src/ts/globalApi.svelte.ts:344-351
    function saveTimeoutExecute() {
        if (saveTimeout) {
            timers.clearTimeout(saveTimeout)
        }
        saveTimeout = timers.setTimeout(() => {
            changed = true
        }, saveDebounceMs)
    }

    return {
        markRoot() {
            saveTimeoutExecute()
        },
        markCharacter(chaId, chatId) {
            if (tracker.character[0] !== chaId) {
                tracker.character.unshift(chaId)
            }
            if (tracker.chat[0]?.[0] !== chaId || tracker.chat[0]?.[1] !== chatId) {
                tracker.chat.unshift([chaId, chatId])
            }
            saveTimeoutExecute()
        },
        markBotPresets() {
            tracker.botPreset = true
            saveTimeoutExecute()
        },
        markModules() {
            tracker.modules = true
            saveTimeoutExecute()
        },
        markLoadouts() {
            tracker.loadouts = true
            saveTimeoutExecute()
        },
        markPlugins() {
            tracker.plugins = true
            saveTimeoutExecute()
        },
        markPluginCustomStorage() {
            tracker.pluginCustomStorage = true
            saveTimeoutExecute()
        },
        markAllAtStart() {
            tracker.botPreset = true
            tracker.modules = true
            tracker.loadouts = true
            tracker.plugins = true
            tracker.pluginCustomStorage = true
            saveTimeoutExecute()
        },
        isChanged() {
            return changed
        },
        forceChanged() {
            changed = true
        },
        clearChanged() {
            changed = false
        },
        takeChanges() {
            const toSave = safeStructuredClone(tracker)
            tracker.character = tracker.character.length === 0 ? [] : [tracker.character[0]]
            tracker.chat = tracker.chat.length === 0 ? [] : [tracker.chat[0]]
            tracker.botPreset = false
            tracker.modules = false
            return toSave
        },
    }
}
