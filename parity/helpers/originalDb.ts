// 원본 DB 상태 준비. 원본의 실제 경로(setDatabase, DBState)로 상태를 넣는다. 원본 함수를 가짜로 바꾸지 않는다.
import type { MemoryAssetStore } from './assetStore'

// 원본: reference/src/ts/storage/database.svelte.ts:30-729 (setDatabase 가 기본값을 채움), 358 (imageCompression ??= true)
// imageCompression 이 켜져 있으면 원본 compressImage 가 Image+canvas 로 손실 압축을 하는데 happy-dom 에서는 끝나지 않는다.
// 그래서 overrides 에 없으면 false 로 둔다(압축을 켜는 비교는 그림 가짜가 있을 때만).
export async function prepareOriginalDb(overrides: Record<string, any> = {}): Promise<any> {
  const mod = await import('src/ts/storage/database.svelte')
  mod.setDatabase({ ...overrides } as any)
  const db = mod.getDatabase()
  if (!('imageCompression' in overrides)) {
    db.imageCompression = false
  }
  return db
}

// 원본 AutoStorage 의 realStorage 자리에 가짜 저장소를 넣는다(원본 Init 이 NodeStorage 를 만들어 fetch 를 부르지 않게).
// 원본: reference/src/ts/storage/autoStorage.ts:180-
export async function installOriginalAssetStore(store: MemoryAssetStore): Promise<void> {
  const api = await import('src/ts/globalApi.svelte')
  api.forageStorage.realStorage = store.asForage()
  api.forageStorage.isAccount = false
}
