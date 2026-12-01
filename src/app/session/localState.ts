// 컴포넌트의 지역 상태. 원본 svelte 컴포넌트 안의 $state(예: App.svelte 의 gridOpen) 자리이다.
//
// 규약
// - 키: 컴포넌트 경로(원본 reference/src 아래 경로. 예 'App.svelte')와 변수 이름(예 'gridOpen'). 목록 안의 컴포넌트는 항목 식별자(itemId)를 더한다
//   (예: component 'lib/Others/ChatList.svelte', name 'editMode', itemId 채팅 id).
// - 초기화: 그 키를 처음 부르면 init() 의 값으로 만든다(원본에서 컴포넌트가 만들어질 때 $state(초기값) 이 도는 것과 같다). 그 뒤로는 같은 값이다.
//   init 은 처음에만 불린다. 원시값은 store(), 객체·배열은 reactive() 로 받는다. 같은 키를 다른 방식으로 부르면 오류이다.
// - 입구가 둘이다.
//   동작 입구: LocalState 자신의 store()/reactive(). 동작(액션)이 부른다. 어떤 경우에도 '쓰였다'고 적지 않고 owner 를 바꾸지 않는다.
//   화면 입구: beginPass(영역).view(영역 id, 바깥 영역 id) 가 돌려주는 LocalStateAccess. view 가 그리는 동안만 쓴다. 이 입구로 부른 키는 '쓰였다'고 적히고 owner 가 그 영역 id 가 된다.
// - 지우기: 컴포넌트가 화면에서 사라지면 원본에서는 상태가 없어진다. 서버판은 view 가 영역을 그릴 때 beginPass(가장 바깥 영역 이름)을 열고,
//   영역마다 view(...) 로 얻은 입구로 그리는 동안 부른 키를 '쓰였다'고 적은 뒤 pass.end() 를 부르면, owner 가 그 구간 영역이거나 그 안쪽 영역(view 때 적어 둔 바깥 영역 연결을 따라 올라가 구간 영역에 닿는 것)인 키 가운데
//   이번 구간에서 쓰이지 않은 것을 지운다. 안쪽 영역만 다시 그릴 때는 그 영역과 그 안쪽의 키만 대상이고 바깥 영역의 키는 지우지 않는다.
//   owner 가 없는 키(동작만 만든 키)는 지우지 않는다. 다시 나타나면 init 으로 다시 만들어진다. 목록에서 항목이 빠질 때도 같다.
//   release(component, itemId?) 로 한 컴포넌트의 상태를 바로 지울 수도 있다.
// - 바뀜: 값이 바뀌면 세션에 '다시 그려야 함'이 알려진다(이름은 'local:<키>').
import { createReactive, createStore } from './store'
import type { ChangeNotifier, SessionStore } from './store'

interface Entry {
    kind: 'store' | 'reactive'
    component: string
    itemId: string | undefined
    value: unknown
    owner: string | undefined
}

// 지역 상태를 얻는 입구.
export interface LocalStateAccess {
    store<T>(component: string, name: string, init: () => T, itemId?: string): SessionStore<T>
    reactive<T extends object>(component: string, name: string, init: () => T, itemId?: string): T
}

export interface LocalStatePass {
    // 영역 하나가 그리는 동안 쓰는 입구. 이 입구로 부른 키는 쓰였다고 적히고 owner 가 regionId 가 된다. parent 는 그 영역을 품은 바깥 영역(없으면 null).
    view(regionId: string, parent: string | null): LocalStateAccess
    end(): void
}

export interface LocalState extends LocalStateAccess {
    release(component: string, itemId?: string): void
    beginPass(region: string): LocalStatePass
    // 들고 있는 상태를 전부 비운다(화면을 처음으로 되돌릴 때). 비우기 전에 각 키의 바뀜을 알려 그 상태를 그리던 영역이 다시 그려지게 한다.
    // 다시 나타나면 init 으로 새로 만들어진다.
    reset(): void
    // 지금 들고 있는 키(시험용)
    keys(): string[]
}

function keyOf(component: string, name: string, itemId: string | undefined): string {
    return JSON.stringify([component, name, itemId ?? null])
}

export function createLocalState(notify: ChangeNotifier): LocalState {
    const entries = new Map<string, Entry>()
    // view 때 적은 영역과 바깥 영역의 연결. 구간이 끝나도 남긴다.
    const regionParent = new Map<string, string | null>()
    let active: { region: string, touched: Set<string> } | null = null

    function get<T>(kind: Entry['kind'], component: string, name: string, itemId: string | undefined, owner: string | undefined, make: (notifier: ChangeNotifier) => T): T {
        const key = keyOf(component, name, itemId)
        const found = entries.get(key)
        let entry: Entry
        if (found) {
            if (found.kind !== kind) {
                throw new Error(`지역 상태 ${component} ${name} 는 ${found.kind} 로 만들어졌다`)
            }
            entry = found
        } else {
            const notifier: ChangeNotifier = () => notify(`local:${key}`)
            entry = { kind, component, itemId, value: make(notifier), owner: undefined }
            entries.set(key, entry)
        }
        if (owner !== undefined && active) {
            active.touched.add(key)
            entry.owner = owner
        }
        return entry.value as T
    }

    const access = (owner: string | undefined): LocalStateAccess => ({
        store<T>(component: string, name: string, init: () => T, itemId?: string): SessionStore<T> {
            return get('store', component, name, itemId, owner, (notifier) => createStore<T>(init(), notifier))
        },
        reactive<T extends object>(component: string, name: string, init: () => T, itemId?: string): T {
            return get('reactive', component, name, itemId, owner, (notifier) => createReactive<T>(init(), notifier))
        },
    })

    // owner 에서 바깥 영역 연결을 따라 올라가 region 에 닿는지(owner 가 region 자신이어도 참).
    const reaches = (owner: string, region: string): boolean => {
        const seen = new Set<string>()
        let current: string | null | undefined = owner
        while (current !== null && current !== undefined && !seen.has(current)) {
            if (current === region) {
                return true
            }
            seen.add(current)
            current = regionParent.get(current)
        }
        return false
    }

    const action = access(undefined)

    return {
        store: action.store,
        reactive: action.reactive,
        release(component: string, itemId?: string) {
            for (const [key, entry] of [...entries]) {
                if (entry.component === component && (itemId === undefined || entry.itemId === itemId)) {
                    entries.delete(key)
                }
            }
        },
        reset() {
            for (const key of [...entries.keys()]) {
                notify(`local:${key}`)
            }
            entries.clear()
            regionParent.clear()
        },
        beginPass(region: string): LocalStatePass {
            if (active) {
                throw new Error('지역 상태의 그리기 구간이 이미 열려 있다')
            }
            const pass = { region, touched: new Set<string>() }
            active = pass
            return {
                view(regionId, parent) {
                    regionParent.set(regionId, parent)
                    return access(regionId)
                },
                end() {
                    if (active !== pass) {
                        return
                    }
                    active = null
                    for (const [key, entry] of [...entries]) {
                        if (entry.owner !== undefined && !pass.touched.has(key) && reaches(entry.owner, region)) {
                            entries.delete(key)
                        }
                    }
                },
            }
        },
        keys: () => [...entries.keys()],
    }
}
