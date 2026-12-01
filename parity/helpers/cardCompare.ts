// 내보낸 카드 파일을 풀어서 비교하는 도우미(원본 쪽 읽기 함수를 쓰지 않고 형식 그대로 푼다).
import { expect } from 'vitest'
import { expectSame } from './compare'
import { decodeTextChunks, listPngChunks, unpackRisum, unzipCharx } from './unpack'

export function firstDiff(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i
  return a.length === b.length ? -1 : n
}

export function expectBytesEqual(a: Uint8Array, b: Uint8Array, label: string): void {
  const d = firstDiff(a, b)
  if (d !== -1) {
    throw new Error(`${label}: 바이트가 다르다. 길이 A=${a.length} B=${b.length}, 처음 다른 위치 ${d} (A=${a[d]}, B=${b[d]})`)
  }
}

// PNG 풀기: 청크 이름 목록(순서), 글자 청크 해독
export function describePng(png: Uint8Array) {
  const { chunks, broken } = listPngChunks(png)
  return { chunkNames: chunks.map((c) => c.name), texts: decodeTextChunks(png), broken: broken ?? null }
}

// charx 풀기: zip 항목 이름(순서), card.json, module.risum 내용, x_meta, 에셋 바이트
export async function describeCharx(bytes: Uint8Array, decodeRPack: (b: Uint8Array) => Promise<Uint8Array>) {
  const { entries, names, prefix } = unzipCharx(bytes)
  const out: any = { names, prefixLength: prefix.length, files: {} as Record<string, any> }
  for (const n of names) {
    const data = entries[n]
    if (n === 'card.json') out.files[n] = { json: JSON.parse(Buffer.from(data).toString('utf-8')), rawText: Buffer.from(data).toString('utf-8') }
    else if (n === 'module.risum') out.files[n] = await unpackRisum(data, decodeRPack)
    else if (n.startsWith('x_meta/')) out.files[n] = { json: JSON.parse(Buffer.from(data).toString('utf-8')), rawText: Buffer.from(data).toString('utf-8') }
    else out.files[n] = { bytes: data }
  }
  return out
}

export async function expectSameCharx(a: Uint8Array, b: Uint8Array, decodeRPack: (b: Uint8Array) => Promise<Uint8Array>, label: string, omit: (o: any) => void = () => {}) {
  const da = await describeCharx(a, decodeRPack)
  const db = await describeCharx(b, decodeRPack)
  omit(da)
  omit(db)
  expectSame(da.names, db.names, `${label} zip 항목 이름`)
  expectSame(da, db, `${label} charx 내용`)
}
