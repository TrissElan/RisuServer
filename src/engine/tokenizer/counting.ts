import type { RisuChatParser } from '../contracts/cbs'
import type { TokenEncoder, TokenIds } from '../contracts/tokenizer'

// 원본: reference/src/ts/tokenizer.ts:389-392 (원본에서 부르는 곳은 없다)
export async function tokenizerChar(encode: TokenEncoder, char: { name: string; firstMessage: string; desc: string }): Promise<number> {
    const encoded = await encode(char.name + '\n' + char.firstMessage + '\n' + char.desc)
    return encoded.length
}

// 원본: reference/src/ts/tokenizer.ts:394-397
export async function tokenize(encode: TokenEncoder, data: string): Promise<number> {
    const encoded = await encode(data)
    return encoded.length
}

// 원본: reference/src/ts/tokenizer.ts:399-406
export async function tokenizeAccurate(encode: TokenEncoder, parse: RisuChatParser, data: string, consistantChar?: boolean): Promise<number> {
    data = parse(data.replace('{{slot}}', ''), {
        tokenizeAccurate: true,
        consistantChar: consistantChar,
    })
    const encoded = await encode(data)
    return encoded.length
}

// 원본: reference/src/ts/tokenizer.ts:486-489
export async function tokenizeNum(encode: TokenEncoder, data: string): Promise<TokenIds> {
    const encoded = await encode(data)
    return encoded
}
