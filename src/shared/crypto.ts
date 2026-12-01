import { BrowserBuffer } from './browserBuffer'
import { asBuffer } from './text'

// 원본: reference/src/ts/util.ts:378-401
export async function encryptBuffer(data:Uint8Array, keys:string){
    // hash the key to get a fixed length key value
    const keyArray = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(keys))

    const key = await globalThis.crypto.subtle.importKey(
        "raw",
        keyArray,
        "AES-GCM",
        false,
        ["encrypt", "decrypt"]
    )

    // use web crypto api to encrypt the data
    const result = await globalThis.crypto.subtle.encrypt(
        {
            name: "AES-GCM",
            iv: new Uint8Array(12),
        },
        key,
        asBuffer(data)
    )

    return result
}

// 원본: reference/src/ts/util.ts:403-426
export async function decryptBuffer(data:Uint8Array, keys:string){
    // hash the key to get a fixed length key value
    const keyArray = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(keys))

    const key = await globalThis.crypto.subtle.importKey(
        "raw",
        keyArray,
        "AES-GCM",
        false,
        ["encrypt", "decrypt"]
    )

    // use web crypto api to encrypt the data
    const result = await globalThis.crypto.subtle.decrypt(
        {
            name: "AES-GCM",
            iv: new Uint8Array(12),
        },
        key,
        asBuffer(data)
    )

    return result
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1031-1033
export async function hasher(data:Uint8Array){
    return BrowserBuffer.from(await globalThis.crypto.subtle.digest("SHA-256", data as any)).toString('hex');
}
