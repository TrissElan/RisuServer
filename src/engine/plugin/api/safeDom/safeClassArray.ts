// 플러그인에 돌려주는 배열 감싸개. 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:424-439 (SafeClassArray)
export class SafeClassArray<T> {
    #items: T[];
    __classType = 'REMOTE_REQUIRED' as const;
    constructor(items: T[] = []) {
        this.#items = items;
    }
    at(index: number): T {
        return this.#items.at(index) as T;
    }
    length(): number {
        return this.#items.length;
    }
    push(item: T) {
        this.#items.push(item);
    }
}
