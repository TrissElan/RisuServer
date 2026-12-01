// MobileGUI 스토어의 값 정하기.
// 원본: reference/src/ts/bootstrap.ts:249-251 — DB 를 읽은 뒤 한 번 `(db.betaMobileGUI && window.innerWidth <= 800) || VITE_RISU_LITE === 'TRUE'` 이면 MobileGUI 를 켠다(원본은 그 뒤 다시 계산하지 않는다. 설정 설명이 "새로고침이 필요합니다").
// 서버판: VITE_RISU_LITE 는 빌드 때 정해지는 값이고 운영 빌드에서는 거짓이다. window.innerWidth 는 ClientInfo 의 화면 너비이다.
// 세션을 만들 때의 화면 너비는 브라우저가 알려 주기 전의 값이라, 브라우저가 크기를 알려 줄 때(Session.updateClientInfo)와 DB 를 읽은 뒤(연결하는 쪽의 시작 값)에도 다시 정한다.
// 서버판이 원본과 다른 점: 원본은 한 번만 정하므로 창 크기를 바꿔도 화면이 바뀌지 않았지만, 서버판은 크기를 알릴 때마다 다시 정한다.
import type { Database } from '../../domain/database'
import type { ClientInfo } from '../../ports/clientInfo'

// 원본: reference/src/ts/bootstrap.ts:249
export function mobileGuiFor(db: Pick<Database, 'betaMobileGUI'> | null | undefined, clientInfo: ClientInfo): boolean {
    return Boolean(db?.betaMobileGUI) && clientInfo.screenWidth <= 800
}
