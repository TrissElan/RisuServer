// 세이브 인코더·디코더가 쓰는 remote 블록 파일 저장소(RemoteBlockFiles)를 BlobStore 로 만든다.
import type { BlobStore } from '../../ports/blobStore'
import type { RemoteBlockFiles } from '../../formats/save/blockFormat'

// 원본: reference/src/ts/storage/risuSave.ts 의 forageStorage.keys / getItem / setItem 호출 자리(Node 서버판은 forageStorage 가 NodeStorage 다)
export function createRemoteFilesFromBlobStore(blobStore: BlobStore): RemoteBlockFiles {
    return {
        keys: () => blobStore.keys(),
        get: (fileName) => blobStore.get(fileName),
        set: (fileName, data) => blobStore.set(fileName, data),
    }
}
