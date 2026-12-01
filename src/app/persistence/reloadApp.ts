// 앱을 처음부터 다시 불러오는 순서. 백업을 불러온 뒤 원본이 페이지를 다시 띄우던 일에 해당한다.
import type { ScreenRefresh } from '../../ports/screenRefresh'
import type { DbSaver } from './dbSaver'
import { loadData, type LoadDataDeps } from './loadData'

/**
 * 연결하는 쪽은 처음 실행 때 loadData 에 넘긴 것과 같은 deps(같은 db·kv·blobStore·presetTemplate·stores·hooks)를 넘긴다.
 * saver 는 start 를 다시 부를 수 있는 같은 저장기다.
 */
export interface ReloadAppDeps extends Omit<LoadDataDeps, 'saver'> {
    saver: Pick<DbSaver, 'start' | 'stop'>
    screenRefresh: Pick<ScreenRefresh, 'reloadGui'>
    /** 원본의 페이지 다시 불러오기가 돌던 플러그인을 전부 없애던 일. 연결하는 쪽이 넘긴다 */
    unloadAllPlugins(): Promise<void>
    /** 세션들의 화면 상태를 처음 값으로 되돌린다(로그인은 유지). 구현은 연결하는 쪽이 넘긴다 */
    resetSessionScreens(): void | Promise<void>
}

/**
 * 저장 반복을 멈추고, 플러그인을 내리고, 세션 화면 상태를 되돌리고, loadedStore 를 되돌린 뒤 loadData 를 그대로 다시 돌리고, 화면을 다시 그린다.
 * loadData 의 절차는 처음 실행 때와 같다(여기에 다시 적지 않는다).
 */
// 원본: reference/src/ts/drive/backuplocal.ts:611 (location.search = '' 로 페이지를 다시 띄움) → reference/src/ts/bootstrap.ts:56-272 (loadData)
// 페이지를 다시 띄우면 돌던 플러그인과 화면 상태가 모두 사라지므로, 서버판은 unloadAllPlugins 와 resetSessionScreens 로 같은 결과를 낸다.
export async function reloadApp(deps: ReloadAppDeps): Promise<void> {
    await deps.saver.stop()
    await deps.unloadAllPlugins()
    await deps.resetSessionScreens()
    deps.stores.loadedStore.set(false)
    await loadData(deps)
    deps.screenRefresh.reloadGui()
}
