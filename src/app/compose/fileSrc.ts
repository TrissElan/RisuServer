// 에셋을 화면이 바로 쓸 주소로 바꾼다. 원본: reference/src/ts/globalApi.svelte.ts:117-203 (getFileSrc)
// 원본의 서비스 워커 갈래(usingSw)가 돌려주던 주소 자리에 웹 계층의 에셋 주소(mediaUrl.asset)를 돌려준다. 파일 내용을 데이터 주소로 HTML 에 넣지 않는다.
import type { BlobStore } from '../../ports/blobStore'
import type { Logger } from '../../ports/logger'
import type { GetFileSrc } from '../characters/types'

export function createFileSrc(deps: { blobStore: BlobStore, logger: Logger, mediaUrl: { asset(key: string): string } }): GetFileSrc {
    return async (loc: string) => {
        try {
            const f = await deps.blobStore.get(loc)
            // 원본: Buffer.from(undefined) 는 던지고, 원본은 그 오류를 남기고 빈 글을 돌려준다
            if (f === null) {
                throw new TypeError('The first argument must be of type string or an instance of Buffer, ArrayBuffer, or Array or an Array-like Object. Received undefined')
            }
            return deps.mediaUrl.asset(loc)
        } catch (error) {
            deps.logger.error(error)
            return ''
        }
    }
}
