// 이름(키)으로 바이트 덩어리를 저장하고 읽는 곳.
// 키는 원본의 저장 키와 같은 문자열이다(예: "database/database.bin", "assets/<이름>.png").
export interface BlobStore {
    // 없으면 null
    get(key: string): Promise<Uint8Array | null>
    set(key: string, data: Uint8Array): Promise<void>
    remove(key: string): Promise<void>
    // prefix 로 시작하는 키 전부. prefix 가 없으면 전체
    keys(prefix?: string): Promise<string[]>
}
