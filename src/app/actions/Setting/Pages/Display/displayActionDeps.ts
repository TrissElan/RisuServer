// 설정의 화면(Display) 쪽 동작들이 함께 받는 바깥 일. 최상위 연결(src/app/compose)이 채운다.
import type { ColorScheme } from '../../../../../domain/colorscheme'
import type { Database } from '../../../../../domain/database'
import type { CardAssetStore } from '../../../../../formats/card/common/interfaces'
import type { Logger } from '../../../../../ports/logger'
import type { LanguageTable } from '../../../../../shared/lang'
import type { SettingCatalogs } from '../../../../setting/catalog'
import type { SettingEnv } from '../../../../setting/env'
import type { Session } from '../../../../session/session'
import { updateColorScheme } from './colorSchemeOps'

export interface DisplayActionDeps {
    logger: Logger
    // 원본의 DBState.db
    getDatabase: () => Database
    // 지금 고른 언어의 표(원본의 모듈 전역 language)
    getLanguage: () => LanguageTable
    // 이 동작을 일으킨 세션을 위한 바깥 일 묶음(파일 고르기·내려받기, 글자 테마 적용)
    getEnv: (session: Session) => SettingEnv
    // 설정 항목 목록의 언어 표별 캐시(src/app/setting/catalog.ts). 연결하는 쪽이 createSettingCatalogs() 로 하나 만들어 넘긴다.
    catalogs: SettingCatalogs
    // 원본: reference/src/ts/storage/database.svelte.ts:1983 (saveImage = saveAsset)
    assets: Pick<CardAssetStore, 'saveAsset'>
    // 원본: reference/src/ts/gui/colorscheme.ts:290-300 (document.documentElement 에 --risu-theme-* CSS 변수를 쓰는 일). 브라우저의 일이다.
    // 서버가 정한 색 구성을 받는다(라이트 판이면 lite 색 구성). 연결된 브라우저가 없으면 연결하는 쪽이 버리거나 던진다.
    applyColorScheme: (session: Session, colorScheme: ColorScheme) => void
    // 원본: NotificationToggle.svelte:11-19 (navigator.permissions.query({name:'notifications'}). 지원하지 않으면 던진다)와 :20-28 (Notification.requestPermission())
    // 둘 다 브라우저에서만 되는 일이다. 연결하는 쪽은 규약의 notificationPermission 명령으로 결과를 받아 넘긴다.
    notificationPermission: {
        query(session: Session): Promise<'granted' | 'denied' | 'prompt'>
        request(session: Session): Promise<'granted' | 'denied' | 'default'>
    }
}

// 원본 updateColorScheme 를 이 세션 몫으로 부르는 함수를 만든다. 서버 몫(ColorSchemeTypeStore)을 하고 브라우저 몫을 넘긴다.
export function colorSchemeUpdater(deps: DisplayActionDeps, session: Session): () => void {
    return () => {
        const scheme = updateColorScheme(deps.getDatabase(), session.stores)
        if (scheme) {
            deps.applyColorScheme(session, scheme)
        }
    }
}
