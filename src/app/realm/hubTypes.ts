// 허브(Realm) 주소와 허브가 돌려주는 카드 정보의 타입.

// 허브 서버. 원본 Node 서버판은 브라우저가 '/hub-proxy' 로 보내면 서버가 이 주소로 대신 보냈다.
// 서버판은 서버가 이 주소로 바로 보낸다.
// 원본: reference/src/ts/characterCards.ts:26-32 (hubURL), reference/server/node/server.cjs:48, 987-994
export const HUB_URL = 'https://sv.risuai.xyz'

// 허브 서버로 가던 요청에 프록시가 붙이던 머리(origin = 허브 주소).
// 원본: reference/server/node/server.cjs:1004
export const HUB_PROXY_HEADERS = { origin: HUB_URL }

// 카드 내려받기 주소. 원본은 브라우저가 바로 불렀다.
// 원본: reference/src/ts/characterCards.ts:1888
export const REALM_DOWNLOAD_URL = 'https://realm.risuai.net/api/v1/download/dynamic/'

// 카드 올리기 페이지. 원본: reference/src/ts/characterCards.ts:1766
export const REALM_UPLOAD_PAGE_URL = 'https://realm.risuai.net/hub/realm/upload'

// 원본: reference/src/ts/characterCards.ts:1808-1827
export type hubType = {
    name: string
    desc: string
    download: string,
    id: string,
    img: string
    tags: string[],
    viewScreen: "none" | "emotion" | "imggen"
    hasLore: boolean
    hasEmotion: boolean
    hasAsset: boolean
    creator?: string
    creatorName?: string
    hot: number
    license: string
    authorname?: string
    original?: string
    type: string
    hidden?: boolean
}

// 허브 목록을 받을 때마다 갱신되는 값. 원본은 모듈 전역 hubAdditionalHTML 이었다.
// 허브 화면이 이 값을 읽는다. 허브 목록을 받는 함수들에 같은 객체를 넘긴다.
// 원본: reference/src/ts/characterCards.ts:1829
export interface HubSession {
    additionalHTML: string
}

export function createHubSession(): HubSession {
    return { additionalHTML: '' }
}
