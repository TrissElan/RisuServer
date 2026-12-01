// 원본이 Svelte $state DB 에 객체를 대입하던 자리의 규칙.
// 원본 setCurrentCharacter 는 트리거의 복사본 char 를 그대로 DB 에 대입한다(reference/src/ts/storage/database.svelte.ts:750-755).
// Svelte 5 의 proxy(node_modules/svelte/src/internal/client/proxy.js 의 get, set)는 넣은 객체를 감싸기만 하고,
// 각 속성은 처음 읽을 때 그 순간의 원래 객체 값을 담아 둔다(없는 속성도 '없음'으로 담는다). proxy 에 쓴 값은 원래 객체에 가지 않는다.
// 그래서 대입 뒤 트리거가 복사본을 직접 고치면, DB 가 그 속성을 아직 읽지 않았으면 DB 에서 그 변경이 보인다.
// 이 겉동작을 createStoreView 가 흉내 낸다. 원본 교차 확인 parity/trigger.test.ts 의 'DB 대입 뒤 복사본 변경' 사례가 확인한다.
// runTrigger 한 번이 만든 보기 객체는 끝나는 길마다 settleStoreViews 가 같은 내용의 평범한 복사본으로 바꿔 놓는다.
// (원본에서 트리거가 끝나면 복사본 char 를 쥔 쪽이 없으므로, 그 뒤의 결과는 같다.)
// 안쪽 runTrigger 는 받은 char 를 복사하므로(원본 triggers.ts:1070) 안쪽이 넣은 보기 객체는 바깥 char 와 다른 객체를 감싼다.
import type { Chat } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import { safeStructuredClone } from '../../shared/clone'
import type { TriggerContext } from './types'

// 원본에 없음. 보기 객체를 쓰지 않는 자리에서 원본의 DB 대입(reference/src/ts/storage/database.svelte.ts:750-755)을 복사본으로 대신한다
// 원본이 트리거의 복사본 객체를 DB 에 대입하는 자리에 쓴다. 보기 객체를 쓰지 않는 자리(processMultiCommand)에서 쓴다.
export function storeCopy<T>(value: T): T {
    return safeStructuredClone(value)
}

// proxy.js 의 STATE_SYMBOL 에 해당한다. 보기 객체에서 이 키를 읽으면 감싼 원래 객체가 나온다.
const VIEW_TARGET = Symbol('storeViewTarget')
// proxy.js 의 UNINITIALIZED. 지워졌거나 원래 없던 속성을 담아 두는 표시다.
const UNINITIALIZED = Symbol('uninitialized')

// 원본에 없음. 원본 Svelte proxy 의 STATE_SYMBOL in value 검사(node_modules/svelte/src/internal/client/proxy.js:45, 380-383)를 흉내 낸다. 보기 객체가 쓰이는 자리: reference/src/ts/storage/database.svelte.ts:750-755
export function isStoreView(value: unknown): boolean {
    return typeof value === 'object' && value !== null && VIEW_TARGET in value
}

// 원본: node_modules/svelte/src/internal/client/proxy.js:36-330 의 proxy() (반응성 부분은 뺐다. 읽기·쓰기가 효과 밖에서 일어난다고 본다)
export function createStoreView<T>(target: T, views: WeakSet<object>): T {
    if (typeof target !== 'object' || target === null || VIEW_TARGET in target) {
        return target
    }
    const prototype = Object.getPrototypeOf(target)
    if (prototype !== Object.prototype && prototype !== Array.prototype) {
        return target
    }

    const raw = target as object
    const isArray = Array.isArray(raw)
    // 속성별로 담아 둔 값. 값은 담을 때 보기 객체로 감싼다.
    const sources = new Map<string | symbol, unknown>()
    if (isArray) {
        sources.set('length', (raw as unknown[]).length)
    }
    const wrap = (v: unknown): unknown => createStoreView(v, views)

    const view = new Proxy(raw, {
        defineProperty(_, prop, descriptor) {
            if (!('value' in descriptor) || descriptor.configurable === false || descriptor.enumerable === false || descriptor.writable === false) {
                throw new TypeError('state_descriptors_fixed')
            }
            sources.set(prop, descriptor.value)
            return true
        },

        deleteProperty(_, prop) {
            if (sources.has(prop)) {
                sources.set(prop, UNINITIALIZED)
            } else if (prop in raw) {
                sources.set(prop, UNINITIALIZED)
            }
            return true
        },

        get(_, prop, receiver) {
            if (prop === VIEW_TARGET) {
                return raw
            }
            const exists = prop in raw
            // 자기 속성이 아니거나 쓸 수 있는 속성이면, 처음 읽는 순간의 값을 담는다.
            if (!sources.has(prop) && (!exists || Object.getOwnPropertyDescriptor(raw, prop)?.writable)) {
                sources.set(prop, wrap(exists ? (raw as Record<PropertyKey, unknown>)[prop] : UNINITIALIZED))
            }
            if (sources.has(prop)) {
                const v = sources.get(prop)
                return v === UNINITIALIZED ? undefined : v
            }
            return Reflect.get(raw, prop, receiver)
        },

        getOwnPropertyDescriptor(_, prop) {
            const descriptor = Reflect.getOwnPropertyDescriptor(raw, prop)
            if (sources.has(prop)) {
                const value = sources.get(prop)
                if (value === UNINITIALIZED) {
                    return undefined
                }
                if (descriptor && 'value' in descriptor) {
                    descriptor.value = value
                } else {
                    return { enumerable: true, configurable: true, value, writable: true }
                }
            }
            return descriptor
        },

        has(_, prop) {
            if (prop === VIEW_TARGET) {
                return true
            }
            const has = (sources.has(prop) && sources.get(prop) !== UNINITIALIZED) || Reflect.has(raw, prop)
            if (sources.has(prop) && sources.get(prop) === UNINITIALIZED) {
                return false
            }
            return has
        },

        set(_, prop, value, receiver) {
            let has = prop in raw

            // 배열의 length 를 줄이면 줄어든 자리의 칸을 지운 것으로 담는다.
            if (isArray && prop === 'length') {
                const current = sources.get('length') as number
                for (let i = value as number; i < current; i += 1) {
                    if (sources.has(i + '')) {
                        sources.set(i + '', UNINITIALIZED)
                    } else if (i in raw) {
                        sources.set(i + '', UNINITIALIZED)
                    }
                }
            }

            if (!sources.has(prop)) {
                if (!has || Object.getOwnPropertyDescriptor(raw, prop)?.writable) {
                    sources.set(prop, wrap(value))
                }
            } else {
                has = sources.get(prop) !== UNINITIALIZED
                sources.set(prop, wrap(value))
            }

            const descriptor = Reflect.getOwnPropertyDescriptor(raw, prop)
            if (descriptor?.set) {
                descriptor.set.call(receiver, value)
            }

            if (!has) {
                // 배열에 length 이상의 번호로 쓰면 length 가 늘어난다.
                if (isArray && typeof prop === 'string') {
                    const length = sources.get('length') as number
                    const n = Number(prop)
                    if (Number.isInteger(n) && n >= length) {
                        sources.set('length', n + 1)
                    }
                }
            }
            return true
        },

        ownKeys() {
            const keys = Reflect.ownKeys(raw).filter((key) => !sources.has(key) || sources.get(key) !== UNINITIALIZED)
            for (const [key, v] of sources) {
                if (v !== UNINITIALIZED && !(key in raw)) {
                    keys.push(key)
                }
            }
            return keys
        },

        setPrototypeOf() {
            throw new TypeError('state_prototype_fixed')
        },
    })
    views.add(view)
    return view as T
}

// 보기 객체를 같은 내용의 평범한 깊은 복사본으로 만든다(보기 객체를 통해 읽는다).
function plainCopy(value: unknown): unknown {
    if (typeof value !== 'object' || value === null) {
        return value
    }
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== Array.prototype) {
        return value
    }
    if (Array.isArray(value)) {
        const out: unknown[] = []
        out.length = value.length
        for (let i = 0; i < value.length; i += 1) {
            if (i in value) {
                out[i] = plainCopy(value[i])
            }
        }
        return out
    }
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value)) {
        out[key] = plainCopy((value as Record<string, unknown>)[key])
    }
    return out
}

// runTrigger 한 번이 DB 에 넣은 보기 객체의 추적. run 에 둔다(모듈 전역이 아니다).
export interface StoreViews {
    views: WeakSet<object>
    // 보기 객체가 아닌 그릇(원래 DB 의 객체)에 보기 객체를 넣은 자리. 끝에서 평범한 복사본으로 바꾼다.
    slots: [object, PropertyKey][]
}

// 원본에 없음. runTrigger 한 번 동안 원본 setCurrentCharacter·setCurrentChat(reference/src/ts/storage/database.svelte.ts:750-755, 778-782)이 DB 에 넣은 객체를 추적하는 그릇을 만든다
export function createStoreViews(): StoreViews {
    return { views: new WeakSet<object>(), slots: [] }
}

// 원본에 없음. 원본의 DB 대입(reference/src/ts/storage/database.svelte.ts:750-755, 778-782)과 proxy.js 의 set 을 흉내 낸다
// 원본의 `container[key] = value` 에 해당하는 DB 대입.
// store 가 없으면 평범한 복사본을 넣는다(트리거 실행이 끝난 값을 넣는 자리).
export function storeAssign(store: StoreViews | undefined, container: object, key: PropertyKey, value: unknown): void {
    const target = container as Record<PropertyKey, unknown>
    if (!store) {
        target[key] = storeCopy(value)
        return
    }
    if (isStoreView(container)) {
        // 보기 객체의 쓰기가 값을 감싼다.
        target[key] = value
        return
    }
    const wrapped = createStoreView(value, store.views)
    target[key] = wrapped
    if (wrapped !== value) {
        store.slots.push([container, key])
    }
}

// 원본에 없음. 원본에서 트리거가 끝나면 DB 에 넣은 복사본(reference/src/ts/storage/database.svelte.ts:750-755)을 쥔 쪽이 없어지는 것을 흉내 낸다
// runTrigger 가 끝나는 모든 길에서 부른다. 이 실행이 넣은 보기 객체를 평범한 복사본으로 바꾼다.
export function settleStoreViews(store: StoreViews): void {
    const slots = store.slots
    store.slots = []
    for (const [container, key] of slots) {
        const target = container as Record<PropertyKey, unknown>
        const current = target[key]
        if (isStoreView(current)) {
            target[key] = plainCopy(current)
        }
    }
}

// 원본: reference/src/ts/storage/database.svelte.ts:746-748, 757-764 (getCurrentCharacter, getCharacterByIndex)
export function getCurrentCharacter(ctx: TriggerContext): character | groupChat {
    if (!ctx.db.characters) {
        ctx.db.characters = []
    }
    return ctx.db.characters[ctx.getSelectedCharIndex()]
}

// 원본: reference/src/ts/storage/database.svelte.ts:750-755
export function setCurrentCharacter(ctx: TriggerContext, char: character | groupChat, store?: StoreViews): void {
    if (!ctx.db.characters) {
        ctx.db.characters = []
    }
    const index = ctx.getSelectedCharIndex()
    if (ctx.db.characters[index] === char) {
        return
    }
    storeAssign(store, ctx.db.characters, index, char)
}

// 원본: reference/src/ts/storage/database.svelte.ts:773-776
export function getCurrentChat(ctx: TriggerContext): Chat {
    const char = getCurrentCharacter(ctx)
    return char?.chats?.[char.chatPage]
}

// 원본: reference/src/ts/storage/database.svelte.ts:778-782
export function setCurrentChat(ctx: TriggerContext, chat: Chat, store?: StoreViews): void {
    const char = getCurrentCharacter(ctx)
    if (char.chats[char.chatPage] !== chat) {
        storeAssign(store, char.chats, char.chatPage, chat)
    }
    setCurrentCharacter(ctx, char, store)
}
