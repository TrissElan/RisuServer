// 빈 DB 를 저장 형식으로 만들 때의 원본 교차 확인. 원본을 실제로 돌린다.
// 원본: reference/src/ts/storage/risuSave.ts 의 encodeRisuSave(737-746)와 decodeRisuSave(671-). 이 프로젝트: src/formats/save/encoder.ts 의 encodeRisuSave, src/formats/save/decoder.ts 의 decodeRisuSave.
// 확인하는 것: (1) 빈 DB {} 와 원본 setDatabase 로 정규화한 DB 를 두 인코더가 같은 바이트로 만드는지,
// (2) 그 바이트를 두 디코더가 읽을 때 같은 블록에서 같은 오류를 기록하는지('Error processing block ...').
import { describe, expect, it } from 'vitest'
import { decodeRisuSave as originalDecode, encodeRisuSave as originalEncode } from 'src/ts/storage/risuSave'
import { encodeRisuSave as projectEncode } from '../src/formats/save/encoder'
import { decodeRisuSave as projectDecode } from '../src/formats/save/decoder'
import { createPresetTemplate } from '../src/domain/preset'
import { normalizeDatabase } from '../src/domain/normalize'
import { prepareOriginalDb } from './helpers/originalDb'
import { runProject, toPlain } from './helpers/compare'

const BLOCK_ERROR = /^Error processing block /

// 원본 decodeRisuSave 가 console.error 로 남기는 블록 오류(글 첫 인자)를 모은다
async function originalDecodeErrors(data: Uint8Array): Promise<string[]> {
  const found: string[] = []
  const original = console.error
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && BLOCK_ERROR.test(args[0])) found.push(args[0])
  }
  try {
    await originalDecode(new Uint8Array(data))
  } finally {
    console.error = original
  }
  return found
}

// 이 프로젝트 디코더가 log.error 로 남기는 블록 오류를 모은다
async function projectDecodeErrors(data: Uint8Array): Promise<string[]> {
  const found: string[] = []
  await runProject(() => projectDecode(new Uint8Array(data), {
    presetTemplate: createPresetTemplate(),
    log: { error: (...args: unknown[]) => { if (typeof args[0] === 'string' && BLOCK_ERROR.test(args[0])) found.push(args[0]) } } as any,
  }))
  return found
}

describe('빈 DB 를 저장 형식으로 만들기: 원본과 같은지', () => {
  it('빈 DB {} 를 두 인코더가 같은 바이트로 만들고, 원본과 이 프로젝트가 같은 블록에서 같은 오류를 기록한다', async () => {
    const originalBytes = new Uint8Array(await originalEncode({} as any))
    const projectBytes = new Uint8Array(await runProject(() => projectEncode({} as any)))
    expect(projectBytes.length, '인코딩 크기').toBe(originalBytes.length)
    expect(Buffer.from(projectBytes).equals(Buffer.from(originalBytes)), '바이트가 같다').toBe(true)

    const originalErrors = await originalDecodeErrors(originalBytes)
    const projectErrors = await projectDecodeErrors(projectBytes)
    expect(originalErrors, "원본: 빈 블록 다섯 개의 오류를 기록한다").toEqual(["Error processing block preset:", "Error processing block modules:", "Error processing block loadouts:", "Error processing block plugins:", "Error processing block pluginStorage:"])
    expect(projectErrors).toEqual(originalErrors)
  })

  it('원본 setDatabase 로 정규화한 DB 를 원본 인코더와 이 프로젝트 인코더가 같은 바이트로 만들고, 디코더 오류도 같다', async () => {
    const db = await prepareOriginalDb({})
    const plain = toPlain(db)
    const originalBytes = new Uint8Array(await originalEncode(plain as any))
    const projectBytes = new Uint8Array(await runProject(() => projectEncode(plain as any)))
    expect(Buffer.from(projectBytes).equals(Buffer.from(originalBytes)), '정규화한 DB 의 바이트가 같다').toBe(true)

    const originalErrors = await originalDecodeErrors(originalBytes)
    const projectErrors = await projectDecodeErrors(projectBytes)
    expect(projectErrors).toEqual(originalErrors)
  })

  it('이 프로젝트의 정규화(normalizeDatabase)가 낸 DB 도 같은 바이트로 인코딩된다', async () => {
    const template = createPresetTemplate()
    const normalized = await runProject(() => normalizeDatabase({} as any, template))
    const projectBytes = new Uint8Array(await runProject(() => projectEncode(normalized as any)))
    const originalBytes = new Uint8Array(await originalEncode(toPlain(normalized) as any))
    expect(Buffer.from(projectBytes).equals(Buffer.from(originalBytes))).toBe(true)
  })
})
