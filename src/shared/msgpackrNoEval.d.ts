// 'msgpackr/index-no-eval' 는 타입 선언이 없어 여기서 한 번만 선언한다. 세이브·프리셋 형식이 쓰는 Packr, Unpackr, encode, decode 를 선언한다.
declare module 'msgpackr/index-no-eval' {
    export interface MsgpackOptions {
        useRecords?: boolean
        int64AsType?: 'bigint' | 'number' | 'string' | 'auto'
        structuredClone?: boolean
    }
    export class Packr {
        constructor(options?: MsgpackOptions)
        encode(value: any): Buffer
    }
    export class Unpackr {
        constructor(options?: MsgpackOptions)
        decode(messagePack: Uint8Array): any
    }
    export function encode(value: any): Buffer
    export function decode(messagePack: Uint8Array): any
}
