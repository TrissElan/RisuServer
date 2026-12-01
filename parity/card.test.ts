// 캐릭터 카드 교차 확인: 원본(reference/src/ts/characterCards.ts, process/processzip.ts)의 exportCharacterCard·importCharacterProcess 를 실제로 실행해
// 이 프로젝트(src/formats/card)와 비교한다.
// (A) 원본 내보내기 -> 이 프로젝트 읽기 == 원본이 같은 파일을 읽은 결과
// (B) 이 프로젝트 내보내기 -> 원본 읽기 == 이 프로젝트가 같은 파일을 읽은 결과
// (C) 같은 입력을 양쪽이 내보낸 파일 비교(청크·zip 항목·JSON·전체 바이트)
// (D) 같은 파일을 양쪽이 읽은 결과(합성 파일, example 파일)
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as fflate from 'fflate'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBlankChar } from '../src/domain/characterLookup'
import { MemoryAssetStore } from './helpers/assetStore'
import { describeCharx, describePng, expectBytesEqual } from './helpers/cardCompare'
import type { OmitRule } from './helpers/compare'
import { diffPaths, expectSame, omitPaths, toPlain } from './helpers/compare'
import { exampleFiles, isBigExample } from './helpers/examples'
import { prepareImage, prepareStoreImages } from './helpers/imageFake'
import { noneImageBytes } from './helpers/projectDeps'
import { installAlertFake } from './helpers/ui'
import { buildCharacterFixtures } from './fixtures/characters'
import type { CharFixture } from './fixtures/characters'
import {
  errorsOf,
  originalExportCard,
  originalOutcome,
  projectOutcome,
  makePng,
  expectAnswersUsed,
  originalImportCard,
  pngWithText,
  projectExportCard,
  projectImportCard,
  withFixedTime,
} from './helpers/cardRun'
import { parityIds } from './helpers/ids'

const NONE = noneImageBytes()
const decodeRPack = async (b: Uint8Array) => (await import('src/ts/rpack/rpack_js')).decodeRPack(b)

// ---- 빼는 필드(3.4). 같아지면 빼지 않는다. 다를 때만 확인한 사실과 함께 적는다. ----
const OMIT_IMPORTED: OmitRule[] = []

beforeEach(async () => {
  await installAlertFake()
  parityIds.reset()
})

const fixtures: CharFixture[] = await buildCharacterFixtures()

interface Combo {
  label: string
  type: 'png' | 'json' | 'charx' | 'charxJpeg'
  spec: 'v2' | 'v3'
  ext: string
}
const COMBOS: Combo[] = [
  { label: 'png v2', type: 'png', spec: 'v2', ext: '.png' },
  { label: 'png v3', type: 'png', spec: 'v3', ext: '.png' },
  { label: 'json v3', type: 'json', spec: 'v3', ext: '.json' },
  { label: 'json v2', type: 'json', spec: 'v2', ext: '.json' },
  { label: 'charx v3', type: 'charx', spec: 'v3', ext: '.charx' },
  { label: 'charxJpeg v3', type: 'charxJpeg', spec: 'v3', ext: '.jpeg' },
]

function needFake(fx: CharFixture, c: Combo, compression = false): boolean {
  return !!fx.needsImageFake || c.type === 'charxJpeg' || compression
}

// 양쪽이 같은 입력을 내보낸다. 각자 저장소의 복사본을 쓴다.
async function exportBoth(fx: CharFixture, c: Combo, opt: { compression?: boolean; imageFake?: boolean } = {}) {
  const imageFake = opt.imageFake ?? needFake(fx, c, opt.compression)
  const sa = fx.store.clone()
  const sb = fx.store.clone()
  if (imageFake) {
    await prepareStoreImages(sa, [NONE])
  }
  const o = await originalExportCard(fx.char, c.type, c.spec, sa, { compression: opt.compression, imageFake })
  expect(errorsOf(o.alerts), `${fx.id} ${c.label}: 원본 내보내기 오류`).toEqual([])
  const p = await projectExportCard(fx.char, c.type, c.spec, sb, { compression: opt.compression, imageFake })
  const oData = c.type === 'json' ? o.download!.data : o.bytes!
  const oName = c.type === 'json' ? o.download!.name : null
  return { o, p, oData, oName, imageFake }
}

// 같은 파일을 양쪽이 읽은 결과가 같아야 한다. 결과의 종류(만든 캐릭터, 오류 알림, 던진 오류, 아무것도 안 만듦)가 먼저 같아야 한다.
// expected 가 'any' 가 아니면 원본의 결과 종류가 그것이어야 한다(기본은 캐릭터가 만들어짐).
// 준비한 답은 양쪽 모두 남김없이 쓰여야 한다(기본 'exact' 모드). 남으면 '준비한 답이 쓰이지 않았다' 로 실패한다.
// 'byOriginal' 모드는 example 파일 읽기 전용이다. 파일마다 확인창이 뜨는지 미리 알 수 없으므로, 원본에 답을 모두 주고 원본이 실제로 쓴 개수 k 를 센 뒤
// 이 프로젝트에는 앞의 k 개만 주어 이 프로젝트 쪽 남은 답이 0 인지 본다(원본이 안 쓴 답은 검사하지 않는다. 이 프로젝트가 더 묻으면 답이 없어 오류로 드러난다).
async function readBoth(
  name: string,
  data: Uint8Array,
  label: string,
  answers: string[] = [],
  expected: string = 'imported',
  opt: { answerMode?: 'exact' | 'byOriginal' } = {},
) {
  const mode = opt.answerMode ?? 'exact'
  const o = await originalImportCard(name, data, new MemoryAssetStore(), { answers: [...answers] })
  const usedByOriginal = answers.length - o.leftAnswers
  const p = await projectImportCard(name, data, new MemoryAssetStore(), { answers: mode === 'byOriginal' ? answers.slice(0, usedByOriginal) : [...answers] })
  const oo = originalOutcome(o)
  const po = projectOutcome(p)
  expect(po, `${label}: 읽기 결과 종류(원본=${oo})`).toBe(oo)
  if (mode === 'exact') expectAnswersUsed(label, { original: o.leftAnswers, project: p.leftAnswers })
  else expect(p.leftAnswers, `${label}: 이 프로젝트 쪽에 준 답(원본이 쓴 ${usedByOriginal}개)이 쓰이지 않았다`).toBe(0)
  if (expected !== 'any') expect(oo, `${label}: 기대한 결과 종류`).toBe(expected)
  if (oo === 'imported') {
    const pc = (p.result as any).character
    expectSame(omitPaths(o.character, OMIT_IMPORTED), omitPaths(pc, OMIT_IMPORTED), label)
  }
  return { o, p, outcome: oo }
}

// json 은 에셋 내용을 담지 않아 에셋이 있는 v2 json 은 원본도 다시 읽지 못한다(양쪽 결과 종류가 같은지만 본다).
// lowLevelAccess 확인창: v3 카드만 확인창이 뜬다. createBaseV3 가 risuai.lowLevelAccess 를 넣고(reference/src/ts/characterCards.ts:1704),
// 읽을 때 importCharacterCardSpec 이 확인창을 띄워 거절하면 false 를 돌려준다(969-973). v2 는 createBaseV2(1202-1297)의 risuai 에 lowLevelAccess 가 없어(1263-1281) 확인창이 뜨지 않는다.
function hasLowLevelAsk(fx: CharFixture, c: Combo): boolean {
  return fx.id === 'lowLevel' && c.spec === 'v3'
}
function answerSetsFor(fx: CharFixture, c: Combo): string[][] {
  return hasLowLevelAsk(fx, c) ? [['yes'], ['no']] : [[]]
}
function expectedOutcome(fx: CharFixture, c: Combo, answers: string[]): string {
  if (hasLowLevelAsk(fx, c) && answers[0] === 'no') {
    // png v3: importCharacterProcess 끝(392-395)이 캐릭터를 넣지 않고 끝난다. charx v3, charxJpeg v3: charx 갈래(167-172)가 캐릭터를 넣지 않고 끝난다.
    // json v3: importCharacterCardSpec 이 false 면 옛 형식 검사(77-84)로 가는데 v3 카드는 맨 위에 name/description/first_mes 가 없어 alertError(noData).
    return c.type === 'json' ? 'error noData' : 'none'
  }
  if (fx.id === 'assets' && c.type === 'json' && c.spec === 'v2') return 'any'
  return 'imported'
}
// v2 로 내보낸 lowLevel 카드는 확인창 없이 읽히고, 읽은 캐릭터의 lowLevelAccess 는 false 다(원본 characterCards.ts:1063 의 `?? false`).
function expectV2LowLevelFalse(fx: CharFixture, c: Combo, o: { character?: any }, label: string): void {
  if (fx.id === 'lowLevel' && c.spec === 'v2') expect(o.character?.lowLevelAccess, `${label}: v2 로 읽은 lowLevelAccess`).toBe(false)
}

describe('createBlankChar', () => {
  it('원본 createBlankChar 와 이 프로젝트 createBlankChar 가 (식별자 빼고) 같다', async () => {
    const orig = await import('src/ts/characters')
    parityIds.reset()
    const o = toPlain(orig.createBlankChar())
    parityIds.reset()
    const p = toPlain(createBlankChar(() => parityIds.next()))
    expectSame(o, p, 'createBlankChar')
  })
})

describe('(C) 내보낸 파일 비교', () => {
  for (const fx of fixtures) {
    for (const c of COMBOS) {
      it(`${fx.id} ${c.label}`, async () => {
        await withFixedTime(async () => {
          const { p, oData, oName } = await exportBoth(fx, c)
          if (c.type === 'json') {
            expect(p.fileName, '내려받기 파일 이름').toBe(oName)
            expectBytesEqual(oData, p.data, 'json 내려받은 바이트')
            return
          }
          if (c.type === 'png') {
            expect(p.fileName).toBe('Image File.png')
            const da = describePng(oData)
            const db = describePng(p.data)
            expect(da.broken).toBeNull()
            expectSame(da.chunkNames, db.chunkNames, '청크 이름 목록')
            expectSame(da, db, 'PNG 풀어낸 내용')
          } else {
            expect(p.fileName).toBe(c.type === 'charx' ? 'CharX File.charx' : 'CharX Embeded Jpeg.jpeg')
            const da = await describeCharx(oData, decodeRPack)
            const db = await describeCharx(p.data, decodeRPack)
            expectSame(da.names, db.names, 'zip 항목 이름')
            expectSame(da, db, 'charx 풀어낸 내용')
          }
          expectBytesEqual(oData, p.data, `${fx.id} ${c.label} 전체 바이트`)
        })
      })
    }
  }
})

describe('(A) 원본 내보내기 -> 이 프로젝트 읽기 == 원본이 읽은 결과', () => {
  for (const fx of fixtures) {
    for (const c of COMBOS) {
      const answerSets = answerSetsFor(fx, c)
      for (const answers of answerSets) {
        it(`${fx.id} ${c.label}${answers.length ? ' 확인답=' + answers[0] : ''}`, async () => {
          await withFixedTime(async () => {
            const { oData } = await exportBoth(fx, c)
            const r = await readBoth('card' + c.ext, oData, `${fx.id} ${c.label} A`, answers, expectedOutcome(fx, c, answers))
            expectV2LowLevelFalse(fx, c, r.o, `${fx.id} ${c.label} A`)
          })
        })
      }
    }
  }
})

describe('(B) 이 프로젝트 내보내기 -> 원본 읽기 == 이 프로젝트가 읽은 결과', () => {
  for (const fx of fixtures) {
    for (const c of COMBOS) {
      const answerSets = answerSetsFor(fx, c)
      for (const answers of answerSets) {
        it(`${fx.id} ${c.label}${answers.length ? ' 확인답=' + answers[0] : ''}`, async () => {
          await withFixedTime(async () => {
            const { p } = await exportBoth(fx, c)
            const r = await readBoth('card' + c.ext, p.data, `${fx.id} ${c.label} B`, answers, expectedOutcome(fx, c, answers))
            expectV2LowLevelFalse(fx, c, r.o, `${fx.id} ${c.label} B`)
          })
        })
      }
    }
  }
})

// ---- 압축을 켠 묶음: 2.1 그림 가짜로 imageCompression=true ----
describe('(C) 압축을 켠 내보내기(imageCompression=true, 그림 가짜 설치)', () => {
  const targets: [string, Combo][] = [
    ['assets', COMBOS[4]], // charx v3
    ['assets', COMBOS[2]], // json v3
    ['assets', COMBOS[1]], // png v3(에셋 있음)
    // png v2 는 원본이 이모션·추가 에셋 내보내기를 주석 처리해 두어(characterCards.ts:1265,1271) 압축 대상이 없다.
  ]
  for (const [id, c] of targets) {
    it(`${id} ${c.label}`, async () => {
      const fx = fixtures.find((f) => f.id === id)!
      await withFixedTime(async () => {
        const { p, oData, oName } = await exportBoth(fx, c, { compression: true, imageFake: true })
        if (c.type === 'json') {
          expect(p.fileName).toBe(oName)
        } else if (c.type === 'png') {
          expectSame(describePng(oData), describePng(p.data), '압축 PNG 풀어낸 내용')
        } else {
          expectSame(await describeCharx(oData, decodeRPack), await describeCharx(p.data, decodeRPack), '압축 charx 풀어낸 내용')
        }
        expectBytesEqual(oData, p.data, `${id} ${c.label} 압축 전체 바이트`)
        // 압축이 실제로 일어났는지(에셋이 webp 로 바뀜): 압축하지 않은 내보내기와 달라야 한다
        const plain = await originalExportCard(fx.char, c.type, c.spec, fx.store.clone(), { compression: false, imageFake: true })
        const plainData = c.type === 'json' ? plain.download!.data : plain.bytes!
        expect(Buffer.compare(Buffer.from(plainData), Buffer.from(oData)), '압축이 결과를 바꿔야 한다').not.toBe(0)
      })
    })
  }

  it('압축한 charx 를 양쪽이 읽은 결과가 같다', async () => {
    const fx = fixtures.find((f) => f.id === 'assets')!
    await withFixedTime(async () => {
      const { oData } = await exportBoth(fx, COMBOS[4], { compression: true, imageFake: true })
      await readBoth('c.charx', oData, '압축 charx 읽기')
    })
  })
})

// ---- PNG 결함 확인 ----
// AGENTS.md "고치는 원본 결함": PNG 카드 내보내기에서 그림에 들어 있던 기존 정보 블록의 앞부분이 잘린다(reference/src/ts/pngChunk.ts:7-47, init() 이 tEXt 의 키를 읽으며 pos 를 옮김).
// 이 결함은 일반 비교에 넣지 않고 따로 확인한다. 원본은 깨지고, 이 프로젝트는 원래 청크를 보존한다.
describe('PNG 결함: 글자 청크가 있는 대표 그림', () => {
  it('원본은 청크가 깨지고 이 프로젝트는 원래 청크를 보존하며 원본이 읽을 수 있다', async () => {
    const logo = new Uint8Array(readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'reference', 'public', 'logo_16.png')))
    const srcChunks = (await import('./helpers/unpack')).listPngChunks(logo)
    expect(srcChunks.chunks.map((c) => c.name)).toEqual(['IHDR', 'sRGB', 'gAMA', 'pHYs', 'tEXt', 'eXIf', 'IDAT', 'IEND'])
    const store = new MemoryAssetStore()
    const img = await store.asCardAssetStore().saveAsset(logo, '', 'logo.png')
    const char: any = toPlain((await buildCharacterFixtures())[0].char)
    char.image = img
    await withFixedTime(async () => {
      const o = await originalExportCard(char, 'png', 'v3', store.clone())
      const p = await projectExportCard(char, 'png', 'v3', store.clone())
      const od = describePng(o.bytes!)
      const pd = describePng(p.data)

      // 원본: 청크가 깨진다(이름이 이상하거나 파일 밖으로 나감). 원본이 자기 파일을 읽지 못한다.
      expect(od.broken, '원본 결과의 청크가 깨져야 한다(원본 결함)').not.toBeNull()
      const oRead = await originalImportCard('x.png', o.bytes!, new MemoryAssetStore())
      expect(originalOutcome(oRead), '원본이 자기가 내보낸 파일을 읽지 못한다').toBe('error noData')
      expect(oRead.leftAnswers, '결함 PNG 원본 읽기: 준비한 답이 쓰이지 않았다').toBe(0)

      // 이 프로젝트: 원래 청크(IEND 전까지)를 바이트 그대로 보존하고, 뒤에 chara 없이 ccv3 글자 청크를 붙인다.
      expect(pd.broken).toBeNull()
      const srcBody = srcChunks.chunks.slice(0, -1)
      const names = pd.chunkNames
      expect(names.slice(0, srcBody.length)).toEqual(srcBody.map((c) => c.name))
      expect(names.slice(srcBody.length)).toEqual(['tEXt', 'IEND'])
      let prefixLen = 8
      for (const c of srcBody) prefixLen += 12 + c.length
      expectBytesEqual(logo.slice(0, prefixLen), p.data.slice(0, prefixLen), '원래 청크 보존')
      expect(pd.texts.map((t) => t.key)).toContain('ccv3')

      // 원본이 이 프로젝트의 파일을 읽을 수 있고 같은 결과를 낸다
      await readBoth('x.png', p.data, '결함 PNG B')
    })
  })
})

// ---- (D) 합성 읽기 입력: 손으로 만든 파일을 양쪽이 읽는다 ----
const b64 = (o: unknown) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o), 'utf-8').toString('base64')
const jsonBytes = (o: unknown) => new Uint8Array(Buffer.from(JSON.stringify(o), 'utf-8'))

const basePng = await makePng(21, 22, 23, 3, 3)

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

// card.json(chara_card_v3 최소 카드)과 머리 바이트가 틀린 module.risum 을 넣은 charx(zip)
function brokenModuleCharx(): Uint8Array {
  return fflate.zipSync({
    'card.json': jsonBytes(v3Card()),
    'module.risum': new Uint8Array([1, 0, 0, 0, 0, 0]),
  })
}

const tavernV1 = { char_name: '타베른', char_persona: '성격', char_greeting: '인사', world_scenario: '시나리오', example_dialogue: '예시' }
const tavernV1Alt = { name: '타베른2', description: '설명', first_mes: '인사', personality: 'p', scenario: 's', mes_example: 'e' }

interface ReadCase {
  label: string
  name: string
  data: Uint8Array
  answers?: string[]
  expected?: string // 'any' 이면 양쪽 결과 종류가 같은지만 본다
}

const readCases: ReadCase[] = [
  { label: 'json v2 최소', name: 'a.json', data: jsonBytes(v2Card()) },
  { label: 'json v3 최소', name: 'a.json', data: jsonBytes(v3Card()) },
  { label: 'json 옛 형식(char_name…)', name: 'a.json', data: jsonBytes(tavernV1) },
  { label: 'json 옛 형식(name, description, first_mes)', name: 'a.json', data: jsonBytes(tavernV1Alt) },
  { label: 'json 아무 필드도 없음', name: 'a.json', data: jsonBytes({ foo: 1 }), expected: 'error noData' },
  { label: 'json 문법 오류', name: 'a.json', data: new Uint8Array(Buffer.from('{not json')), expected: 'any' },
  {
    label: 'json v2 로어북 있음',
    name: 'a.json',
    data: jsonBytes(v2Card({
      character_book: {
        entries: [{ keys: ['a', 'b'], content: 'c', extensions: { risu_case_sensitive: true }, enabled: true, insertion_order: 1, constant: false, selective: true, secondary_keys: ['x'], name: 'n', comment: 'cm', case_sensitive: true, mode: 'folder', folder: 'f' }],
        extensions: { risu_fullWordMatching: true },
        scan_depth: 4,
        token_budget: 300,
        recursive_scanning: true,
      },
      character_version: 5,
    })),
  },
  {
    label: 'json v2 risuai 확장 전부',
    name: 'a.json',
    data: jsonBytes(v2Card({}, {
      bias: [['a', 1]],
      viewScreen: 'emotion',
      customScripts: [{ comment: 'c', in: 'i', out: 'o', type: 'editdisplay' }],
      triggerscript: [{ comment: 't', type: 'start', conditions: [], effect: [] }],
      utilityBot: true,
      sdData: [['a', 'b']],
      backgroundHTML: '<b>x</b>',
      license: 'L',
      additionalText: 'at',
      largePortrait: true,
      lorePlus: true,
      inlayViewScreen: true,
      newGenData: { prompt: 'p', negative: 'n', instructions: 'i', emotionInstructions: 'e' },
      defaultVariables: 'a=1',
      prebuiltAssetCommand: true,
      prebuiltAssetExclude: ['x'],
      prebuiltAssetStyle: 's',
      toggles: 'tg',
      moduleNamespace: 'ns',
      hideChatIcon: true,
      onboarding: { prompt: 'p', model: 'm' },
    })),
  },
  { label: 'png chara v2 (base64)', name: 'a.png', data: pngWithText(basePng, [{ key: 'chara', value: b64(v2Card()) }]) },
  { label: 'png ccv3 와 chara 가 같이 있음(ccv3 가 우선)', name: 'a.png', data: pngWithText(basePng, [{ key: 'chara', value: b64(v2Card()) }, { key: 'ccv3', value: b64(v3Card()) }]) },
  { label: 'png chara 옛 형식(spec 없음)', name: 'a.png', data: pngWithText(basePng, [{ key: 'chara', value: b64(tavernV1) }]) },
  { label: 'png chara character_version 이 숫자', name: 'a.png', data: pngWithText(basePng, [{ key: 'chara', value: b64(v2Card({ character_version: 7 })) }]) },
  { label: 'png 글자 청크 없음', name: 'a.png', data: basePng, expected: 'error noData' },
  { label: 'png chara 가 깨진 base64/JSON', name: 'a.png', data: pngWithText(basePng, [{ key: 'chara', value: 'not-base64-json' }]), expected: 'any' },
  { label: '지원하지 않는 확장자', name: 'a.txt', data: new Uint8Array([1, 2, 3]), expected: 'error noData' },
  // 원본 importCharacterProcess 는 json/charx/jpg/jpeg/png 로 끝나지 않으면 alertError(noData) (reference/src/ts/characterCards.ts:176-179). .risup, .risum 은 카드 확장자가 아니다.
  { label: '카드가 아닌 확장자 .risup', name: 'x.risup', data: new Uint8Array([1, 2, 3]), expected: 'error noData' },
  { label: '카드가 아닌 확장자 .risum', name: 'x.risum', data: new Uint8Array([1, 2, 3]), expected: 'error noData' },
  // 깨진 module.risum(머리 바이트가 틀림)이 든 charx: 원본은 readModule 이 noData 를 띄우고 undefined 를 돌려준 뒤(modules.ts:144-148),
  // importCharacterProcess 가 md.trigger 를 읽다 TypeError 를 던진다(characterCards.ts:159-162). 원본 CharXImporter 가 module.risum 을 moduleData 로 담는다(processzip.ts:368-372).
  { label: '깨진 module.risum 이 든 charx', name: 'broken.charx', data: brokenModuleCharx(), expected: "threw TypeError: Cannot read properties of undefined (reading 'trigger') [앞선 오류 알림: noData]" },
  {
    label: 'png v2 합성(emotions, additionalAssets, vits 에셋 청크)',
    name: 'a.png',
    data: pngWithText(basePng, [
      { key: 'chara-ext-asset_:1', value: Buffer.from(await makePng(1, 2, 3)).toString('base64') },
      { key: 'chara-ext-asset_:2', value: Buffer.from(await makePng(3, 2, 1)).toString('base64') },
      { key: 'chara-ext-asset_:3', value: Buffer.from(new Uint8Array([5, 6, 7])).toString('base64') },
      { key: 'chara-ext-asset_:4', value: Buffer.from(new Uint8Array([7, 6, 5])).toString('base64') },
      {
        key: 'chara',
        value: b64(v2Card({}, {
          emotions: [['happy', '__asset:1']],
          additionalAssets: [['bg', '__asset:2', 'png']],
          vits: { 'a.onnx': '__asset:3', 'b.json': '__asset:4' },
          ttsMode: 'vits',
        })),
      },
    ]),
  },
  {
    label: 'png v3 합성(__asset: 참조, data: URI, ccdefault, 바깥 주소)',
    name: 'a.png',
    data: pngWithText(basePng, [
      { key: 'chara-ext-asset_:1', value: Buffer.from(await makePng(9, 8, 7)).toString('base64') },
      {
        key: 'ccv3',
        value: b64(v3Card({
          assets: [
            { type: 'emotion', uri: '__asset:1', name: 'e1', ext: 'png' },
            { type: 'x-risu-asset', uri: 'data:image/png;base64,' + Buffer.from(await makePng(1, 1, 1)).toString('base64'), name: 'd1', ext: 'png' },
            { type: 'background', uri: 'ccdefault:', name: 'bg', ext: 'png' },
            { type: 'other', uri: 'https://example.invalid/x.png', name: 'ext', ext: 'png' },
          ],
        })),
      },
    ]),
  },
]

describe('(D) 합성 입력을 양쪽이 읽은 결과', () => {
  for (const rc of readCases) {
    it(rc.label, async () => {
      await withFixedTime(async () => {
        await readBoth(rc.name, rc.data, rc.label, rc.answers ?? [], rc.expected ?? 'imported')
      })
    })
  }
})

// ---- 비밀번호 카드(characterCards.ts:293-370) ----
describe('(D) 비밀번호 카드 rcc||rccv1', () => {
  async function buildRcc(password: string | null, card: unknown, tamperHash = false): Promise<Uint8Array> {
    const util = await import('src/ts/util')
    const parser = await import('src/ts/parser/parser.svelte')
    const plain = new Uint8Array(Buffer.from(JSON.stringify(card), 'utf-8'))
    const enc = new Uint8Array(await util.encryptBuffer(plain, password ?? 'RISU_NONE'))
    const hash = tamperHash ? 'deadbeef' : await parser.hasher(enc)
    const meta = b64({ usePassword: password !== null })
    const value = `rcc||rccv1||${Buffer.from(enc).toString('base64')}||${hash}||${meta}`
    return pngWithText(basePng, [{ key: 'chara', value }])
  }
  const card = v2Card({ name: '비밀 카드' })

  it('비밀번호 있음 + 맞는 답', async () => {
    await withFixedTime(async () => {
      await readBoth('s.png', await buildRcc('pw-1', card), 'rcc 비밀번호 맞음', ['pw-1'])
    })
  })
  it('비밀번호 있음 + 틀린 답', async () => {
    await withFixedTime(async () => {
      await readBoth('s.png', await buildRcc('pw-1', card), 'rcc 비밀번호 틀림', ['wrong'], 'error wrongPassword')
    })
  })
  it('비밀번호 있음 + 빈 답(취소)', async () => {
    await withFixedTime(async () => {
      await readBoth('s.png', await buildRcc('pw-1', card), 'rcc 빈 답', [''], 'none')
    })
  })
  it('비밀번호 없음(RISU_NONE)', async () => {
    await withFixedTime(async () => {
      await readBoth('s.png', await buildRcc(null, card), 'rcc 비밀번호 없음')
    })
  })
  it('해시가 맞지 않음', async () => {
    await withFixedTime(async () => {
      await readBoth('s.png', await buildRcc(null, card, true), 'rcc 해시 불일치', [], 'error noData')
    })
  })
  it('조각 수가 맞지 않음', async () => {
    await withFixedTime(async () => {
      const data = pngWithText(basePng, [{ key: 'chara', value: 'rcc||rccv1||abc' }])
      await readBoth('s.png', data, 'rcc 조각 수', [], 'error noData')
    })
  })
})

// ---- (D) example 파일 ----
const exampleCards = exampleFiles('캐릭터', ['.charx', '.png', '.jpeg', '.jpg', '.json'])
describe('(D) example/캐릭터 를 양쪽이 읽은 결과', () => {
  for (const file of exampleCards) {
    it(`${path.basename(file)}`, async () => {
      const data = new Uint8Array(readFileSync(file))
      await withFixedTime(async () => {
        // 파일마다 확인창(lowLevelAccess)이 뜨는지 미리 알 수 없어 'byOriginal' 모드로 답 개수를 맞춘다(readBoth 위 주석).
        await readBoth(path.basename(file), data, `example ${path.basename(file)}`, ['yes'], 'imported', { answerMode: 'byOriginal' })
      })
    })
  }
})

// 읽은 example 캐릭터를 양쪽이 다시 내보내는 비교. 대표 그림이 WEBP 이면 png 내보내기에 WEBP→PNG 변환이 필요하므로 2.1 그림 가짜를 설치한다.
// 파일마다 원본 읽기 결과({ store, character })를 한 번만 만들어 세 조합(png v3, json v3, charx v3)이 같이 쓴다(큰 파일은 읽기만으로 오래 걸린다).
// 이 준비용 읽기는 비교가 아니므로 '준비한 답이 쓰였는지' 검사(expectAnswersUsed)를 걸지 않는다. 대신 결과가 'imported' 인지는 검사한다.
// 각 조합은 exportBoth 와 같은 일을 store.clone() 으로 하므로 캐시된 store 를 고치지 않는다.
describe('(C) example 캐릭터를 읽어 다시 내보내기', () => {
  const REEXPORT_COMBOS = [COMBOS[1], COMBOS[2], COMBOS[4]]
  const BIG_TIMEOUT_MS = 1_800_000
  interface ReadFixture {
    store: MemoryAssetStore
    character: any
  }
  const cache = new Map<string, Promise<ReadFixture>>()
  const remaining = new Map<string, number>()
  const bigLog = (file: string, combo: string, step: string, started: number) => {
    const m = process.memoryUsage()
    const mb = (n: number) => Math.round(n / 1024 / 1024)
    process.stderr.write(`BIG ${path.basename(file)} ${combo} ${step} ${Math.round(performance.now() - started)}ms rss=${mb(m.rss)}MB heapUsed=${mb(m.heapUsed)}MB\n`)
  }

  function readOnce(file: string, big: boolean): Promise<ReadFixture> {
    let hit = cache.get(file)
    if (!hit) {
      hit = (async () => {
        const started = performance.now()
        const data = new Uint8Array(readFileSync(file))
        return withFixedTime(async () => {
          const store = new MemoryAssetStore()
          const o = await originalImportCard(path.basename(file), data, store, { answers: ['yes'] })
          expect(originalOutcome(o)).toBe('imported')
          if (big) bigLog(file, '-', '원본 읽기', started)
          return { store, character: o.character }
        })
      })()
      cache.set(file, hit)
    }
    return hit
  }

  for (const file of exampleCards.filter((f) => /.charx$/i.test(f))) {
    const big = isBigExample(file)
    remaining.set(file, REEXPORT_COMBOS.length)
    for (const c of REEXPORT_COMBOS) {
      const run = async () => {
        const base = path.basename(file)
        try {
          const read = await readOnce(file, big)
          await withFixedTime(async () => {
            const fx: CharFixture = { id: 'example', store: read.store, char: read.character, needsImageFake: true }
            if (!big) {
              const { p, oData, oName } = await exportBoth(fx, c, { imageFake: true })
              if (c.type === 'json') {
                expect(p.fileName).toBe(oName)
              }
              expectBytesEqual(oData, p.data, `${base} ${c.label} 전체 바이트`)
              return
            }
            // 큰 파일: exportBoth 와 같은 일을 단계로 나누어 시간과 메모리를 잰다. exportBoth 와 다른 동작은 넣지 않는다.
            let t = performance.now()
            const sa = fx.store.clone()
            const sb = fx.store.clone()
            await prepareStoreImages(sa, [NONE])
            const o = await originalExportCard(fx.char, c.type, c.spec, sa, { compression: undefined, imageFake: true })
            expect(errorsOf(o.alerts), `${base} ${c.label}: 원본 내보내기 오류`).toEqual([])
            bigLog(file, c.label, '원본 내보내기', t)
            t = performance.now()
            const p = await projectExportCard(fx.char, c.type, c.spec, sb, { compression: undefined, imageFake: true })
            bigLog(file, c.label, '이 프로젝트 내보내기', t)
            t = performance.now()
            const oData = c.type === 'json' ? o.download!.data : o.bytes!
            if (c.type === 'json') {
              expect(p.fileName).toBe(o.download!.name)
            }
            expectBytesEqual(oData, p.data, `${base} ${c.label} 전체 바이트`)
            bigLog(file, c.label, '비교', t)
          })
        } finally {
          // 세 조합이 다 쓰면 캐시에서 지워 메모리를 푼다(-t 로 일부만 돌리면 지우지 못할 수 있다).
          const left = (remaining.get(file) ?? 1) - 1
          remaining.set(file, left)
          if (left <= 0) cache.delete(file)
        }
      }
      if (big) it(`${path.basename(file)} ${c.label}`, run, BIG_TIMEOUT_MS)
      else it(`${path.basename(file)} ${c.label}`, run)
    }
  }
})

// ---- 왕복 차이: 알려진 차이(로어북 필드, chaId, modification_date)가 원본에서도 같은지 ----
// 이 프로젝트끼리 왕복하면 달라지던 필드가 원본끼리 왕복해도 똑같이 달라지면 그것은 원본 동작이다.
describe('왕복 차이: 원본끼리와 이 프로젝트끼리가 같은 곳에서 달라진다', () => {
  function pathsOf(input: any, got: any): string[] {
    return diffPaths(toPlain(input), toPlain(got)).map((d) => d.path)
  }
  for (const id of ['lore', 'allText', 'scripts', 'assets', 'minimal']) {
    for (const c of [COMBOS[1], COMBOS[2], COMBOS[4]]) {
      it(`${id} ${c.label}`, async () => {
        const fx = fixtures.find((f) => f.id === id)!
        await withFixedTime(async () => {
          const { p, oData } = await exportBoth(fx, c)
          // 원본 → 원본 읽기, 이 프로젝트 → 이 프로젝트 읽기
          const o = await originalImportCard('r' + c.ext, oData, new MemoryAssetStore())
          const pp = await projectImportCard('r' + c.ext, p.data, new MemoryAssetStore())
          expectAnswersUsed(`왕복 ${id} ${c.label}`, { original: o.leftAnswers, project: pp.leftAnswers })
          const oPaths = pathsOf(fx.char, o.character)
          const pPaths = pathsOf(fx.char, (pp.result as any).character)
          expect(pPaths, '이 프로젝트 왕복에서 달라지는 곳이 원본 왕복과 같다').toEqual(oPaths)
          // 로어북 항목 필드만 따로
          const loreO = oPaths.filter((x) => x.startsWith('globalLore'))
          const loreP = pPaths.filter((x) => x.startsWith('globalLore'))
          expect(loreP).toEqual(loreO)
          if (process.env.PARITY_VERBOSE === '1') {
            process.stderr.write(`ROUNDTRIP ${id} ${c.label}: ${JSON.stringify(oPaths.filter((x) => !x.startsWith('chats') && !x.startsWith('globalLore')))} lore=${JSON.stringify([...new Set(loreO.map((x) => x.replace(/^globalLore\[\d+\]\./, '')))])}\n`)
          }
        })
      })
    }
  }
})
