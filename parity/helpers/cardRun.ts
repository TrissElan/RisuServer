// 카드 교차 확인용 실행 도우미. 원본 함수는 reference/src/ts 의 것을 그대로 불러 실행하고,
// 이 프로젝트 함수는 projectDeps 가 만든 deps 로 부른다. 가짜는 바깥 세계(저장소·알림·내려받기·시각)뿐이다.
import { expect, vi } from 'vitest'
import sharp from 'sharp'
import { exportCharacterCardToBuffer } from '../../src/formats/card/export/exportCharacterCard'
import type { CardExportSpec, CardExportType } from '../../src/formats/card/export/exportCharacterCard'
import { importCharacterFile } from '../../src/formats/card/import/importCharacterFile'
import type { CardImportResult } from '../../src/formats/card/import/types'
import type { MemoryAssetStore } from './assetStore'
import { alertHistory, alertKey, alertMark, answers, queueAnswer, takeDownloads } from './ui'
import type { AlertRecord } from './ui'
import { runProject, toPlain } from './compare'
import { parityIds } from './ids'
import { installOriginalAssetStore, prepareOriginalDb } from './originalDb'
import { installOriginalImageFake } from './imageFake'
import { makeProjectDeps } from './projectDeps'

export const FIXED_TIME = new Date('2026-03-04T05:06:07.000Z')

// 시각만 고정한다(타이머는 진짜). 원본 Date.now() 와 이 프로젝트 deps.now() 가 같은 값이 된다.
export async function withFixedTime<T>(fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(FIXED_TIME)
  try {
    return await fn()
  } finally {
    vi.useRealTimers()
  }
}

// 글자 청크가 없는 PNG(sharp 로 만든 것)
export async function makePng(r: number, g: number, b: number, w = 2, h = 2): Promise<Uint8Array> {
  const buf = await sharp({ create: { width: w, height: h, channels: 4, background: { r, g, b, alpha: 1 } } }).png().toBuffer()
  return new Uint8Array(buf)
}

export interface RunOptions {
  compression?: boolean
  imageFake?: boolean // 원본 쪽에 canvas·Image 가짜를 설치(compression 이 참이거나 writeJpeg·reencodeImage 가 필요할 때)
  timeZone?: string // 이 프로젝트 쪽 zip 항목 시각의 사용자 시간대. 없으면 이 프로세스의 지역 시간대(projectExportCard 만 읽는다)
}

export interface OriginalExportOut {
  bytes?: Uint8Array
  download?: { name: string; data: Uint8Array }
  alerts: AlertRecord[]
}

export async function originalExportCard(char: any, type: CardExportType, spec: CardExportSpec, store: MemoryAssetStore, opt: RunOptions = {}): Promise<OriginalExportOut> {
  const cc = await import('src/ts/characterCards')
  const api = await import('src/ts/globalApi.svelte')
  await prepareOriginalDb({ imageCompression: opt.compression ?? false })
  await installOriginalAssetStore(store)
  parityIds.reset()
  const fake = opt.imageFake ? installOriginalImageFake() : null
  const mark = alertMark()
  try {
    const copy = toPlain(char)
    if (type === 'json') {
      await cc.exportCharacterCard(copy, type, { spec })
      const files = await takeDownloads()
      return { download: files[0], alerts: alertHistory.slice(mark) }
    }
    const writer = new api.VirtualWriter()
    await cc.exportCharacterCard(copy, type, { writer, spec })
    return { bytes: new Uint8Array(writer.buf.buffer), alerts: alertHistory.slice(mark) }
  } finally {
    fake?.restore()
  }
}

export function errorsOf(alerts: AlertRecord[]): string[] {
  return alerts.filter((a) => a.type === 'error').map((a) => a.msg)
}

export async function projectExportCard(char: any, type: CardExportType, spec: CardExportSpec, store: MemoryAssetStore, opt: RunOptions = {}) {
  parityIds.reset()
  const { exportDeps } = makeProjectDeps(store, { compression: opt.compression, canvasInstalled: opt.imageFake, nowMs: FIXED_TIME.getTime(), timeZone: opt.timeZone })
  return runProject(() => exportCharacterCardToBuffer(toPlain(char), type, { spec }, exportDeps))
}

export interface OriginalImportOut {
  character?: any
  index?: number | null
  alerts: AlertRecord[]
  threw?: string
  // 끝났을 때 쓰이지 않고 남은 준비한 답의 개수(answers.length = 0 으로 비우기 전에 센다)
  leftAnswers: number
}

export async function originalImportCard(name: string, data: Uint8Array, store: MemoryAssetStore, opt: { answers?: string[]; imageFake?: boolean; compression?: boolean } = {}): Promise<OriginalImportOut> {
  const cc = await import('src/ts/characterCards')
  const db = await prepareOriginalDb({ imageCompression: opt.compression ?? false })
  db.characters = []
  await installOriginalAssetStore(store)
  parityIds.reset()
  for (const a of opt.answers ?? []) queueAnswer(a)
  const fake = opt.imageFake ? installOriginalImageFake() : null
  const mark = alertMark()
  let out: OriginalImportOut
  try {
    const idx = await cc.importCharacterProcess({ name, data: new Uint8Array(data) })
    const alerts = alertHistory.slice(mark)
    // 원본은 옛 형식 json 등 일부 경로에서 index 를 돌려주지 않고(characterCards.ts:74-80 의 return;) DB 에만 넣는다. 그래서 DB 에 넣어진 마지막 캐릭터를 본다.
    const c = db.characters.length > 0 ? db.characters[db.characters.length - 1] : undefined
    out = { character: c === undefined ? undefined : toPlain(c), index: idx as any, alerts, leftAnswers: 0 }
  } catch (e: any) {
    out = { alerts: alertHistory.slice(mark), threw: String(e?.name ?? e) + ': ' + String(e?.message ?? ''), leftAnswers: 0 }
  } finally {
    fake?.restore()
  }
  out.leftAnswers = answers.length
  answers.length = 0
  return out
}

export interface ProjectImportOut {
  result?: CardImportResult
  threw?: string
  // 던진 값에 precedingNotice 가 있으면 그 값(원본이 던지기 직전에 띄운 오류 알림의 키)
  precedingNotice?: string
  // 끝났을 때 쓰이지 않고 남은 준비한 답의 개수
  leftAnswers: number
}

export async function projectImportCard(name: string, data: Uint8Array, store: MemoryAssetStore, opt: { answers?: string[] } = {}): Promise<ProjectImportOut> {
  parityIds.reset()
  // 답 배열은 복사해 넘기지 않는다. projectDeps 가 받은 배열을 그대로 shift 하므로 끝난 뒤 남은 개수를 셀 수 있다.
  const ans = [...(opt.answers ?? [])]
  const { importDeps } = makeProjectDeps(store, { nowMs: FIXED_TIME.getTime(), answers: ans })
  try {
    const result = await runProject(() => importCharacterFile({ name, data: new Uint8Array(data) }, importDeps))
    return { result, leftAnswers: ans.length }
  } catch (e: any) {
    const notice = e?.precedingNotice
    return {
      threw: String(e?.name ?? e) + ': ' + String(e?.message ?? ''),
      precedingNotice: typeof notice === 'string' ? notice : undefined,
      leftAnswers: ans.length,
    }
  }
}

// 읽기 결과를 한 줄 표시로 줄인다. 양쪽이 같은 표시가 나와야 한다.
// 원본의 문구: reference/src/lang/en.ts:20 (noData), 25 (wrongPassword) — 키 바꿈은 ui.ts 의 alertKey
const errorKey = alertKey

// 원본이 던지기 전에 오류 알림을 띄웠으면 ' [앞선 오류 알림: <키>]' 를 덧붙인다.
// 예: charx 안 module.risum 이 깨졌으면 readModule 이 noData 를 띄운 뒤 TypeError 가 난다(modules.ts:144-148, characterCards.ts:159-162).
const precedingText = (keys: string[]) => (keys.length > 0 ? ` [앞선 오류 알림: ${keys.join(' | ')}]` : '')

export function originalOutcome(o: OriginalImportOut): string {
  if (o.threw) return `threw ${o.threw}${precedingText(errorsOf(o.alerts).map(errorKey))}`
  const errs = errorsOf(o.alerts)
  if (errs.length > 0) return `error ${errs.map(errorKey).join(' | ')}`
  return o.character !== undefined ? 'imported' : 'none'
}

export function projectOutcome(p: ProjectImportOut): string {
  if (p.threw) return `threw ${p.threw}${precedingText(p.precedingNotice ? [p.precedingNotice] : [])}`
  const r = p.result!
  if (r.status === 'imported') return 'imported'
  if (r.status === 'error') return `error ${r.error}`
  return 'none' // cancelled, ignored
}

// PNG 에 tEXt 청크를 IEND 앞에 끼워 넣는다(입력 파일 만들기용). crc: reference/src/ts/pngChunk.ts 와 같은 crc32.
import crc32 from 'crc/crc32'
export function pngWithText(png: Uint8Array, texts: { key: string; value: string }[]): Uint8Array {
  // IEND 위치 찾기
  let pos = 8
  let iend = -1
  while (pos < png.length) {
    const len = png[pos] * 0x1000000 + png[pos + 1] * 0x10000 + png[pos + 2] * 0x100 + png[pos + 3]
    const name = String.fromCharCode(png[pos + 4], png[pos + 5], png[pos + 6], png[pos + 7])
    if (name === 'IEND') {
      iend = pos
      break
    }
    pos += 12 + len
  }
  if (iend < 0) throw new Error('IEND 없음')
  const parts: Buffer[] = [Buffer.from(png.slice(0, iend))]
  for (const t of texts) {
    const body = Buffer.concat([Buffer.from(t.key, 'latin1'), Buffer.from([0]), Buffer.from(t.value, 'latin1')])
    const type = Buffer.from('tEXt')
    const len = Buffer.alloc(4)
    len.writeUInt32BE(body.length, 0)
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(Buffer.concat([type, body])) >>> 0, 0)
    parts.push(len, type, body, crc)
  }
  parts.push(Buffer.from(png.slice(iend)))
  return new Uint8Array(Buffer.concat(parts))
}

// 준비한 답이 모두 쓰였는지 검사한다. 남았으면 그 답을 받을 창이 한 쪽에서 뜨지 않은 것이다.
// (답이 없는데 창이 뜬 경우는 setup.ts 의 afterEach 가 잡는다.)
export function expectAnswersUsed(label: string, left: { original: number; project: number }): void {
  expect(left.original, `${label}: 준비한 답이 쓰이지 않았다(원본 쪽 남은 답 개수)`).toBe(0)
  expect(left.project, `${label}: 준비한 답이 쓰이지 않았다(이 프로젝트 쪽 남은 답 개수)`).toBe(0)
}
