// 에셋 저장. 원본: reference/src/ts/globalApi.svelte.ts:234-270 (saveAsset. Node 서버판은 forageStorage 에 쓴다)
import type { BlobStore } from '../../ports/blobStore'
import type { IdGenerator } from '../../ports/id'
import { hasher } from '../../shared/crypto'

// 돌려주는 값은 저장한 키 'assets/<id>.<확장자>' 이다. customId 가 비어 있지 않으면 그것을 id 로 쓰고, 아니면 내용의 해시(해시를 못 만들면 새 uuid)이다.
// fileName 의 마지막 '.' 뒤가 확장자이다(원본은 fileName 이 비어 있지 않으면 split('.').pop() 이라 점이 없으면 이름 전체가 확장자가 된다). 비어 있으면 png.
export function createAssetSaver(deps: { blobStore: BlobStore, ids: IdGenerator }): (data: Uint8Array, customId?: string, fileName?: string) => Promise<string> {
    return async (data, customId = '', fileName = '') => {
        let id = ''
        if (customId !== '') {
            id = customId
        } else {
            try {
                id = await hasher(data)
            } catch {
                id = deps.ids.uuid()
            }
        }
        let fileExtension = 'png'
        if (fileName && fileName.split('.').length > 0) {
            fileExtension = fileName.split('.').pop() as string
        }
        const form = `assets/${id}.${fileExtension}`
        await deps.blobStore.set(form, data)
        return form
    }
}
