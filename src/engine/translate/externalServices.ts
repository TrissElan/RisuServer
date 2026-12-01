// 바깥 번역 서비스(DeepL, DeepLX, 구글)로 글 한 덩어리를 번역한다.
// 실패는 'ERR::' 로 시작하는 글로 돌려주는 것이 원본 규칙이다(runTranslator 가 알린다).
import { localeUpperCase } from '../../shared/locale'
import type { TranslateArg, TranslatorDeps } from './types'

// 원본: reference/src/ts/translator/translator.ts:33 (waitTrans). 모듈 전역 변수였다. 만드는 함수가 돌려주는 객체 안에 둔다.
export interface DeepLXWaitState {
    waitTrans: number
}

// 원본: reference/src/ts/translator/translator.ts:127-146
export async function translateDeepL(deps: TranslatorDeps, text: string, arg: TranslateArg): Promise<string> {
    const db = deps.getDatabase()
    const body = {
        text: [text],
        target_lang: localeUpperCase(arg.to, deps.clientInfo.language),
    }
    let url = db.deeplOptions.freeApi ? "https://api-free.deepl.com/v2/translate" : "https://api.deepl.com/v2/translate"
    const f = await deps.http.globalFetch(url, {
        headers: {
            "Authorization": "DeepL-Auth-Key " + db.deeplOptions.key,
            "Content-Type": "application/json"
        },
        body: body
    })

    if (!f.ok) {
        return 'ERR::DeepL API Error' + (await f.data)
    }
    return f.data.translations[0].text
}

// 원본: reference/src/ts/translator/translator.ts:147-179
export async function translateDeepLX(deps: TranslatorDeps, wait: DeepLXWaitState, text: string, arg: TranslateArg): Promise<string> {
    const db = deps.getDatabase()
    if (!db.noWaitForTranslate) {
        if (wait.waitTrans - deps.clock.now() > 0) {
            const waitTime = wait.waitTrans - deps.clock.now()
            wait.waitTrans = deps.clock.now() + 3000
            await deps.sleep(waitTime)
        }
    }

    let url = db.deeplXOptions.url ?? 'http://localhost:1188'

    if (url.endsWith('/')) {
        url = url.slice(0, -1)
    }

    if (!url.endsWith('/translate')) {
        url += '/translate'
    }

    let headers: { [key: string]: string } = { "Content-Type": "application/json" }

    const body = {
        text: text,
        target_lang: localeUpperCase(arg.to, deps.clientInfo.language),
        source_lang: localeUpperCase(arg.from, deps.clientInfo.language),
    }

    if (db.deeplXOptions.token.trim() !== '') { headers["Authorization"] = "Bearer " + db.deeplXOptions.token }

    //Since the DeepLX API is non-CORS restricted, we can use the plain fetch function
    const f = await deps.http.globalFetch(url, { method: "POST", headers: headers, body: body, plainFetchForce: true })

    if (!f.ok) { return 'ERR::DeepLX API Error' + (await f.data) }

    return f.data.data
}

// 원본: reference/src/ts/translator/translator.ts:188-241 (구글 번역: 실험용 모바일 페이지, 없으면 translate_a/single)
export async function translateGoogle(deps: TranslatorDeps, text: string, arg: TranslateArg): Promise<string> {
    const db = deps.getDatabase()
    if (db.useExperimentalGoogleTranslator) {

        // 원본: const hqAvailable = isTauri || isNodeServer || userScriptFetch. Node 서버판은 isNodeServer 가 참이라 항상 참이다.
        try {
            const ua = deps.getUserAgent()
            const d = await deps.http.globalFetch(`https://translate.google.com/m?tl=${arg.to}&sl=${arg.from}&q=${encodeURIComponent(text)}`, {
                headers: {
                    "User-Agent": ua,
                    "Accept": "*/*",
                },
                method: "GET",
            })
            const dom = deps.htmlCodec.parse(d.data)
            const result = dom.querySelector('.result-container')?.textContent?.trim()
            if (result) {
                return result
            }
        } catch (error) {

        }
    }


    const url = `https://${arg.host}/translate_a/single?client=gtx&dt=t&sl=${db.translatorInputLanguage}&tl=${arg.to}&q=` + encodeURIComponent(text)

    // 원본은 브라우저의 fetch 를 직접 불렀다. 서버가 같은 GET 요청을 보낸다.
    const f = await deps.http.fetchNative(url, {

        method: "GET",

    })

    const res = await f.json()

    if (typeof (res) === 'string') {

        return res as unknown as string

    }

    if ((!res[0]) || res[0].length === 0) {
        return text
    }

    const result = (res[0].map((s: any) => s[0]).filter(Boolean).join('') as string).replace(/\* ([^*]+)\*/g, '*$1*').replace(/\*([^*]+) \*/g, '*$1*')
    return result
}
