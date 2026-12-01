// 다른 출처에서 온 요청을 거절하는 검사.
// Origin 머리가 있으면 Host(또는 허용 목록)와 같은 출처여야 한다. Origin 이 없으면 Sec-Fetch-Site 가 있을 때 same-origin·none 이어야 한다.

export interface OriginCheckInput {
    origin: string | undefined
    secFetchSite: string | undefined
    host: string | undefined
    allowedOrigins: readonly string[]
}

export function isOriginAllowed(input: OriginCheckInput): boolean {
    if (input.origin !== undefined) {
        if (input.origin === 'null') {
            return false
        }
        if (input.allowedOrigins.includes(input.origin)) {
            return true
        }
        let url: URL
        try {
            url = new URL(input.origin)
        } catch {
            return false
        }
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            return false
        }
        return input.host !== undefined && url.host.toLowerCase() === input.host.toLowerCase()
    }
    if (input.secFetchSite !== undefined) {
        return input.secFetchSite === 'same-origin' || input.secFetchSite === 'none'
    }
    return true
}
