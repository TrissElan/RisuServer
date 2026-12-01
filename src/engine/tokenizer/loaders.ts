// 토크나이저 불러오기. 원본의 모듈 전역(tikParser, tokenizersTokenizer, tokenizersType, lastTikModel, gemmaTokenizer)을
// createTokenizerLoaders 가 돌려주는 객체 안의 닫힌 변수로 둔다.
// 원본: reference/src/ts/tokenizer.ts:292-315 의 geminiTokenizer 는 옮기지 않는다.
// 내보내지 않고 어디서도 부르지 않는 죽은 코드다.
import { Mutex } from '../../shared/mutex'
import type {
    LoadedTiktoken,
    LoadedTokenEncoder,
    TiktokenEncodingName,
    TokenIds,
    TokenizerBackends,
    WebTokenizerName,
} from '../../ports/tokenizer'

export interface TokenizerLoaders {
    tikJS(text: string, model?: TiktokenEncodingName): Promise<TokenIds>
    tokenizeWebTokenizers(text: string, type: WebTokenizerName): Promise<TokenIds>
    gemmaTokenize(text: string): Promise<TokenIds>
}

// 원본: reference/src/ts/tokenizer.ts:211-214, 253, 254-262, 264-290, 317-387
export function createTokenizerLoaders(backends: TokenizerBackends): TokenizerLoaders {
    let tikParser: LoadedTiktoken | null = null
    let lastTikModel: TiktokenEncodingName = 'cl100k_base'
    let webTokenizer: LoadedTokenEncoder | null = null
    let webType: WebTokenizerName | null = null
    let gemma: LoadedTokenEncoder | null = null

    // 동시 호출: 원본은 free() 뒤 await 하는 동안 다른 호출이 free 된 파서를 쓸 수 있다.
    // 서버에서는 여러 요청이 겹치므로 출력은 같게 두고 이 경합만 막는다.
    const tikMutex = new Mutex()
    const webMutex = new Mutex()
    const gemmaMutex = new Mutex()

    return {
        // 원본: reference/src/ts/tokenizer.ts:264-290
        tikJS(text: string, model: TiktokenEncodingName = 'cl100k_base'): Promise<TokenIds> {
            return tikMutex.runExclusive(async () => {
                if (!tikParser || lastTikModel !== model) {
                    tikParser?.free()
                    // 불러오기가 실패하면 tikParser 는 null 로 둬서 다음 호출이 다시 불러온다.
                    // 원본은 free 된 객체가 남는다. 이 차이는 실패 뒤의 재시도에서만 드러난다.
                    tikParser = null
                    tikParser = await backends.loadTiktoken(model)
                    lastTikModel = model
                }
                // 특수 토큰 모양의 글에서 encode 가 던지는 예외는 원본 라이브러리 동작이며 잡지 않는다.
                return tikParser.encode(text)
            })
        },
        // 원본: reference/src/ts/tokenizer.ts:317-387
        tokenizeWebTokenizers(text: string, type: WebTokenizerName): Promise<TokenIds> {
            return webMutex.runExclusive(async () => {
                if (type !== webType || !webTokenizer) {
                    // 옛 것은 dispose 하지 않는다(원본과 같음). 한 번에 하나만 들고 있는 것도 원본과 같다.
                    webTokenizer = await backends.loadWebTokenizer(type)
                    webType = type
                }
                return webTokenizer.encode(text)
            })
        },
        // 원본: reference/src/ts/tokenizer.ts:253-262
        gemmaTokenize(text: string): Promise<TokenIds> {
            return gemmaMutex.runExclusive(async () => {
                if (!gemma) {
                    gemma = await backends.loadGemmaTokenizer()
                }
                return gemma.encode(text)
            })
        },
    }
}
