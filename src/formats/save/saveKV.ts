/*
    SaveKV: 세이브 파일(RisuSave) 안에 저장되는 키-값 저장소.
    원본의 설명: 값은 JSON 이고, 이름 공간 하나가 `kv:<namespace>` 블록 하나다. 바뀐 이름 공간만 다시 인코딩한다.
    값은 JSON 문자열로 들고 있다가 블록에 그대로 끼워 넣는다.
*/

// 원본: reference/src/ts/storage/saveKV.ts:12
export type SaveKVEntry = { k: string, v: unknown }
// 원본: reference/src/ts/storage/saveKV.ts:14
export type SaveKVNamespaceData = { version: 1, entries: SaveKVEntry[] }
// 원본: reference/src/ts/storage/saveKV.ts:16
export type SaveKVData = Record<string, SaveKVNamespaceData>

// 원본: reference/src/ts/storage/saveKV.ts:19-23
export interface SaveKVSource {
    namespaces(): string[]
    /** 이름 공간 블록의 JSON 내용. 블록이 없어야 하면 null */
    encodeNamespace(ns: string): string | null
}

function parseNamespace(data: unknown): Map<string, string> {
    const entries = new Map<string, string>()
    const ns = data as Partial<SaveKVNamespaceData> | null
    for (const entry of Array.isArray(ns?.entries) ? ns.entries : []) {
        if (entry && typeof entry.k === 'string' && 'v' in entry) {
            entries.set(entry.k, JSON.stringify(entry.v) ?? 'null')
        }
    }
    return entries
}

function encodeNamespaceContent(entries: Map<string, string> | undefined): string | null {
    if (!entries || entries.size === 0) {
        return null
    }
    //저장된 값은 이미 올바른 JSON 이므로 그대로 끼워 넣는다.
    //배열로 둬서 삽입 순서를 지킨다(객체 키 "0" 같은 것은 순서가 바뀐다)
    const parts: string[] = []
    for (const [k, json] of entries) {
        parts.push(`{"k":${JSON.stringify(k)},"v":${json}}`)
    }
    return `{"version":1,"entries":[${parts.join(',')}]}`
}

// 원본: reference/src/ts/storage/saveKV.ts:49-138 (원본은 모듈 전역 `saveKV` 하나를 만들어 썼다. 여기서는 클래스만 내보내고 만드는 쪽이 인스턴스를 가진다)
export class SaveKVStore implements SaveKVSource {
    /** 이름 공간 -> 키 -> JSON 값 */
    private spaces = new Map<string, Map<string, string>>()
    private dirty = new Set<string>()
    private loadedOnce = false

    /** 지금 데이터베이스가 된 세이브 파일에서 읽은 KV 데이터로 전체 상태를 바꾼다. */
    load(data: SaveKVData | null | undefined) {
        //실행 중에 데이터를 바꾸는 경우(백업 복원): 돌고 있는 인코더가 옛 블록을 들고 있으므로
        //옛 이름 공간과 새 이름 공간을 모두 다시 인코딩해야 한다(비어 있게 된 것은 블록이 빠진다)
        const replacing = this.loadedOnce
        const previousNamespaces = this.namespaces()
        this.loadedOnce = true
        this.spaces.clear()
        this.dirty.clear()
        for (const [ns, nsData] of Object.entries(data ?? {})) {
            this.spaces.set(ns, parseNamespace(nsData))
        }
        if (replacing) {
            this.markDirty([...previousNamespaces, ...this.namespaces()])
        }
    }

    get<T = any>(ns: string, key: string): T | null {
        const json = this.spaces.get(ns)?.get(key)
        return json === undefined ? null : JSON.parse(json)
    }

    has(ns: string, key: string): boolean {
        return this.spaces.get(ns)?.has(key) ?? false
    }

    /** JSON 값을 저장한다. JSON 으로 못 나타내는 값(BigInt, 순환)은 던진다. */
    set(ns: string, key: string, value: unknown) {
        //undefined 와 함수는 JSON 왕복처럼 null 이 된다
        const json = JSON.stringify(value) ?? 'null'
        let entries = this.spaces.get(ns)
        if (!entries) {
            entries = new Map()
            this.spaces.set(ns, entries)
        }
        entries.set(key, json)
        this.dirty.add(ns)
    }

    delete(ns: string, key: string) {
        if (this.spaces.get(ns)?.delete(key)) {
            this.dirty.add(ns)
        }
    }

    keys(ns: string): string[] {
        return [...(this.spaces.get(ns)?.keys() ?? [])]
    }

    clear(ns: string) {
        const entries = this.spaces.get(ns)
        if (entries && entries.size > 0) {
            entries.clear()
            this.dirty.add(ns)
        }
    }

    namespaces(): string[] {
        return [...this.spaces.keys()]
    }

    hasDirty() {
        return this.dirty.size > 0
    }

    /** 마지막 호출 뒤 바뀐 이름 공간. 저장이 실패하면 markDirty 로 돌려준다 */
    takeDirty(): string[] {
        const dirty = [...this.dirty]
        this.dirty.clear()
        return dirty
    }

    markDirty(namespaces: string[]) {
        for (const ns of namespaces) {
            this.dirty.add(ns)
        }
    }

    encodeNamespace(ns: string): string | null {
        return encodeNamespaceContent(this.spaces.get(ns))
    }
}

// 원본: reference/src/ts/storage/saveKV.ts:141-147
export function saveKVSourceFromData(data: SaveKVData | null | undefined): SaveKVSource {
    const parsed = new Map(Object.entries(data ?? {}).map(([ns, nsData]) => [ns, parseNamespace(nsData)]))
    return {
        namespaces: () => [...parsed.keys()],
        encodeNamespace: (ns) => encodeNamespaceContent(parsed.get(ns)),
    }
}
