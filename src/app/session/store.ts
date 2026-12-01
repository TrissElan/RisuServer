// 세션의 스토어 도구. 원본의 svelte 스토어(writable)와 $state 객체 자리를 서버에서 구현한다.
//
// 규약(뒤 작업자가 따른다)
// - writable(...) 이던 것은 SessionStore<T> 이다. get(), set(값) 으로 쓴다. 원본의 store.update(fn) 은 set(fn(get())) 이다.
//   set 은 svelte 의 writable 과 같은 규칙으로 바뀜을 판단한다(원시값은 값이 같으면 알리지 않고, 객체·함수는 늘 바뀐 것으로 본다).
//   get() 으로 받은 객체를 제자리에서 고쳤다면 이어서 touch() 를 부른다(원본에서 update(v => { v.x = 1; return v }) 하던 자리).
// - $state({...}) 이던 것은 createReactive 가 돌려주는 객체이다. 원본 코드처럼 필드를 바로 고치면(popupStore.mouseX = 3,
//   additionalSettingsMenu.push(x), arr.splice(i, 1), delete obj.k) 바뀜이 알려진다. 안쪽 객체와 배열도 같다.
//   돌려주는 객체는 프록시이다. 배열의 includes(원본 객체) 처럼 프록시와 원본 객체를 === 로 비교하는 일은 다르게 나올 수 있어
//   배열 안 항목을 찾을 때는 원본처럼 id 같은 값으로 찾는다.
// - 알림은 (이름) => void 이다. 세션이 받아서 '다시 그려야 함'으로 모은다.
import type { Store } from '../../ports/store'

// 원본: svelte/store 의 writable 이 쓰는 safe_not_equal (svelte 5 의 store/utils.js)
function safeNotEqual(a: unknown, b: unknown): boolean {
    // eslint-disable-next-line no-self-compare
    return a != a ? b == b : a !== b || (a !== null && a !== undefined && typeof a === 'object') || typeof a === 'function'
}

export type ChangeNotifier = (name: string) => void

export interface SessionStore<T> extends Store<T> {
    // 값이 바뀔 때마다 새 값을 받는다(구독할 때 바로 부르지 않는다). 돌려주는 함수를 부르면 구독을 끝낸다.
    onChange(listener: (value: T) => void): () => void
    // 제자리에서 고친 값을 알린다.
    touch(): void
}

// 원본: svelte 의 writable(초기값)
export function createStore<T>(initial: T, notify: ChangeNotifier, name = 'store'): SessionStore<T> {
    let value = initial
    const listeners = new Set<(v: T) => void>()
    const fire = () => {
        for (const listener of [...listeners]) {
            listener(value)
        }
        notify(name)
    }
    return {
        get: () => value,
        set(next: T) {
            if (!safeNotEqual(value, next)) {
                return
            }
            value = next
            fire()
        },
        onChange(listener) {
            listeners.add(listener)
            return () => {
                listeners.delete(listener)
            }
        },
        touch: fire,
    }
}

function isPlain(value: unknown): value is object {
    if (value === null || typeof value !== 'object') {
        return false
    }
    if (Array.isArray(value)) {
        return true
    }
    const proto = Object.getPrototypeOf(value)
    return proto === Object.prototype || proto === null
}

// 원본: svelte 5 의 $state({...}) / $state([...])
export function createReactive<T extends object>(initial: T, notify: ChangeNotifier, name = 'state'): T {
    const proxies = new WeakMap<object, object>()
    const targets = new WeakMap<object, object>()

    const unwrap = (value: unknown): unknown => {
        if (value !== null && typeof value === 'object') {
            return targets.get(value) ?? value
        }
        return value
    }

    const wrap = (value: unknown): unknown => {
        if (!isPlain(value)) {
            return value
        }
        const cached = proxies.get(value)
        if (cached) {
            return cached
        }
        const proxy = new Proxy(value, {
            get(target, key) {
                return wrap(Reflect.get(target, key))
            },
            set(target, key, next) {
                const raw = unwrap(next)
                const had = Object.prototype.hasOwnProperty.call(target, key)
                const old = Reflect.get(target, key)
                const ok = Reflect.set(target, key, raw)
                if (ok && (!had || !Object.is(old, raw))) {
                    notify(name)
                }
                return ok
            },
            deleteProperty(target, key) {
                const had = Object.prototype.hasOwnProperty.call(target, key)
                const ok = Reflect.deleteProperty(target, key)
                if (ok && had) {
                    notify(name)
                }
                return ok
            },
        })
        proxies.set(value, proxy)
        targets.set(proxy, value)
        return proxy
    }

    return wrap(initial) as T
}

// $state 객체의 필드 하나를 Store<T> 로 보여 준다.
// 원본에서 객체의 필드를 직접 읽고 쓰던 값(예: LoadingStatusState.text, saving.state)을 Store<T> 로 받는 코드에 연결할 때 쓴다.
export function fieldStore<O extends object, K extends keyof O>(obj: O, key: K): Store<O[K]> {
    return {
        get: () => obj[key],
        set: (value: O[K]) => {
            obj[key] = value
        },
    }
}
