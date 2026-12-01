// 쓰이지 않는 보관 항목을 지운다.
import type { Database } from '../../domain/database'
import { listColdDataKeys } from './keys'
import type { ColdStorageDeps } from './types'

// 원본: reference/src/ts/process/coldstorage.svelte.ts:252-270 (isNodeServer 갈래: 한 번에 지운다)
export async function cleanColdStorage(
    deps: Pick<ColdStorageDeps, 'pluginStorage' | 'store' | 'dialog' | 'logger'>,
    db: Pick<Database, 'characters' | 'pluginCustomStorage'>,
) {
    const actualUsedKeys = [...await listColdDataKeys(deps, db), ...deps.pluginStorage.protectedIds()]
    const allKeys = (await deps.store.list()).items
    const unusedKeys = allKeys.filter(k => !actualUsedKeys.includes(k))
    deps.logger.info('Cleaning cold storage, actual used keys:', actualUsedKeys, 'all keys:', allKeys, 'unused keys:', unusedKeys)

    await deps.store.remove(unusedKeys)

    deps.dialog.alertClear()
}
