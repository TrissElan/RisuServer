// 프리셋 교차 확인: 원본(reference/src/ts/storage/database.svelte.ts)의 downloadPreset/importPreset 을 실제로 실행해
// 이 프로젝트(src/formats/preset/presetFile.ts)와 비교한다.
// 원본 근거: presetTemplate 2032~, saveCurrentPreset 2081~, downloadPreset 2336-2382, importPreset 2385-2549.
// 프리셋에는 식별자·시각 필드가 없으므로 비교에서 빼는 필드는 없다.
import path from 'node:path'
import { readFileSync } from 'node:fs'
import * as fflate from 'fflate'
import { encode as encodeMsgpack, decode as decodeMsgpack } from 'msgpackr/index-no-eval'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportPresetJson, exportPresetRisup, importPresetFile } from '../src/formats/preset/presetFile'
import { createPresetTemplate } from '../src/domain/preset'
import { normalizeDatabase } from '../src/domain/normalize'
import { MemoryAssetStore } from './helpers/assetStore'
import { diffPaths, expectSame, runProject, toPlain } from './helpers/compare'
import { exampleFiles } from './helpers/examples'
import { parityIds } from './helpers/ids'
import { prepareOriginalDb, installOriginalAssetStore } from './helpers/originalDb'
import { alertMark, expectNoAlertError, installAlertFake, takeDownloads } from './helpers/ui'

// 다른 테스트가 원본을 돌리기 전, 파일 맨 앞에서 읽은 원본 프리셋 틀
const originalDbModule = await import('src/ts/storage/database.svelte')
const ORIGINAL_TEMPLATE: any = toPlain(originalDbModule.presetTemplate)

// ---- botPresets 가 이미 있는 원본 DB ----
// 원본 setDatabase 는 data.botPresets 가 nullish(없음, null)일 때만 공유 presetTemplate 의 name 을 "Default" 로 바꾼다(reference/src/ts/storage/database.svelte.ts:157-160, checkNullish: util.ts:44).
// presetTemplate 은 원본 모듈 전역 객체(2032-)라 한번 바뀌면 이 파일이 끝날 때까지 그대로다. importPreset 은 {...presetTemplate, ...읽은 값}(2404, 2408)을 쓰고
// NAI 갈래는 pr.name = pre.name ?? "Imported"(2434), 일반 갈래는 pre.name ??= "Imported"(2544)라서 틀 이름이 결과에 드러난다.
// 이 프로젝트는 src/domain/normalize.ts:146-150 이 같은 조건으로 바꾼다.
// 다른 테스트가 setDatabase({}) 로 틀 이름을 바꾸기 전에 확인해야 하므로 이 describe 는 파일에서 가장 먼저 정의한다(시작할 때 틀 이름을 전제 조건으로 검사한다).
describe('botPresets 가 이미 있는 DB: 프리셋 틀 이름이 바뀌지 않는다', () => {
  const EXISTING_NAME = '이미 있는 프리셋'
  const existingPreset = () => ({ ...toPlain(ORIGINAL_TEMPLATE), name: EXISTING_NAME })
  const encode = (o: unknown) => new TextEncoder().encode(JSON.stringify(o))
  const naiParams = {
    temperature: 0.7, max_length: 40, top_k: 50, top_p: 0.9, top_a: 0.1, typical_p: 0.95, tail_free_sampling: 0.9,
    repetition_penalty: 1.1, repetition_penalty_range: 2048, repetition_penalty_slope: 0.5,
    repetition_penalty_frequency: 0.01, repetition_penalty_presence: 0.02, cfg_scale: 1.5, mirostat_lr: 0.3, mirostat_tau: 4,
  }

  // 원본: botPresets 를 준 채로 DB 를 준비하고(기존 originalImport 는 prepareOriginalDb() 를 다시 불러 틀 이름을 바꾸므로 쓰지 않는다) importPreset 의 결과를 본다.
  async function originalImportWithPresets(name: string, data: Uint8Array): Promise<any> {
    expect(originalDbModule.presetTemplate.name, '전제: 아직 아무도 setDatabase 로 틀 이름을 바꾸지 않았다').toBe('New Preset')
    const db = await prepareOriginalDb({ botPresets: [existingPreset()] })
    expect(originalDbModule.presetTemplate.name, '원본: botPresets 가 있으면 틀 이름이 그대로').toBe('New Preset')
    const mark = alertMark()
    await originalDbModule.importPreset({ name, data: new Uint8Array(data) })
    expectNoAlertError(mark)
    expect(db.botPresets.length, '원본: 기존 프리셋 뒤에 하나가 들어간다').toBe(2)
    expect(db.botPresets[0].name).toBe(EXISTING_NAME)
    return toPlain(db.botPresets[db.botPresets.length - 1])
  }

  async function projectImportWithPresets(name: string, data: Uint8Array): Promise<any> {
    const template = createPresetTemplate()
    await runProject(() => normalizeDatabase({ botPresets: [existingPreset()] } as any, template))
    expect(template.name, '이 프로젝트: botPresets 가 있으면 틀 이름이 그대로').toBe('New Preset')
    return toPlain(await runProject(() => importPresetFile({ name, data: new Uint8Array(data) }, template)))
  }

  const cases: [string, () => unknown, boolean][] = [
    ['이름이 없는 JSON', () => ({ temperature: 10 }), true],
    ['NAI(이름 없음)', () => ({ presetVersion: 4, parameters: naiParams }), true],
    ['이름이 있는 일반 JSON', () => ({ name: 'J1', temperature: 55 }), false],
  ]
  for (const [title, make, nameFromTemplate] of cases) {
    it(title, async () => {
      const bytes = encode(make())
      const o = await originalImportWithPresets('in.json', bytes)
      const p = await projectImportWithPresets('in.json', bytes)
      expectSame(o, p, `botPresets 있음: ${title}`)
      // 이름이 없으면 결과 name 은 틀 이름이다(원본 2404-2408, 2434, 2544). 이름이 있으면 그 이름이다.
      expect(o.name, `${title}: 원본 결과 name`).toBe(nameFromTemplate ? 'New Preset' : 'J1')
    })
  }
})

const FIXED_TIME = new Date('2026-03-04T05:06:07.000Z')

beforeAll(() => {
  // 원본 downloadPreset/importPreset 이 console.log 로 프리셋 전체를 찍는다. 소음만 줄인다(console.error 는 그대로).
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

beforeEach(async () => {
  await installAlertFake()
  await installOriginalAssetStore(new MemoryAssetStore())
  parityIds.reset()
})

afterEach(() => {
  vi.useRealTimers()
})

async function withFixedDate<T>(fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(FIXED_TIME)
  try {
    return await fn()
  } finally {
    vi.useRealTimers()
  }
}

// ---- 원본 쪽 실행 (상태는 원본의 실제 경로로 넣는다) ----

async function originalExport(preset: any, type: 'json' | 'risupreset') {
  const db = await prepareOriginalDb()
  db.botPresets = [toPlain(ORIGINAL_TEMPLATE), toPlain(preset)]
  db.botPresetsId = 0
  const mark = alertMark()
  const r: any = await originalDbModule.downloadPreset(1, type)
  expectNoAlertError(mark)
  const files = await takeDownloads()
  expect(files.length, '원본이 내려받은 파일 수').toBe(1)
  return { data: toPlain(r.data), file: files[0] }
}

type ImportResult = { error: string } | { value: any }

async function originalImport(name: string, data: Uint8Array): Promise<ImportResult> {
  const db = await prepareOriginalDb()
  db.botPresets = []
  const mark = alertMark()
  try {
    await originalDbModule.importPreset({ name, data: new Uint8Array(data) })
  } catch (e: any) {
    return { error: String(e?.name ?? e) }
  }
  expectNoAlertError(mark)
  return { value: toPlain(db.botPresets[db.botPresets.length - 1]) }
}

async function projectImport(name: string, data: Uint8Array): Promise<ImportResult> {
  try {
    // 원본은 setDatabase 가 공유 프리셋 틀의 이름을 "Default" 로 바꾼다(database.svelte.ts:157-160). 이 프로젝트도 같은 틀 객체를 normalizeDatabase 와 가져오기에 넘긴다(AGENTS.md).
    const template = createPresetTemplate()
    await runProject(() => normalizeDatabase({} as any, template))
    const r = await runProject(() => importPresetFile({ name, data: new Uint8Array(data) }, template))
    return { value: toPlain(r) }
  } catch (e: any) {
    return { error: String(e?.name ?? e) }
  }
}

// 같은 파일을 양쪽이 읽은 결과가 같아야 한다(또는 양쪽 오류의 종류가 같아야 한다).
async function expectSameImport(name: string, data: Uint8Array, label: string) {
  const o = await originalImport(name, data)
  const p = await projectImport(name, data)
  if ('error' in o || 'error' in p) {
    expect(p, `${label}: 원본=${JSON.stringify(o).slice(0, 80)}`).toEqual(o)
    return o
  }
  expectSame(o.value, p.value, label)
  return o
}

// 원본이 읽을 수 있는 .risup 풀기: rpack 풀기 -> gunzip -> msgpack -> 'risupreset' 키로 복호화 -> msgpack
async function unpackRisup(bytes: Uint8Array) {
  const { decodeRPack } = await import('src/ts/rpack/rpack_js')
  const { decryptBuffer } = await import('src/ts/util')
  const outer: any = decodeMsgpack(fflate.decompressSync(await decodeRPack(bytes)))
  const inner = decodeMsgpack(new Uint8Array(await decryptBuffer(outer.preset ?? outer.pres, 'risupreset')))
  return { outer: toPlain({ ...outer, preset: undefined, pres: undefined }), inner: toPlain(inner) }
}

const utf8 = (o: unknown) => new TextEncoder().encode(JSON.stringify(o))

// ---- 합성 프리셋 ----

const mk = (o: Record<string, any>) => ({ ...toPlain(ORIGINAL_TEMPLATE), ...o })
const LONG = '긴 글 Lorem ipsum 😀 \n'.repeat(3500)

const promptKinds = [
  { type: 'plain', type2: 'main', text: '메인 프롬프트 😀', role: 'system' },
  { type: 'plain', type2: 'normal', text: 'assistant 역할', role: 'assistant' },
  { type: 'jailbreak', type2: 'normal', text: 'char 역할', role: 'char' },
  { type: 'cot', type2: 'normal', text: '알 수 없는 역할', role: 'weird' },
  { type: 'persona' },
  { type: 'persona', innerFormat: '{{slot}}', role2: 'assistant' },
  { type: 'description', role2: 'char' },
  { type: 'lorebook' },
  { type: 'memory', role2: 'bogus' },
  { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
  { type: 'chat', rangeStart: -5, rangeEnd: 3, chatAsOriginalOnSystem: true },
  { type: 'authornote', defaultText: '작가 노트', role2: 'user' },
  { type: 'postEverything' },
  { type: 'plain', type2: 'globalNote', text: LONG, role: 'user' },
  { type: 'chatML', text: '<|im_start|>' },
  { type: 'cache', name: 'c1', depth: 2, role: 'all' },
  { type: 'cache', name: 'c2', depth: 0, role: 'assistant' },
  { type: 'cache', name: 'c3', depth: 1, role: 'zzz' },
]

const PRESET_CASES: Record<string, () => any> = {
  '원본 presetTemplate 그대로(이름만 바꿈)': () => mk({ name: '틀 그대로' }),
  '키·주소가 채워진 것': () =>
    mk({
      name: 'keys',
      openAIKey: 'sk-test-0001',
      forceReplaceUrl: 'http://example.test/a',
      forceReplaceUrl2: 'http://example.test/b',
      proxyKey: 'proxy-test-key',
      textgenWebUIStreamURL: 'ws://example.test/stream',
      textgenWebUIBlockingURL: 'http://example.test/block',
    }),
  '여러 종류의 promptTemplate': () => mk({ name: '프롬프트 종류', promptTemplate: promptKinds }),
  '한글·이모지·긴 글': () =>
    mk({ name: '한글 😀 이름', mainPrompt: LONG, jailbreak: '탈옥 😀' + LONG, globalNote: '노트\r\n줄바꿈\t탭' }),
  '중첩 객체·undefined·큰 수·음수·소수': () =>
    mk({
      name: 'nested',
      seperateParametersEnabled: true,
      seperateParameters: {
        memory: { temperature: 1.5 },
        emotion: {},
        translate: { top_p: 0.25 },
        otherAx: { top_k: 3 },
        overrides: { gpt: { top_p: 0.5, nested: { deep: [1, 2, { x: 'y' }] } } },
      },
      modelTools: ['search', 'code'],
      NAISettings: { topK: 12, topP: 0.9, topA: 0.1, typicalp: 0.95, tailFreeSampling: 0.9, cfg_scale: 1.5 },
      reasonEffort: undefined,
      thinkingTokens: undefined,
      maxContext: 4294967296,
      temperature: -12.5,
      top_p: 0.123456789,
      frequencyPenalty: 1e-7,
      PresensePenalty: -0.0,
      maxResponse: 9007199254740991,
      bias: [['토큰', 1.5], ['x', -100]],
      localStopStrings: ['a', '', '😀'],
    }),
}

describe('프리셋 내보내기: 원본 downloadPreset 과 exportPreset* 비교', () => {
  for (const [title, make] of Object.entries(PRESET_CASES)) {
    describe(title, () => {
      it('(C) .risup: 내보낸 data 와 파일 이름이 같다', async () => {
        const o = await withFixedDate(() => originalExport(make(), 'risupreset'))
        const p = await withFixedDate(() => runProject(() => exportPresetRisup(toPlain(make()), FIXED_TIME.getTime())))
        expectSame(o.data, p.data, 'data')
        expect(p.fileName).toBe(o.file.name)
      })

      it('(C) .risup: 풀어낸 내용(바깥 틀, 안쪽 프리셋)이 같다', async () => {
        const o = await withFixedDate(() => originalExport(make(), 'risupreset'))
        const p = await withFixedDate(() => runProject(() => exportPresetRisup(toPlain(make()), FIXED_TIME.getTime())))
        const uo =await unpackRisup(o.file.data)
        const up = await unpackRisup(new Uint8Array(p.buf))
        expectSame(uo.outer, up.outer, '바깥 틀')
        expectSame(uo.inner, up.inner, '안쪽 프리셋')
      })

      it('(C) .risup: 날짜를 고정하면 바이트 전체가 같다', async () => {
        const o = await withFixedDate(() => originalExport(make(), 'risupreset'))
        const p = await withFixedDate(() => runProject(() => exportPresetRisup(toPlain(make()), FIXED_TIME.getTime())))
        expectSame(o.file.data, new Uint8Array(p.buf), '.risup 바이트')
      })

      it('(C) .risup: 이 프로젝트를 진짜 시계에서 now 만 넘겨 불러도 바이트 전체가 같다(Date.now() 에 기대지 않는다)', async () => {
        const o = await withFixedDate(() => originalExport(make(), 'risupreset'))
        // withFixedDate 밖: 시계는 진짜다. 시각은 인자 now 로만 들어간다.
        const p = await runProject(() => exportPresetRisup(toPlain(make()), FIXED_TIME.getTime()))
        expectSame(o.file.data, new Uint8Array(p.buf), '.risup 바이트(진짜 시계)')
      })

      it('(C) .json: 바이트 전체와 파일 이름이 같다', async () => {
        const o = await originalExport(make(), 'json')
        const p = await runProject(() => exportPresetJson(toPlain(make())))
        expectSame(o.data, p.data, 'data')
        expect(p.fileName).toBe(o.file.name)
        expectSame(o.file.data, new Uint8Array(p.buf), '.json 바이트')
      })

      it('(A) 원본이 내보낸 .risup 을 이 프로젝트가 읽은 결과 == 원본이 읽은 결과', async () => {
        const o = await withFixedDate(() => originalExport(make(), 'risupreset'))
        const r = await expectSameImport(o.file.name, o.file.data, '(A)')
        expect('value' in r).toBe(true)
      })

      it('(B) 이 프로젝트가 내보낸 .risup 을 원본이 읽은 결과 == 이 프로젝트가 읽은 결과', async () => {
        const p = await withFixedDate(() => runProject(() => exportPresetRisup(toPlain(make()), FIXED_TIME.getTime())))
        const r = await expectSameImport(p.fileName, new Uint8Array(p.buf), '(B)')
        expect('value' in r, '원본이 오류 없이 읽어야 한다').toBe(true)
      })

      it('(A)(B) 원본이 내보낸 .json 과 이 프로젝트가 내보낸 .json 을 양쪽이 읽은 결과가 같다', async () => {
        const o = await originalExport(make(), 'json')
        await expectSameImport(o.file.name, o.file.data, '(A) json')
        const p = await runProject(() => exportPresetJson(toPlain(make())))
        const r = await expectSameImport(p.fileName, new Uint8Array(p.buf), '(B) json')
        expect('value' in r, '원본이 오류 없이 읽어야 한다').toBe(true)
      })
    })
  }
})

describe('프리셋 가져오기(JSON): 원본 importPreset 과 importPresetFile 비교', () => {
  const stPrompts = [
    { identifier: 'main', content: '메인 😀', role: 'system' },
    { identifier: 'nsfw', content: 'nsfw 내용', role: 'assistant' },
    { identifier: 'jailbreak', content: '탈옥' },
    { identifier: 'dialogueExamples', content: 'x' },
    { identifier: 'charPersonality', content: 'x' },
    { identifier: 'scenario', content: 'x' },
    { identifier: 'chatHistory' },
    { identifier: 'worldInfoBefore' },
    { identifier: 'worldInfoAfter' },
    { identifier: 'charDescription' },
    { identifier: 'personaDescription' },
    { identifier: 'custom1', content: '커스텀', role: 'user' },
    { identifier: 'custom2' },
    { identifier: 'off1', content: '꺼짐' },
  ]
  const order = (ids: [string, boolean][]) => [{ order: ids.map(([identifier, enabled]) => ({ identifier, enabled })) }]
  const allOn: [string, boolean][] = [
    'main', 'worldInfoBefore', 'charDescription', 'charPersonality', 'scenario', 'personaDescription', 'dialogueExamples',
    'chatHistory', 'worldInfoAfter', 'jailbreak', 'nsfw', 'custom1', 'custom2', 'nothere',
  ].map((i) => [i, true])
  const naiParams = {
    temperature: 0.7, max_length: 40, top_k: 50, top_p: 0.9, top_a: 0.1, typical_p: 0.95, tail_free_sampling: 0.9,
    repetition_penalty: 1.1, repetition_penalty_range: 2048, repetition_penalty_slope: 0.5,
    repetition_penalty_frequency: 0.01, repetition_penalty_presence: 0.02, cfg_scale: 1.5, mirostat_lr: 0.3, mirostat_tau: 4,
  }

  const JSON_INPUTS: Record<string, unknown> = {
    '일반 botPreset JSON': { name: 'J1', temperature: 55, promptTemplate: [{ type: 'plain', type2: 'main', text: 'x', role: 'assistant' }], extra: { a: 1 } },
    '이름이 없는 JSON': { temperature: 10 },
    'promptTemplate 이 null': { name: 'n', promptTemplate: null },
    'promptTemplate 이 배열이 아님': { name: 'n', promptTemplate: 'x' },
    '프롬프트 종류 전체': { name: 'kinds', promptTemplate: promptKinds },
    'ST: 전부 켬 + prefill': {
      temperature: 1.1, frequency_penalty: 0.3, presence_penalty: 0.2, top_p: 0.9, assistant_prefill: '시작',
      prompt_order: order(allOn), prompts: stPrompts,
    },
    'ST: 일부 끔, prefill 없음, 값 없음': {
      prompt_order: order([['main', true], ['off1', false], ['chatHistory', true], ['nothere', true], ['custom2', true]]), prompts: stPrompts,
    },
    'ST: 빈 order': { prompt_order: [{ order: [] }], prompts: [] },
    'ST 형태지만 prompts 가 배열이 아님(일반 JSON 으로 처리)': { name: 'x', prompt_order: [{ order: [] }], prompts: 'no' },
    'NAI(이름 있음)': { presetVersion: 3, name: 'NAI A', parameters: naiParams },
    'NAI(이름 없음)': { presetVersion: 4, parameters: naiParams },
    'NAI(일부 값 없음)': { presetVersion: 3, name: 'part', parameters: { temperature: 0.5 } },
  }

  for (const [title, input] of Object.entries(JSON_INPUTS)) {
    it(`(D) ${title}`, async () => {
      await expectSameImport('in.json', utf8(input), title)
    })
  }

  it('(D) JSON 문법 오류: 양쪽 모두 같은 종류의 오류', async () => {
    const r = await expectSameImport('bad.json', new TextEncoder().encode('{not json'), 'bad json')
    expect('error' in r).toBe(true)
  })

  it('(D) 확장자가 json 이 아니어도(.preset) JSON 으로 읽는다', async () => {
    await expectSameImport('x.preset', utf8({ name: 'p' }), '.preset')
  })
})

describe('프리셋 가져오기(.risupreset, 옛 파일, 잘못된 파일)', () => {
  it('(D) .risupreset(rpack 안 함): 원본이 만든 .risup 에 원본 decodeRPack 을 적용한 바이트', async () => {
    const { decodeRPack } = await import('src/ts/rpack/rpack_js')
    const o = await withFixedDate(() => originalExport(PRESET_CASES['여러 종류의 promptTemplate'](), 'risupreset'))
    const plainBytes = await decodeRPack(o.file.data)
    const r = await expectSameImport('x.risupreset', plainBytes, '.risupreset')
    expect('value' in r).toBe(true)
  })

  async function legacyBytes(version: number, key: 'preset' | 'pres') {
    const { encryptBuffer } = await import('src/ts/util')
    const preset = { ...mk({ name: '옛 파일', promptTemplate: promptKinds }), openAIKey: '' }
    return fflate.compressSync(
      encodeMsgpack({ presetVersion: version, type: 'preset', [key]: await encryptBuffer(encodeMsgpack(preset), 'risupreset') }),
    )
  }

  it('(D) presetVersion 0 이고 pres 키를 쓰는 옛 파일(.risupreset)', async () => {
    const r = await expectSameImport('old.risupreset', await legacyBytes(0, 'pres'), 'v0 pres')
    expect('value' in r).toBe(true)
  })

  it('(D) presetVersion 0 이고 preset 키(.risupreset)', async () => {
    const r = await expectSameImport('old2.risupreset', await legacyBytes(0, 'preset'), 'v0 preset')
    expect('value' in r).toBe(true)
  })

  it('(D) presetVersion 0 옛 파일을 .risup(rpack 적용)으로 읽기', async () => {
    const { encodeRPack } = await import('src/ts/rpack/rpack_js')
    const bytes = await encodeRPack(await legacyBytes(0, 'pres'))
    const r = await expectSameImport('old3.risup', bytes, 'v0 risup')
    expect('value' in r).toBe(true)
  })

  it('(D) 잘못된 파일: presetVersion 1 이면 양쪽 모두 TypeError', async () => {
    const { encodeRPack } = await import('src/ts/rpack/rpack_js')
    const bytes = await encodeRPack(await legacyBytes(1, 'preset'))
    const r = await expectSameImport('bad1.risup', bytes, 'v1')
    expect(r).toEqual({ error: 'TypeError' })
  })

  it('(D) 잘못된 파일: type 이 preset 이 아니면 양쪽 모두 TypeError', async () => {
    const { encodeRPack } = await import('src/ts/rpack/rpack_js')
    const bytes = await encodeRPack(fflate.compressSync(encodeMsgpack({ presetVersion: 2, type: 'other', preset: new Uint8Array(4) })))
    const r = await expectSameImport('bad2.risup', bytes, 'type other')
    expect(r).toEqual({ error: 'TypeError' })
  })
})

describe('(E) 프리셋 틀', () => {
  it('createPresetTemplate() 이 원본 presetTemplate 과 깊이 같다', () => {
    const d = diffPaths(toPlain(createPresetTemplate()), ORIGINAL_TEMPLATE)
    expect(d, JSON.stringify(d.slice(0, 20), null, 1)).toEqual([])
  })
})

describe('(D) example/프리셋 파일을 양쪽이 읽은 결과', () => {
  const files = exampleFiles('프리셋', ['.risup', '.json'])
  describe.skipIf(files.length === 0)('example 프리셋', () => {
    it.each(files.map((f, i) => [i, f] as const))('파일 #%i', async (_i, file) => {
      const bytes = new Uint8Array(readFileSync(file))
      await expectSameImport(path.basename(file), bytes, `example #${_i}`)
    })
  })
})
