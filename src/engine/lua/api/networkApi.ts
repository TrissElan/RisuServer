// 네트워크 요청 API. lowLevel 권한이 필요하다.
import type { LuaApiScope, LuaDeclare } from './scope'

// 원본: reference/src/ts/process/scriptings.ts:344-411
export function declareNetworkApi(declare: LuaDeclare, scope: LuaApiScope): void {
    const { state, keys, deps, limiter } = scope

    declare('request', async (id: string, url: string) => {
        if (!keys.lowLevel.has(id)) {
            return
        }

        if (limiter.resetTime + 60000 < deps.clock.now()) {
            limiter.count = 0
            limiter.resetTime = deps.clock.now()
        }

        // 원본은 6번까지 허용한다(원본 결함이지만 그대로)
        if (limiter.count > 5) {
            return JSON.stringify({
                status: 429,
                data: 'Too many requests. you can request 5 times per minute',
            })
        }

        limiter.count++

        try {
            if (url.length > 120) {
                return JSON.stringify({
                    status: 413,
                    data: 'URL to large. max is 120 characters',
                })
            }

            if (!url.startsWith('https://')) {
                return JSON.stringify({
                    status: 400,
                    data: 'Only https requests are allowed',
                })
            }

            const bannedURL = [
                'https://realm.risuai.net',
                'https://risuai.net',
                'https://risuai.xyz',
            ]

            for (const burl of bannedURL) {
                if (url.startsWith(burl)) {
                    return JSON.stringify({
                        status: 400,
                        data: 'request to ' + url + ' is not allowed',
                    })
                }
            }

            // 원본: reference/src/ts/process/scriptings.ts:396-403
            const d = await state.env!.http.fetchNative(url, { method: 'GET' })
            const text = await d.text()
            return JSON.stringify({
                status: d.status,
                data: text,
            })
        } catch (error) {
            return JSON.stringify({
                status: 400,
                data: 'internal error',
            })
        }
    })
}
