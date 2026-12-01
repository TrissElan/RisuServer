// 모듈 교차 확인: 원본(reference/src/ts/process/modules.ts)의 exportModuleLegacy, exportModule, readModule, importModule 을 실제로 실행해
// 이 프로젝트(src/formats/module)와 비교한다.
// (A) 원본 내보내기 -> 이 프로젝트 읽기 == 원본이 같은 파일을 읽은 결과
// (B) 이 프로젝트 내보내기 -> 원본 읽기 == 이 프로젝트가 같은 파일을 읽은 결과
// (C) 같은 입력을 양쪽이 내보낸 파일 비교(.risum 바이트, module charx 의 zip 항목·card.json·module.risum·전체 바이트)
// (D) 같은 파일을 양쪽이 읽은 결과(합성 파일, example/모듈)
import { readFileSync } from 'node:fs'
import path from 'node:path'
import * as fflate from 'fflate'
import { beforeEach, describe, expect, it } from 'vitest'
import { convertExternalLorebook } from '../src/engine/lorebook/externalLorebook'
import {
  applyRisumLowLevelAccessAnswer,
  encodeRisum,
  getRisumFileName,
  importModuleJson,
  readRisum,
} from '../src/formats/module/moduleFile'
import { CharxModuleUnreadableError } from '../src/formats/card/import/types'
import { exportModuleCharxToBuffer, importModuleFromCharx } from '../src/formats/module/moduleCharx'
import { MemoryAssetStore } from './helpers/assetStore'
import { describeCharx, expectBytesEqual } from './helpers/cardCompare'
import { errorsOf, FIXED_TIME, withFixedTime } from './helpers/cardRun'
import { diffPaths, expectSame, omitPaths, runProject, toPlain } from './helpers/compare'
import type { OmitRule } from './helpers/compare'
import { exampleFiles } from './helpers/examples'
import { parityIds } from './helpers/ids'
import { installOriginalImageFake, prepareStoreImages } from './helpers/imageFake'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { makeProjectDeps } from './helpers/projectDeps'
import { alertHistory, alertMark, answers, installAlertFake, noticeList, queueAnswer, queueFileChoice, takeDownloads } from './helpers/ui'
import { buildModuleFixtures } from './fixtures/modules'
import type { ModuleFixture } from './fixtures/modules'

const decodeRPack = async (b: Uint8Array) => (await import('src/ts/rpack/rpack_js')).decodeRPack(b)

// ---- 빼는 필드(3.4). 같아지면 빼지 않는다. 다를 때만 확인한 사실과 함께 적는다. ----
const OMIT_MODULE: OmitRule[] = []

beforeEach(async () => {
  await installAlertFake()
  parityIds.reset()
})

const fixtures: ModuleFixture[] = await buildModuleFixtures()
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

// ---- 내보내기 ----
async function originalRisum(m: any, store: MemoryAssetStore, opt: { saveData?: boolean; compression?: boolean; imageFake?: boolean } = {}) {
  const mod = await import('src/ts/process/modules')
  await prepareOriginalDb({ imageCompression: opt.compression ?? false })
  await installOriginalAssetStore(store)
  parityIds.reset()
  const fake = opt.imageFake ? installOriginalImageFake() : null
  const mark = alertMark()
  try {
    const bytes: Uint8Array = await mod.exportModuleLegacy(toPlain(m), opt.saveData ? { alertEnd: false } : { alertEnd: false, saveData: false })
    const downloads = await takeDownloads()
    return { bytes: new Uint8Array(bytes), downloads, alerts: alertHistory.slice(mark) }
  } finally {
    fake?.restore()
  }
}

async function projectRisum(m: any, store: MemoryAssetStore, opt: { compression?: boolean; imageFake?: boolean } = {}) {
  const { exportDeps } = makeProjectDeps(store, { compression: opt.compression, canvasInstalled: opt.imageFake, nowMs: FIXED_TIME.getTime() })
  return runProject(() => encodeRisum(toPlain(m), { readImage: exportDeps.readImage, compressImage: exportDeps.compressImage }))
}

async function originalModuleCharx(m: any, store: MemoryAssetStore) {
  const mod = await import('src/ts/process/modules')
  await prepareOriginalDb({ imageCompression: false })
  await installOriginalAssetStore(store)
  parityIds.reset()
  const mark = alertMark()
  let threw: string | undefined
  try {
    await mod.exportModule(toPlain(m), { alertEnd: false })
  } catch (e: any) {
    threw = String(e?.message ?? e)
  }
  const downloads = await takeDownloads()
  return { downloads, alerts: alertHistory.slice(mark), threw }
}

async function projectModuleCharx(m: any, store: MemoryAssetStore) {
  parityIds.reset()
  const { exportDeps } = makeProjectDeps(store, { nowMs: FIXED_TIME.getTime() })
  try {
    return { value: await runProject(() => exportModuleCharxToBuffer(toPlain(m), exportDeps)) }
  } catch (e: any) {
    return { threw: String(e?.message ?? e) }
  }
}

// ---- 읽기 ----
interface ModuleRead {
  kind: 'module' | 'none' | 'threw'
  module?: any
  detail?: string
  // 낸 알림(종류가 'error', 'normal' 인 것만, 순서대로 '<종류> <키>'). 원본 쪽은 알림 기록에서 읽고, 이 프로젝트 쪽은 결과 값에서 만든다(아래 projectXxx 주석).
  alerts: string[]
  // 끝났을 때 쓰이지 않고 남은 준비한 답의 개수
  leftAnswers: number
  // 원본 쪽에서 뜬 확인창(띄운 원본 함수 이름과 넣은 답). 원본 함수만 채운다.
  asks?: { origin: string; answer?: string }[]
}

function asksOf(records: typeof alertHistory) {
  return records.filter((a) => a.type === 'ask').map((a) => ({ origin: a.origin ?? 'unknown', answer: a.answer }))
}

async function originalImportModule(name: string, bytes: Uint8Array, store: MemoryAssetStore, ans: string[] = []): Promise<ModuleRead> {
  const mod = await import('src/ts/process/modules')
  const db = await prepareOriginalDb({ imageCompression: false })
  db.modules = []
  await installOriginalAssetStore(store)
  parityIds.reset()
  for (const a of ans) queueAnswer(a)
  queueFileChoice(name, new Uint8Array(bytes))
  const mark = alertMark()
  let threw: string | undefined
  try {
    await mod.importModule()
  } catch (e: any) {
    threw = `${e?.name}: ${e?.message}`
  }
  const alerts = noticeList(alertHistory.slice(mark))
  const asks = asksOf(alertHistory.slice(mark))
  const leftAnswers = answers.length
  answers.length = 0
  if (threw !== undefined) return { kind: 'threw', detail: threw, alerts, leftAnswers, asks }
  if (db.modules.length === 0) return { kind: 'none', alerts, leftAnswers, asks }
  const m = db.modules[db.modules.length - 1]
  if (m === undefined) return { kind: 'none', detail: 'undefined 가 들어감', alerts, leftAnswers, asks }
  return { kind: 'module', module: toPlain(m), alerts, leftAnswers, asks }
}

async function originalReadModule(bytes: Uint8Array, store: MemoryAssetStore, ans: string[] = []): Promise<ModuleRead> {
  const mod = await import('src/ts/process/modules')
  await prepareOriginalDb({ imageCompression: false })
  await installOriginalAssetStore(store)
  parityIds.reset()
  for (const a of ans) queueAnswer(a)
  const mark = alertMark()
  let out: Pick<ModuleRead, 'kind' | 'module' | 'detail'>
  try {
    // 원본 앱은 브라우저 Buffer 를 넘긴다(characterCards.ts:159, modules.ts:289, App.svelte:94)
    const m = await mod.readModule((globalThis as any).__parityBrowserBuffer.from(bytes))
    out = m === undefined ? { kind: 'none' } : { kind: 'module', module: toPlain(m) }
  } catch (e: any) {
    out = { kind: 'threw', detail: `${e?.name}: ${e?.message}` }
  }
  const alerts = noticeList(alertHistory.slice(mark))
  const asks = asksOf(alertHistory.slice(mark))
  const leftAnswers = answers.length
  answers.length = 0
  return { ...out, alerts, leftAnswers, asks }
}

// ---- 이 프로젝트 쪽의 알림 목록 ----
// 이 프로젝트에는 알림을 띄우는 app 계층이 아직 없어서, 아래 대응표는 테스트가 대신 만든다. 근거는 이 프로젝트 쪽 src 주석과 원본 줄이다.
// 문구 키: noData = reference/src/lang/en.ts:20, successImport = reference/src/lang/en.ts:788.

// .risum 읽기(readRisum, src/formats/module/moduleFile.ts:111,256-269).
// via 'importModule': 원본 importModule 의 .risum 갈래(modules.ts:287-296)와 비교한다. readModule 이 잘못된 파일이면 그 안에서 noData(modules.ts:144-166,224-227)를 띄우고
//   undefined 를 돌려주어 importModule 이 그 undefined 를 db.modules 에 넣는다(kind 'none'). 던지면 catch 가 noData 를 띄운다(290-293, kind 'none').
// via 'readModule': 원본 readModule 을 직접 부르는 비교. 던지면 알림 없이 그대로 던진다(kind 'threw').
async function projectReadRisum(bytes: Uint8Array, store: MemoryAssetStore, answersIn: string[] = [], via: 'importModule' | 'readModule' = 'importModule'): Promise<ModuleRead> {
  const ans = [...answersIn]
  parityIds.reset()
  const assets = store.asCardAssetStore()
  try {
    const r = await runProject(() => readRisum(new Uint8Array(bytes), { saveAsset: (d) => assets.saveAsset(d), sleep, newId: () => parityIds.next() }))
    if (!r) return { kind: 'none', alerts: ['error noData'], leftAnswers: ans.length }
    let m = r.module
    if (r.needsLowLevelAccessConfirm) {
      m = applyRisumLowLevelAccessAnswer(m, ans.shift() === 'yes')
    }
    return { kind: 'module', module: toPlain(m), alerts: [], leftAnswers: ans.length }
  } catch (e: any) {
    const detail = `${e?.name}: ${e?.message}`
    if (via === 'readModule') return { kind: 'threw', detail, alerts: [], leftAnswers: ans.length }
    return { kind: 'none', detail, alerts: ['error noData'], leftAnswers: ans.length }
  }
}

// .charx 가져오기(importModuleFromCharx, src/formats/module/moduleCharx.ts:53-64). 원본 importModule 의 .charx 갈래(modules.ts:266-285).
async function projectImportCharxModule(name: string, bytes: Uint8Array, store: MemoryAssetStore, ans: string[] = []): Promise<ModuleRead> {
  parityIds.reset()
  const answersLeft = [...ans]
  const { importDeps } = makeProjectDeps(store, { nowMs: FIXED_TIME.getTime(), answers: answersLeft })
  const r = await runProject(() => importModuleFromCharx(name, new Uint8Array(bytes), importDeps))
  const leftAnswers = answersLeft.length
  if (r.status === 'imported') return { kind: 'module', module: toPlain(r.module), alerts: ['normal successImport'], leftAnswers }
  let alerts: string[]
  if (r.reason === 'notImported') {
    // 읽기 결과가 오류면 importCharacterProcess 안의 noData 뒤 importModule 의 noData(275) 두 번. 거절(cancelled)이면 알림 없이 끝나 importModule 의 noData 한 번.
    if (r.importResult.status === 'error') alerts = [`error ${r.importResult.error}`, 'error noData']
    else if (r.importResult.status === 'cancelled') alerts = ['error noData']
    else alerts = [`(알 수 없는 결과 ${r.importResult.status})`]
  } else if (r.cause instanceof CharxModuleUnreadableError) {
    // readModule 의 noData -> TypeError -> catch 의 noData(281-282) -> successImport(284)
    alerts = ['error noData', 'error noData', 'normal successImport']
  } else {
    // 그 밖의 예외: catch 의 noData -> successImport
    alerts = ['error noData', 'normal successImport']
  }
  return { kind: 'none', detail: r.reason, alerts, leftAnswers }
}

// JSON 가져오기(importModuleJson, src/formats/module/moduleFile.ts:271-341). 원본 importModule 의 JSON 갈래(modules.ts:298-359).
// 알림: module -> 없음. noData -> 결과의 alert 종류를 그대로 쓴다('error' = 원본 alertError, modules.ts:301-306 의 name/id 없음. 'normal' = 원본 alertNormal, 357-359 의 그 밖).
//
// 이 사례는 '형식 처리(importModuleJson)만 비교'한다. lowLevelAccess 거절 판단(원본 modules.ts:309-314)은 이 프로젝트에 app 계층 함수가 생기면
// 그 함수를 불러 비교하도록 바꿔야 한다. 지금은 아래에서 테스트가 대신 답을 읽어 거절을 흉내 낸다.
function projectImportJsonModule(bytes: Uint8Array, answersIn: string[] = []): ModuleRead {
  const ans = [...answersIn]
  parityIds.reset()
  const r = importModuleJson(new Uint8Array(bytes), { newId: () => parityIds.next(), convertExternalLorebook })
  if (r.kind === 'noData') return { kind: 'none', alerts: [`${r.alert} noData`], leftAnswers: ans.length }
  // 원본은 JSON 모듈의 lowLevelAccess 확인을 거절하면 가져오기 자체를 하지 않는다(modules.ts:309-314)
  if (r.needsLowLevelAccessConfirm && ans.shift() !== 'yes') return { kind: 'none', alerts: [], leftAnswers: ans.length }
  return { kind: 'module', module: toPlain(r.module), alerts: [], leftAnswers: ans.length }
}

// 두 결과를 비교한다. 순서: 종류, 알림(순서 포함 배열 전체), 준비한 답 소비, 모듈 내용.
// answerMode 'byOriginal' 은 example 파일 읽기 전용이다. 파일마다 확인창이 뜨는지 미리 알 수 없어, 원본에 답을 모두 주고 원본이 쓴 개수 k 를 센 뒤
// 이 프로젝트에는 앞의 k 개만 주어 이 프로젝트 쪽 남은 답이 0 인지 본다(호출하는 쪽이 k 개만 준다). 그 밖은 모두 기본('exact') 모드로 양쪽 남은 답이 0 이어야 한다.
function expectSameRead(o: ModuleRead, p: ModuleRead, label: string, expectKind?: 'module' | 'none', answerMode: 'exact' | 'byOriginal' = 'exact') {
  expect(p.kind, `${label}: 읽기 결과 종류(원본=${o.kind} ${o.detail ?? ''})`).toBe(o.kind)
  if (expectKind) expect(o.kind, `${label}: 기대한 결과 종류`).toBe(expectKind)
  expect(p.alerts, `${label}: 알림 목록(원본=${JSON.stringify(o.alerts)})`).toEqual(o.alerts)
  if (answerMode === 'exact') expect(o.leftAnswers, `${label}: 준비한 답이 쓰이지 않았다(원본 쪽 남은 답 개수)`).toBe(0)
  expect(p.leftAnswers, `${label}: 준비한 답이 쓰이지 않았다(이 프로젝트 쪽 남은 답 개수)`).toBe(0)
  if (o.kind === 'module') {
    expectSame(omitPaths(o.module, OMIT_MODULE), omitPaths(p.module, OMIT_MODULE), label)
  }
}

// 비교가 아닌 곳(왕복 차이)에서 쓰는 검사: 각 읽기에서 준비한 답이 쓰였는지
function expectReadsUsedAnswers(label: string, ...reads: ModuleRead[]) {
  for (const r of reads) expect(r.leftAnswers, `${label}: 준비한 답이 쓰이지 않았다`).toBe(0)
}

// card.json(chara_card_v3 최소 카드)과 머리 바이트가 틀린 module.risum 을 넣은 charx(zip)
function brokenModuleCharx(): Uint8Array {
  const card = {
    spec: 'chara_card_v3',
    spec_version: '3.0',
    data: {
      name: '깨진 모듈 카드', description: '', personality: '', scenario: '', first_mes: '', mes_example: '', creator_notes: '',
      system_prompt: '', post_history_instructions: '', alternate_greetings: [], tags: [], creator: '', character_version: '1',
      extensions: {}, group_only_greetings: [], assets: [],
    },
  }
  return fflate.zipSync({
    'card.json': new Uint8Array(Buffer.from(JSON.stringify(card), 'utf-8')),
    'module.risum': new Uint8Array([1, 0, 0, 0, 0, 0]),
  })
}

// ======================= (C) .risum 내보내기 =======================
describe('(C) .risum 내보내기: 원본 exportModuleLegacy vs encodeRisum', () => {
  for (const fx of fixtures) {
    it(`${fx.id} 바이트 완전 일치`, async () => {
      const o = await originalRisum(fx.module, fx.store.clone())
      expect(errorsOf(o.alerts)).toEqual([])
      const p = await projectRisum(fx.module, fx.store.clone())
      expectBytesEqual(o.bytes, p, `${fx.id} .risum`)
      expect(o.downloads.length, 'saveData:false 이면 내려받지 않는다').toBe(0)
    })
  }

  it('saveData 기본값: 내려받는 이름과 바이트', async () => {
    const fx = fixtures.find((f) => f.id === 'assets')!
    const o = await originalRisum(fx.module, fx.store.clone(), { saveData: true })
    const p = await projectRisum(fx.module, fx.store.clone())
    expect(o.downloads.length).toBe(1)
    expect(getRisumFileName(fx.module.name)).toBe(o.downloads[0].name)
    expectBytesEqual(o.downloads[0].data, p, '내려받은 .risum')
    expectBytesEqual(o.bytes, p, '돌려준 바이트')
  })

  it('압축을 켠 .risum(그림 가짜)', async () => {
    const fx = fixtures.find((f) => f.id === 'assets')!
    const sa = fx.store.clone()
    await prepareStoreImages(sa)
    const o = await originalRisum(fx.module, sa, { compression: true, imageFake: true })
    const p = await projectRisum(fx.module, fx.store.clone(), { compression: true, imageFake: true })
    expectBytesEqual(o.bytes, p, '압축 .risum')
    const plain = await originalRisum(fx.module, fx.store.clone())
    expect(Buffer.compare(Buffer.from(plain.bytes), Buffer.from(o.bytes)), '압축이 결과를 바꿔야 한다').not.toBe(0)
  })

  it('원본 바이트를 형식 그대로 풀면 머리 111,0 과 module/type 이 있다(비교가 헛돌지 않는지)', async () => {
    const fx = fixtures.find((f) => f.id === 'assetsGhost')!
    const o = await originalRisum(fx.module, fx.store.clone())
    const { unpackRisum } = await import('./helpers/unpack')
    const u = await unpackRisum(o.bytes, decodeRPack)
    expect([u.magic, u.version]).toEqual([111, 0])
    expect(u.main.type).toBe('risuModule')
    expect(u.main.module.name).toBe('없는 에셋 모듈')
    expect(u.assets.length).toBe(2)
    expect(u.assets[1].data.length, '읽을 수 없는 경로는 빈 버퍼').toBe(0)
    expect(u.trailingBytes).toBe(0)
  })
})

// ======================= (A)(B) .risum 읽기 =======================
describe('(A)(B) .risum 읽기', () => {
  for (const fx of fixtures) {
    const answerSets = fx.module.lowLevelAccess ? [['yes'], ['no']] : [[]]
    for (const ans of answerSets) {
      const suffix = ans.length ? ` 확인답=${ans[0]}` : ''
      it(`(A) 원본이 내보낸 ${fx.id}${suffix}: importModule/readModule vs readRisum`, async () => {
        await withFixedTime(async () => {
          const o = await originalRisum(fx.module, fx.store.clone())
          const viaImport = await originalImportModule(`${fx.module.name}.risum`, o.bytes, new MemoryAssetStore(), ans)
          const viaRead = await originalReadModule(o.bytes, new MemoryAssetStore(), ans)
          const p = await projectReadRisum(o.bytes, new MemoryAssetStore(), ans)
          const pr = await projectReadRisum(o.bytes, new MemoryAssetStore(), ans, 'readModule')
          expectSameRead(viaImport, p, `${fx.id} A importModule`, 'module')
          expectSameRead(viaRead, pr, `${fx.id} A readModule`, 'module')
        })
      })
      it(`(B) 이 프로젝트가 내보낸 ${fx.id}${suffix}`, async () => {
        await withFixedTime(async () => {
          const bytes = await projectRisum(fx.module, fx.store.clone())
          const viaImport = await originalImportModule(`${fx.module.name}.risum`, bytes, new MemoryAssetStore(), ans)
          const p = await projectReadRisum(bytes, new MemoryAssetStore(), ans)
          expectSameRead(viaImport, p, `${fx.id} B`, 'module')
        })
      })
    }
  }

  const bad: [string, Uint8Array][] = [
    ['머리 바이트가 틀림', new Uint8Array([1, 0, 0, 0, 0, 0])],
    ['버전이 틀림', new Uint8Array([111, 1, 0, 0, 0, 0])],
  ]
  for (const [label, bytes] of bad) {
    it(`(D) 잘못된 .risum: ${label}`, async () => {
      // 원본 readModule 을 직접 부르는 비교(알림 noData 한 번, 결과 없음)
      const o = await originalReadModule(bytes, new MemoryAssetStore())
      const p = await projectReadRisum(bytes, new MemoryAssetStore(), [], 'readModule')
      expectSameRead(o, p, label, 'none')
      expect(o.alerts, `${label}: 원본 readModule 의 알림`).toEqual(['error noData'])
      // 원본 importModule 의 .risum 갈래(알림 noData 한 번, undefined 가 들어감)
      const oi = await originalImportModule('bad.risum', bytes, new MemoryAssetStore())
      const pi = await projectReadRisum(bytes, new MemoryAssetStore())
      expectSameRead(oi, pi, `${label} (importModule)`, 'none')
    })
  }
})

// ======================= (C) module charx 내보내기 =======================
describe('(C) module charx 내보내기: 원본 exportModule vs exportModuleCharxToBuffer', () => {
  for (const fx of fixtures) {
    it(`${fx.id}`, async () => {
      await withFixedTime(async () => {
        const o = await originalModuleCharx(fx.module, fx.store.clone())
        const p = await projectModuleCharx(fx.module, fx.store.clone())
        if (fx.mcp || fx.ghost) {
          // mcp 가 있는 모듈, 읽을 수 없는 에셋 경로가 있는 모듈은 양쪽 모두 오류인지만 본다(charx 는 에셋을 읽어야 한다).
          expect(errorsOf(o.alerts).length > 0 || !!o.threw, '원본이 오류').toBe(true)
          expect(o.downloads.length, '원본이 파일을 내려받지 않음').toBe(0)
          expect(p.threw, '이 프로젝트가 오류').toBeTruthy()
          return
        }
        expect(errorsOf(o.alerts), `${fx.id}: 원본 오류`).toEqual([])
        expect(o.threw).toBeUndefined()
        expect(o.downloads.length).toBe(1)
        expect(p.threw).toBeUndefined()
        const od = o.downloads[0]
        expect(p.value!.fileName, '내려받는 파일 이름').toBe(od.name)
        expect(od.name).toBe(`${fx.module.name}.module.charx`)
        const da = await describeCharx(od.data, decodeRPack)
        const db = await describeCharx(p.value!.data, decodeRPack)
        expectSame(da.names, db.names, 'zip 항목 이름')
        expectSame(da, db, 'module charx 풀어낸 내용')
        expectBytesEqual(od.data, p.value!.data, `${fx.id} module charx 전체 바이트`)
      })
    })
  }
})

// ======================= (A)(B)(D) module charx 읽기 =======================
describe('(A)(B) module charx 읽기: 원본 importModule(.charx) vs importModuleFromCharx', () => {
  for (const fx of fixtures.filter((f) => !f.mcp && !f.ghost)) {
    const answerSets = fx.module.lowLevelAccess ? [['yes'], ['no']] : [[]]
    for (const ans of answerSets) {
      const suffix = ans.length ? ` 확인답=${ans[0]}` : ''
      it(`(A) 원본이 내보낸 ${fx.id}${suffix}`, async () => {
        await withFixedTime(async () => {
          const o = await originalModuleCharx(fx.module, fx.store.clone())
          const bytes = o.downloads[0].data
          const oi = await originalImportModule(o.downloads[0].name, bytes, new MemoryAssetStore(), ans)
          const pi = await projectImportCharxModule(o.downloads[0].name, bytes, new MemoryAssetStore(), ans)
          expectSameRead(oi, pi, `${fx.id} A`, ans[0] === 'no' ? 'none' : 'module')
        })
      })
      it(`(B) 이 프로젝트가 내보낸 ${fx.id}${suffix}`, async () => {
        await withFixedTime(async () => {
          const p = await projectModuleCharx(fx.module, fx.store.clone())
          const bytes = p.value!.data
          const oi = await originalImportModule(p.value!.fileName, bytes, new MemoryAssetStore(), ans)
          const pi = await projectImportCharxModule(p.value!.fileName, bytes, new MemoryAssetStore(), ans)
          expectSameRead(oi, pi, `${fx.id} B`, ans[0] === 'no' ? 'none' : 'module')
        })
      })
    }
  }
})

const exampleModules = exampleFiles('모듈', ['.charx', '.risum', '.json'])
describe('(D) example/모듈 을 양쪽이 읽은 결과', () => {
  for (const file of exampleModules) {
    const base = path.basename(file)
    for (const ans of [['yes'], ['no']]) {
      it(`${base} 확인답=${ans[0]}`, async () => {
        const data = new Uint8Array(readFileSync(file))
        await withFixedTime(async () => {
          const oi = await originalImportModule(base, data, new MemoryAssetStore(), ans)
          // 파일마다 확인창이 뜨는지 미리 알 수 없어 'byOriginal' 모드로 답 개수를 맞춘다(expectSameRead 위 주석): 원본이 쓴 개수만큼만 이 프로젝트에 준다.
          const given = ans.slice(0, ans.length - oi.leftAnswers)
          let pi: ModuleRead
          if (base.endsWith('.charx')) pi = await projectImportCharxModule(base, data, new MemoryAssetStore(), given)
          else if (base.endsWith('.risum')) pi = await projectReadRisum(data, new MemoryAssetStore(), given)
          else pi = projectImportJsonModule(data, given)
          // 기대 결과 종류. 원본에서 뜬 확인창을 띄운 함수와 받은 답으로 정한다(두 곳의 문구가 같아 문구로는 구별할 수 없다).
          // 원본: reference/src/ts/alert.ts:195-205, characterCards.ts:159,969-974, modules.ts:254-256,311-315
          const asks = oi.asks ?? []
          // 확인창을 띄운 함수가 알려진 것이어야 한다(스택에서 못 찾으면 계산이 틀리므로 여기서 실패시킨다)
          const known = base.endsWith('.charx') ? ['readModule', 'importCharacterCardSpec'] : base.endsWith('.risum') ? ['readModule'] : ['importModule']
          for (const a of asks) expect(known, `${base}: 확인창을 띄운 함수`).toContain(a.origin)
          expect(asks.filter((a) => a.answer !== undefined).length, `${base}: 쓰인 답 개수`).toBe(ans.length - oi.leftAnswers)
          // 가져오기를 멈추게 하는 확인창: .charx 는 카드 쪽(characterCards.ts:969-974), .json 은 importModule(modules.ts:311-315).
          // .risum 의 readModule 거절(modules.ts:254-256)과 charx 안 module.risum 의 거절은 lowLevelAccess 만 끈다.
          const blocking = base.endsWith('.charx') ? 'importCharacterCardSpec' : base.endsWith('.json') ? 'importModule' : null
          const stopped = asks.some((a) => a.origin === blocking && a.answer !== 'yes')
          const expectKind = stopped ? 'none' : 'module'
          if (process.env.PARITY_VERBOSE === '1') process.stderr.write(`ASKS ${base} ${ans[0]}: ${JSON.stringify(asks)}\n`)
          expectSameRead(oi, pi, `example ${base}`, expectKind, 'byOriginal')
        })
      })
    }
  }

  // 깨진 module.risum 이 든 charx. 원본 importModule 의 .charx 갈래: importCharacterProcess 의 readModule 이 noData 를 띄우고 undefined 를 돌려주면(modules.ts:144-148)
  // md.trigger 에서 TypeError(characterCards.ts:159-162), catch 에서 noData(modules.ts:280-283), 그 뒤 successImport(284). 원본 CharXImporter 가 module.risum 을 moduleData 로 담는다(processzip.ts:368-372).
  it('깨진 module.risum 이 든 charx', async () => {
    const data = brokenModuleCharx()
    await withFixedTime(async () => {
      const oi = await originalImportModule('broken.charx', data, new MemoryAssetStore())
      expect(oi.alerts, '원본 알림').toEqual(['error noData', 'error noData', 'normal successImport'])
      const pi = await projectImportCharxModule('broken.charx', data, new MemoryAssetStore())
      expectSameRead(oi, pi, 'broken.charx', 'none')
    })
  })

  // 읽은 example 모듈을 양쪽이 다시 내보낸다(.risum 과 module charx)
  for (const file of exampleModules.filter((f) => f.endsWith('.charx'))) {
    const base = path.basename(file)
    it(`${base} 읽은 뒤 다시 내보내기`, async () => {
      const data = new Uint8Array(readFileSync(file))
      await withFixedTime(async () => {
        const store = new MemoryAssetStore()
        // 이 읽기는 다시 내보내기를 위한 준비이고 비교가 아니므로 알림·답 소비 검사를 걸지 않는다. 결과가 module 인지만 본다.
        const oi = await originalImportModule(base, data, store, ['yes'])
        expect(oi.kind).toBe('module')
        const o1 = await originalRisum(oi.module, store.clone())
        const p1 = await projectRisum(oi.module, store.clone())
        expectBytesEqual(o1.bytes, p1, `${base} 다시 .risum`)
        const o2 = await originalModuleCharx(oi.module, store.clone())
        const p2 = await projectModuleCharx(oi.module, store.clone())
        expect(o2.downloads.length).toBe(1)
        expect(p2.value!.fileName).toBe(o2.downloads[0].name)
        expectBytesEqual(o2.downloads[0].data, p2.value!.data, `${base} 다시 module charx`)
      })
    })
  }
})

// ======================= 모듈 JSON 가져오기 =======================
const jsonBytes = (o: unknown) => new Uint8Array(Buffer.from(typeof o === 'string' ? o : JSON.stringify(o), 'utf-8'))
const jsonCases: { label: string; data: Uint8Array; ans?: string[]; expectKind?: 'module' | 'none' }[] = [
  { label: "type 'risuModule'", data: jsonBytes({ type: 'risuModule', name: 'json 모듈', id: 'x', description: 'd', regex: [] }), expectKind: 'module' },
  { label: "type 'risuModule' + mcp(지워짐)", data: jsonBytes({ type: 'risuModule', name: 'json 모듈', id: 'x', description: 'd', mcp: { url: 'u' } }), expectKind: 'module' },
  { label: "type 'risuModule' 이름 없음", data: jsonBytes({ type: 'risuModule', id: 'x' }), expectKind: 'none' },
  { label: "type 'risuModule' id 없음", data: jsonBytes({ type: 'risuModule', name: 'n' }), expectKind: 'none' },
  { label: "type 'risuModule' lowLevelAccess 확인답=yes", data: jsonBytes({ type: 'risuModule', name: 'n', id: 'x', description: '', lowLevelAccess: true }), ans: ['yes'], expectKind: 'module' },
  { label: "type 'risuModule' lowLevelAccess 확인답=no", data: jsonBytes({ type: 'risuModule', name: 'n', id: 'x', description: '', lowLevelAccess: true }), ans: ['no'], expectKind: 'none' },
  { label: "type 'risu' 배열(이름 있음)", data: jsonBytes({ type: 'risu', name: '로어', description: 'dd', data: [{ key: 'a', secondkey: '', insertorder: 1, comment: '', content: 'c', mode: 'normal', alwaysActive: false, selective: false }] }), expectKind: 'module' },
  { label: "type 'risu' 배열(이름 없음)", data: jsonBytes({ type: 'risu', data: [] }), expectKind: 'module' },
  { label: "type 'risu' 인데 data 가 배열이 아님", data: jsonBytes({ type: 'risu', data: { a: 1 } }), expectKind: 'none' },
  {
    label: 'entries(외부 로어북)',
    data: jsonBytes({ name: '외부', entries: { '0': { uid: 0, key: ['a', 'b'], keysecondary: ['c'], comment: 'cm', content: 'ct', constant: false, selective: true, order: 5, position: 0, disable: false } } }),
    expectKind: 'module',
  },
  { label: "type 'regex'", data: jsonBytes({ type: 'regex', name: '정규식', data: [{ comment: 'c', in: 'a', out: 'b', type: 'editinput' }] }), expectKind: 'module' },
  { label: "type 'regex' 인데 data 없음", data: jsonBytes({ type: 'regex' }), expectKind: 'none' },
  { label: '알 수 없는 JSON', data: jsonBytes({ foo: 'bar' }), expectKind: 'none' },
  { label: 'JSON 문법 오류', data: jsonBytes('{not json'), expectKind: 'none' },
  { label: 'JSON null', data: jsonBytes('null'), expectKind: 'none' },
  { label: 'JSON 숫자', data: jsonBytes('5'), expectKind: 'none' },
  { label: 'JSON 문자열 "risuModule"', data: jsonBytes('"risuModule"'), expectKind: 'none' },
  // [].entries 는 Array.prototype.entries 함수라 참이다. 원본은 entries 갈래를 타서 알림 없이 빈 로어북 모듈을 넣는다(modules.ts:333-343).
  { label: 'JSON 빈 배열', data: jsonBytes('[]'), expectKind: 'module' },
]

describe('(D) 모듈 JSON 가져오기: 원본 importModule 의 JSON 갈래 vs importModuleJson', () => {
  for (const jc of jsonCases) {
    it(jc.label, async () => {
      await withFixedTime(async () => {
        const o = await originalImportModule('m.json', jc.data, new MemoryAssetStore(), [...(jc.ans ?? [])])
        const p = projectImportJsonModule(jc.data, [...(jc.ans ?? [])])
        expectSameRead(o, p, jc.label, jc.expectKind)
      })
    })
  }
})

// ======================= 왕복 차이 =======================
// 이 프로젝트끼리 왕복하면 id 만 달라지던 것이 원본끼리 왕복해도 같은지 본다.
describe('왕복 차이: 원본끼리와 이 프로젝트끼리가 같은 곳에서 달라진다', () => {
  const pathsOf = (a: any, b: any) => diffPaths(toPlain(a), toPlain(b)).map((d) => d.path)
  for (const fx of fixtures.filter((f) => !f.mcp && !f.ghost && !f.module.lowLevelAccess)) {
    it(`${fx.id} .risum`, async () => {
      await withFixedTime(async () => {
        const o = await originalRisum(fx.module, fx.store.clone())
        const oRead = await originalImportModule('r.risum', o.bytes, new MemoryAssetStore())
        const pBytes = await projectRisum(fx.module, fx.store.clone())
        const pRead = await projectReadRisum(pBytes, new MemoryAssetStore())
        expectReadsUsedAnswers(`${fx.id} .risum 왕복`, oRead, pRead)
        const oP = pathsOf(fx.module, oRead.module)
        const pP = pathsOf(fx.module, pRead.module)
        expect(pP).toEqual(oP)
        // 에셋 경로는 읽을 때 저장소가 정한 값이라 입력과 같다(같은 경로 규칙의 가짜 저장소)
        if (process.env.PARITY_VERBOSE === '1') process.stderr.write(`ROUNDTRIP module risum ${fx.id}: ${JSON.stringify(oP)}\n`)
      })
    })
    it(`${fx.id} module charx`, async () => {
      await withFixedTime(async () => {
        const o = await originalModuleCharx(fx.module, fx.store.clone())
        const oRead = await originalImportModule(o.downloads[0].name, o.downloads[0].data, new MemoryAssetStore())
        const p = await projectModuleCharx(fx.module, fx.store.clone())
        const pRead = await projectImportCharxModule(p.value!.fileName, p.value!.data, new MemoryAssetStore())
        expectReadsUsedAnswers(`${fx.id} module charx 왕복`, oRead, pRead)
        const oP = pathsOf(fx.module, oRead.module)
        const pP = pathsOf(fx.module, pRead.module)
        expect(pP).toEqual(oP)
        if (process.env.PARITY_VERBOSE === '1') process.stderr.write(`ROUNDTRIP module charx ${fx.id}: ${JSON.stringify(oP)}\n`)
      })
    })
  }
})
