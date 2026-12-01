import { rpackMapBase64 } from './rpackMap'

// 원본: reference/src/ts/rpack/rpack_js.js:8-14 (initRPack: 파일을 내려받는 대신 상수에서 표를 만든다)
const mapData = new Uint8Array(Buffer.from(rpackMapBase64, 'base64'))
const encodeMap = mapData.slice(0, 256)
const decodeMap = mapData.slice(256, 512)

// 원본: reference/src/ts/rpack/rpack_js.js:16-23
export async function encodeRPack(data:Uint8Array) {
    let result = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) {
        result[i] = encodeMap[data[i]];
    }
    return result;
}

// 원본: reference/src/ts/rpack/rpack_js.js:24-31
export async function decodeRPack(data:Uint8Array) {
    let result = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) {
        result[i] = decodeMap[data[i]];
    }
    return result;
}
