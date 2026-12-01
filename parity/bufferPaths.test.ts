// Buffer 경로 교차 확인: 원본이 브라우저에서 npm 'buffer' 로 하던 연산이 실제 가져오기 함수에서 이 프로젝트와 같은 결과를 내는지 본다.
// 원본: reference/src/ts/characterCards.ts (importCharacterProcess), storage/database.svelte.ts:2385- (importPreset), process/modules.ts (importModule, readModule)
// 원본 파일의 전역 Buffer 참조는 parity/plugins/referenceBrowserBuffer.ts 가 npm 'buffer' 로 바꿔 준다.
// 각 사례는 (1) 양쪽 결과가 같은지, (2) 손으로 구한 기대값이 이 프로젝트 결과에 맞는지 본다. 기대값은 npm buffer 의 규칙(node_modules/buffer/index.js)에서 구했다.
import { createHash } from 'node:crypto'
import crc32 from 'crc/crc32'
import * as fflate from 'fflate'
import { beforeEach, describe, expect, it } from 'vitest'
import { importModuleJson } from '../src/formats/module/moduleFile'
import { importPresetFile } from '../src/formats/preset/presetFile'
import { createPresetTemplate } from '../src/domain/preset'
import { normalizeDatabase } from '../src/domain/normalize'
import { convertExternalLorebook } from '../src/engine/lorebook/externalLorebook'
import { MemoryAssetStore } from './helpers/assetStore'
import {
  makePng,
  originalImportCard,
  originalOutcome,
  projectImportCard,
  projectOutcome,
  withFixedTime,
} from './helpers/cardRun'
import { expectSame, runProject, toPlain } from './helpers/compare'
import { parityIds } from './helpers/ids'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { alertMark, expectNoAlertError, installAlertFake, queueFileChoice } from './helpers/ui'

beforeEach(async () => {
  await installAlertFake()
  parityIds.reset()
})

const enc = (s: string) => new TextEncoder().encode(s)
const cat = (...parts: (string | number[])[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? Array.from(enc(p)) : p)))
const jsonBytes = (o: unknown) => enc(JSON.stringify(o))
const b64 = (o: unknown) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o), 'utf-8').toString('base64')

const v2Card = (extra: Record<string, any> = {}, risuai: Record<string, any> = {}) => ({
  spec: 'chara_card_v2',
  spec_version: '2.0',
  data: {
    name: '손으로 만든 v2',
    description: '설명',
    personality: '',
    scenario: '',
    first_mes: '안녕',
    mes_example: '',
    creator_notes: '',
    system_prompt: '',
    post_history_instructions: '',
    alternate_greetings: [],
    tags: [],
    creator: '',
    character_version: '1',
    extensions: { risuai },
    ...extra,
  },
})

const v3Card = (extra: Record<string, any> = {}) => ({
  spec: 'chara_card_v3',
  spec_version: '3.0',
  data: {
    name: '손으로 만든 v3',
    description: '설명',
    personality: '',
    scenario: '',
    first_mes: '안녕',
    mes_example: '',
    creator_notes: '',
    system_prompt: '',
    post_history_instructions: '',
    alternate_greetings: [],
    tags: [],
    creator: '',
    character_version: '1',
    extensions: {},
    group_only_greetings: [],
    assets: [],
    ...extra,
  },
})

// 카드 JSON 에서 MARK 자리에 날 바이트를 끼운 바이트열을 만든다(앞뒤 조각은 TextEncoder 로 만든다).
const MARK = '@@MARK@@'
function withRawBytes(card: unknown, raw: number[]): Uint8Array {
  const [head, tail] = JSON.stringify(card).split(MARK)
  return cat(head, raw, tail)
}

// 카드 비교: 결과 표시가 같고, 'imported' 이면 캐릭터 전체가 같다. 그리고 이 프로젝트가 가져온 캐릭터를 돌려준다.
async function readBoth(name: string, data: Uint8Array, label: string, store?: { o: MemoryAssetStore; p: MemoryAssetStore }) {
  const o = await originalImportCard(name, data, store?.o ?? new MemoryAssetStore())
  const p = await projectImportCard(name, data, store?.p ?? new MemoryAssetStore())
  const oo = originalOutcome(o)
  const po = projectOutcome(p)
  expect(po, `${label}: 읽기 결과 종류(원본=${oo})`).toBe(oo)
  if (oo === 'imported') expectSame(o.character, (p.result as any).character, label)
  return { oo, po, original: o, project: p }
}

// tEXt 값을 UTF-8 로 쓰는 PNG 글자 청크 끼우기(parity/helpers/cardRun.ts 의 pngWithText 는 latin1 로 쓰므로 쓰지 않는다)
function pngWithUtf8Text(png: Uint8Array, key: string, value: string): Uint8Array {
  let pos = 8
  let iend = -1
  while (pos < png.length) {
    const len = png[pos] * 0x1000000 + png[pos + 1] * 0x10000 + png[pos + 2] * 0x100 + png[pos + 3]
    const type = String.fromCharCode(png[pos + 4], png[pos + 5], png[pos + 6], png[pos + 7])
    if (type === 'IEND') {
      iend = pos
      break
    }
    pos += 12 + len
  }
  if (iend < 0) throw new Error('IEND 없음')
  const body = cat(key, [0], value)
  const typeBytes = enc('tEXt')
  const len = new Uint8Array(4)
  new DataView(len.buffer).setUint32(0, body.length)
  const crc = new Uint8Array(4)
  new DataView(crc.buffer).setUint32(0, crc32(Buffer.from(cat('tEXt', Array.from(body)))) >>> 0)
  return cat(Array.from(png.slice(0, iend)), Array.from(len), Array.from(typeBytes), Array.from(body), Array.from(crc), Array.from(png.slice(iend)))
}

describe('JSON 카드의 UTF-8 바이트 -> 문자열 (원본 characterCards.ts:72)', () => {
  it('이름에 끊긴 3바이트 [E3 81] 이 들어 있다', async () => {
    await withFixedTime(async () => {
      const data = withRawBytes(v2Card({ name: `A${MARK}B` }), [0xe3, 0x81])
      const r = await readBoth('a.json', data, 'E3 81')
      expect(r.oo).toBe('imported')
      // E3 은 셋째 바이트가 'B' 라 U+FFFD 하나, 81 은 홀로 있어 U+FFFD 하나(npm buffer utf8Slice)
      expect((r.project.result as any).character.name).toBe('A\uFFFD\uFFFDB')
    })
  })

  it('이름에 끊긴 4바이트 [F0 9F 98] 이 들어 있다', async () => {
    await withFixedTime(async () => {
      const data = withRawBytes(v2Card({ name: `A${MARK}B` }), [0xf0, 0x9f, 0x98])
      const r = await readBoth('a.json', data, 'F0 9F 98')
      expect(r.oo).toBe('imported')
      // F0 은 4바이트 시작인데 넷째 바이트가 'B' 라 U+FFFD 하나, 9F 와 98 은 홀로 있는 이어짐 바이트라 각각 U+FFFD 하나
      expect((r.project.result as any).character.name).toBe('A\uFFFD\uFFFD\uFFFDB')
    })
  })
})

describe('PNG 카드의 base64 -> 바이트 (원본 characterCards.ts:253,342)', () => {
  it('chara 값 중간에 허용되지 않는 글자 U+0141 이 끼어 있어도 지우고 읽는다', async () => {
    await withFixedTime(async () => {
      const card = v2Card()
      const good = b64(card)
      const dirty = good.slice(0, 4) + 'Ł' + good.slice(4)
      const png = pngWithUtf8Text(await makePng(21, 22, 23, 3, 3), 'chara', dirty)
      const r = await readBoth('a.png', png, 'chara 에 U+0141')
      expect(r.oo).toBe('imported')
      expect((r.project.result as any).character.name).toBe('손으로 만든 v2')
    })
  })
})

describe('카드 에셋의 base64 -> 바이트 (원본 characterCards.ts:819,930)', () => {
  it('v2 emotions 의 base64 에 U+0141 이 끼어 있다', async () => {
    await withFixedTime(async () => {
      const data = jsonBytes(v2Card({}, { emotions: [['happy', 'QUJDŁREVG']] }))
      const stores = { o: new MemoryAssetStore(), p: new MemoryAssetStore() }
      const r = await readBoth('a.json', data, 'emotions', stores)
      expect(r.oo).toBe('imported')
      // 허용 밖 글자를 지우면 'QUJDREVG' 이고 이것은 바이트 [65..70]
      const hash = createHash('sha256').update(Uint8Array.from([65, 66, 67, 68, 69, 70])).digest('hex')
      const c = (r.project.result as any).character
      expect(c.emotionImages[0][1]).toBe(`assets/${hash}.png`)
      expect(Array.from(stores.p.map.get(`assets/${hash}.png`) ?? [])).toEqual([65, 66, 67, 68, 69, 70])
    })
  })

  it('v3 assets 의 data: URI base64 에 U+0141 이 끼어 있다', async () => {
    await withFixedTime(async () => {
      const data = jsonBytes(v3Card({ assets: [{ type: 'x-risu-asset', uri: 'data:image/png;base64,QUJDŁREVG', name: 'd1', ext: 'png' }] }))
      await readBoth('a.json', data, 'v3 data URI')
    })
  })
})

// ---- 프리셋 ----
describe('프리셋 JSON 의 UTF-8 바이트 -> 문자열 (원본 database.svelte.ts:2408)', () => {
  it('이름에 끊긴 3바이트 [E3 81] 이 들어 있다', async () => {
    const { originalDbModule } = await loadOriginalDb()
    const data = cat('{"name":"P', [0xe3, 0x81], 'Q","temperature":5}')
    const db = await prepareOriginalDb()
    db.botPresets = []
    const mark = alertMark()
    await originalDbModule.importPreset({ name: 'in.json', data: new Uint8Array(data) })
    expectNoAlertError(mark)
    const o = toPlain(db.botPresets[db.botPresets.length - 1])
    // 원본은 setDatabase 가 공유 프리셋 틀의 이름을 바꾸므로 이 프로젝트도 같은 틀 객체를 normalizeDatabase 에 넘긴다(AGENTS.md).
    const template = createPresetTemplate()
    await runProject(() => normalizeDatabase({} as any, template))
    const p = toPlain(await runProject(() => importPresetFile({ name: 'in.json', data: new Uint8Array(data) }, template)))
    expectSame(o, p, '프리셋 JSON')
    expect(p.name).toBe('P\uFFFD\uFFFDQ')
  })
})

async function loadOriginalDb() {
  return { originalDbModule: await import('src/ts/storage/database.svelte') }
}

// ---- 모듈 ----
describe('모듈 JSON 의 UTF-8 바이트 -> 문자열 (원본 modules.ts:299)', () => {
  it('이름에 끊긴 3바이트 [E3 81] 이 들어 있다', async () => {
    await withFixedTime(async () => {
      const data = cat('{"type":"risuModule","name":"M', [0xe3, 0x81], 'N","id":"x","description":""}')
      const mod = await import('src/ts/process/modules')
      const db = await prepareOriginalDb({ imageCompression: false })
      db.modules = []
      await installOriginalAssetStore(new MemoryAssetStore())
      parityIds.reset()
      queueFileChoice('m.json', new Uint8Array(data))
      await mod.importModule()
      expect(db.modules.length).toBe(1)
      const o = toPlain(db.modules[db.modules.length - 1])
      parityIds.reset()
      const r = importModuleJson(new Uint8Array(data), { newId: () => parityIds.next(), convertExternalLorebook })
      if (r.kind !== 'module') throw new Error('module 이 아님: ' + r.kind)
      expectSame(o, toPlain(r.module), '모듈 JSON')
      expect(r.module.name).toBe('M\uFFFD\uFFFDN')
    })
  })
})

// ---- 잘린 module.risum 이 든 charx ----
describe('잘린 module.risum 이 든 charx: 끝을 넘는 읽기 오류 (원본 modules.ts:128-132)', () => {
  const cases: [string, number[]][] = [
    ['길이 4바이트가 모자람', [111, 0, 10, 0]],
    ['버전 바이트가 없음', [111]],
  ]
  it.each(cases)('%s', async (_label, risum) => {
    await withFixedTime(async () => {
      const data = fflate.zipSync({ 'card.json': jsonBytes(v3Card()), 'module.risum': new Uint8Array(risum) })
      const expected = 'threw RangeError: Trying to access beyond buffer length'
      const o = await originalImportCard('broken.charx', data, new MemoryAssetStore())
      const p = await projectImportCard('broken.charx', data, new MemoryAssetStore())
      expect(originalOutcome(o)).toBe(expected)
      expect(projectOutcome(p)).toBe(expected)
    })
  })
})
