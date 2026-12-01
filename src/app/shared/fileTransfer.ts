// 화면과 사용 사례가 파일 바이트를 주고받는 모양. 파일 고르기·내려받기·쓰기는 브라우저의 일이라 화면 계층이 하고, 사용 사례는 이 모양만 안다.

// 사용자가 브라우저에서 이미 고른 파일. 원본 selectSingleFile, selectMultipleFile, selectFileByDom 이 돌려주던 것에서 이름과 바이트만 쓴다.
// 원본: reference/src/ts/util.ts:44-99 (selectSingleFile, selectMultipleFile)
export interface PickedFile {
    name: string
    /** 브라우저가 알려 준 파일 종류(원본 File.type). 알려 주지 않았으면 없다. */
    type?: string
    data: Uint8Array
}

// 화면이 사용자에게 내려받게 할 파일.
// 원본: reference/src/ts/globalApi.svelte.ts:69 (downloadFile(name, dat))
export interface DownloadFile {
    name: string
    data: Uint8Array
}

/**
 * 백업 파일 바이트를 받아 가는 곳. 원본이 브라우저의 파일 쓰기 스트림(LocalWriter)으로 하던 자리다.
 * write 는 받은 순서대로 이어 붙인다. 다 쓰면 close 를 부른다.
 */
// 원본: reference/src/ts/globalApi.svelte.ts:1394-1454 (LocalWriter)
export interface ByteSink {
    write(data: Uint8Array): Promise<void>
    close(): Promise<void>
    /** 쓰다가 오류가 나면 부른다. 쓰던 파일을 정리한다. 없으면 부르지 않는다. */
    abort?(reason: unknown): Promise<void>
}

/**
 * 올려 받은 파일. 원본의 `file.size` 와 `file.stream()` 이다.
 * 전체를 메모리에 올리지 않고 조각으로 읽는다.
 */
// 원본: reference/src/ts/drive/backuplocal.ts:423-426
export interface ByteSource {
    /** 파일의 전체 바이트 수. 진행률(%)을 만드는 데 쓴다. */
    size: number
    chunks: AsyncIterable<Uint8Array>
}
