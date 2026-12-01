// 플러그인이 장치(여기서는 서버)에 두는 저장소. 원본: reference/src/ts/plugins/pluginSafeClass.ts:1-101
//
// 원본은 브라우저의 localStorage(SafeLocalStorage)와 localforage 'plugin' 저장소(SafeLocalPluginStorage)에 `safe_plugin_<키>` 이름으로 저장한다.
// 여기서는 둘 다 BlobStore 에 둔다. 두 저장소는 원본처럼 서로 섞이지 않게 키 앞머리를 달리한다.
// 값은 SafeLocalStorage 는 글자(원본: localStorage 가 String(값)으로 바꿔 저장한다)로 쓴다.
// SafeLocalPluginStorage 는 원본 localforage 가 IndexedDB 에 구조화 복제로 넣는 것과 같게, 넣는 순간 structuredClone 으로 복제하고
// msgpackr(structuredClone 방식)로 바이트로 만든다. Uint8Array, Date, Map, Set 같은 값이 그 모양 그대로 돌아온다(JSON 이면 사라지거나 객체로 바뀐다).
// -0 은 0 으로 돌아온다(src/engine/tools/mcp/toolCallStore.ts 와 같은 한계).
//
// SafeIdbFactory(원본 79-101행)는 옮기지 않았다: 브라우저의 indexedDB 를 감싼 것이고, 플러그인 API 2.1 의 safeIdbFactory/indexedDB 에만 쓰인다
// (플러그인 API 3.0 의 목록에는 없다. reference/src/ts/plugins/apiV3/v3.svelte.ts 의 안전 저장소 항목은 pluginStorage, safeLocalStorage 뿐이다). 2.1 은 제외 기능이다.
import type { BlobStore } from '../../../ports/blobStore'
import { Packr, Unpackr, type MsgpackOptions } from '../../../shared/msgpack'

// 원본: pluginSafeClass.ts 의 `safe_plugin_` 접두어
const SAFE_PLUGIN_PREFIX = 'safe_plugin_'

// 원본의 localStorage 자리
export const SAFE_LOCAL_STORAGE_PREFIX = 'plugin_safe_local_storage/'
// 원본의 localforage 'plugin' 저장소 자리
export const SAFE_LOCAL_PLUGIN_STORAGE_PREFIX = 'plugin_local_storage/'

// 원본: reference/src/ts/plugins/pluginSafeClass.ts:9-48 (SafeLocalStorage)
// 원본은 동기 메서드와 length 속성이었다. 서버에서는 BlobStore 가 비동기라 모든 메서드가 Promise 를 돌려주고, length 는 함수다.
// 플러그인 API 3.0 도 원본에서 이미 이것을 Promise 와 length() 로 내보낸다(reference/src/ts/plugins/apiV3/risuai.d.ts:1139-1147).
export class SafeLocalStorage {
    constructor(private store: BlobStore) {}

    async getItem(key: string): Promise<string | null> {
        const data = await this.store.get(SAFE_LOCAL_STORAGE_PREFIX + SAFE_PLUGIN_PREFIX + key)
        return data ? new TextDecoder().decode(data) : null
    }
    async setItem(key: string, value: string): Promise<void> {
        await this.store.set(SAFE_LOCAL_STORAGE_PREFIX + SAFE_PLUGIN_PREFIX + key, new TextEncoder().encode(String(value)))
    }
    async removeItem(key: string): Promise<void> {
        await this.store.remove(SAFE_LOCAL_STORAGE_PREFIX + SAFE_PLUGIN_PREFIX + key)
    }
    //not a standard localStorage method, but useful
    async keys(): Promise<string[]> {
        const all = await this.store.keys(SAFE_LOCAL_STORAGE_PREFIX + SAFE_PLUGIN_PREFIX)
        return all.map((key) => key.substring((SAFE_LOCAL_STORAGE_PREFIX + SAFE_PLUGIN_PREFIX).length))
    }

    async key(index: number): Promise<string | null> {
        const safeKeys = await this.keys();
        return safeKeys[index] || null;
    }

    async clear(): Promise<void> {
        const keys = await this.keys();
        for (const key of keys) {
            await this.removeItem(key);
        }
    }

    async length(): Promise<number> {
        return (await this.keys()).length;
    }
}

// 원본: reference/src/ts/plugins/pluginSafeClass.ts:51-77 (SafeLocalPluginStorage)
export class SafeLocalPluginStorage {
    __classType = 'REMOTE_REQUIRED' as const;

    // MsgpackOptions 선언(src/shared/msgpackrNoEval.d.ts)에 structuredClone 이 없어 형만 맞춘다. 실제 옵션은 msgpackr 가 읽는다.
    private readonly packr = new Packr({ structuredClone: true } as unknown as MsgpackOptions)
    private readonly unpackr = new Unpackr({ structuredClone: true } as unknown as MsgpackOptions)

    constructor(private store: BlobStore) {}

    async getItem<T>(key: string): Promise<T | null> {
        const data = await this.store.get(SAFE_LOCAL_PLUGIN_STORAGE_PREFIX + SAFE_PLUGIN_PREFIX + key)
        if (!data) {
            return null
        }
        return this.unpackr.decode(data) as T | null
    }
    async setItem<T>(key: string, value: T): Promise<void> {
        //localforage 는 undefined 를 null 로 저장한다. 복제할 수 없는 값(함수 등)이면 DataCloneError 로 거부된다(IndexedDB put 과 같다).
        const snapshot = value === undefined ? null : structuredClone(value)
        // pack 의 결과 버퍼는 다음 pack 때 다시 쓰이므로 복사해 저장한다.
        await this.store.set(SAFE_LOCAL_PLUGIN_STORAGE_PREFIX + SAFE_PLUGIN_PREFIX + key, new Uint8Array(this.packr.encode(snapshot)))
    }
    async removeItem(key: string): Promise<void> {
        await this.store.remove(SAFE_LOCAL_PLUGIN_STORAGE_PREFIX + SAFE_PLUGIN_PREFIX + key)
    }
    async keys(): Promise<string[]> {
        const prefix = SAFE_LOCAL_PLUGIN_STORAGE_PREFIX + SAFE_PLUGIN_PREFIX
        const all = await this.store.keys(prefix)
        return all.map((key) => key.substring(prefix.length))
    }
    async clear(): Promise<void> {
        const keys = await this.keys();
        for (const key of keys) {
            await this.removeItem(key);
        }
    }
}
