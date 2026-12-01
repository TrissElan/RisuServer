import { localeLowerCase, localeUpperCase } from '../../shared/locale'
import type { StrongBanCache } from '../../ports/strongBanCache'
import type { TokenEncoder } from '../contracts/tokenizer'

export interface StrongBanDeps {
    tokenizeNum: TokenEncoder
    cache: StrongBanCache
    // ClientInfo.language
    language: string
}

// 원본: reference/src/ts/tokenizer.ts:491-542
export async function strongBan(deps: StrongBanDeps, data: string, bias: { [key: number]: number }): Promise<{ [key: number]: number }> {
    const { tokenizeNum, cache, language } = deps

    const cached = await cache.get('strongBan_' + data)
    if (cached) {
        return JSON.parse(cached)
    }
    // 원본 496 의 performance.now() 는 쓰지 않는 값이라 옮기지 않는다.
    if (data.length === 0) {
        // 원본: data[0] 이 undefined 라 TypeError 로 끝난다.
        throw new TypeError("Cannot read properties of undefined (reading 'toLocaleUpperCase')")
    }
    const charAlt = [
        data,
        data.trim(),
        localeUpperCase(data, language),
        localeLowerCase(data, language),
        localeUpperCase(data[0], language) + data.slice(1),
        localeLowerCase(data[0], language) + data.slice(1),
    ]

    const banChars = " !\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~“”‘’«»「」…–―※"
    const unbanChars: number[] = []

    for (const char of banChars) {
        unbanChars.push((await tokenizeNum(char))[0])
    }

    for (const char of banChars) {
        const encoded = await tokenizeNum(char)
        if (encoded.length > 0) {
            if (!unbanChars.includes(encoded[0])) {
                bias[encoded[0]] = -100
            }
        }
        for (const alt of charAlt) {
            const fchar = char

            const encoded = await tokenizeNum(alt + fchar)
            if (encoded.length > 0) {
                if (!unbanChars.includes(encoded[0])) {
                    bias[encoded[0]] = -100
                }
            }
            const encoded2 = await tokenizeNum(fchar + alt)
            if (encoded2.length > 0) {
                if (!unbanChars.includes(encoded2[0])) {
                    bias[encoded2[0]] = -100
                }
            }
        }
    }
    await cache.set('strongBan_' + data, JSON.stringify(bias))
    return bias
}
