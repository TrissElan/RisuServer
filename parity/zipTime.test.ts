// 압축 파일(charx) 항목 시각 교차 확인.
// 원본 fflate 는 zip 항목 시각을 add 때와 end 때 Date.now() 로 구해 브라우저(테스트에서는 프로세스)의 지역 시각 getter 로 적는다(processzip.ts:99-101).
// 이 프로젝트는 시각(now)과 사용자 시간대(timeZone)를 인자로 받아 같은 바이트를 만든다.
//  1. 시계 독립: 이 프로젝트는 진짜 시계에서 불러도 원본(고정 시계)과 같은 바이트다.
//  2. 시간대: 원본이 프로세스 시간대 A 에서 만든 바이트 == 프로세스 시간대 B 에서 이 프로젝트에 timeZone A 를 준 바이트.
import { beforeEach, describe, expect, it } from 'vitest'
import { exportModuleCharxToBuffer } from '../src/formats/module/moduleCharx'
import { MemoryAssetStore } from './helpers/assetStore'
import { expectBytesEqual } from './helpers/cardCompare'
import { errorsOf, FIXED_TIME, originalExportCard, projectExportCard, withFixedTime } from './helpers/cardRun'
import { runProject, toPlain } from './helpers/compare'
import { parityIds } from './helpers/ids'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { makeProjectDeps } from './helpers/projectDeps'
import { alertHistory, alertMark, installAlertFake, takeDownloads } from './helpers/ui'
import { buildCharacterFixtures } from './fixtures/characters'
import { buildModuleFixtures } from './fixtures/modules'

beforeEach(async () => {
  await installAlertFake()
  parityIds.reset()
})

const charFixtures = await buildCharacterFixtures()
const moduleFixtures = await buildModuleFixtures()
// 에셋이 있는 카드·모듈 하나씩
const charFx = charFixtures.find((f) => f.id === 'assets')!
const moduleFx = moduleFixtures.find((f) => f.id === 'assets')!

// 프로세스 시간대를 바꿔 fn 을 돌린다. 바뀌었는지 먼저 단언하고(고정 시각 05:06:07Z 의 지역 시), 끝나면 원래대로 돌린다.
async function withProcessTz<T>(tz: string, hourOfFixed: number, fn: () => Promise<T>): Promise<T> {
  const before = process.env.TZ
  try {
    process.env.TZ = tz
    expect(new Date(FIXED_TIME.getTime()).getHours(), `이 환경에서 TZ=${tz} 로 바뀌어야 한다`).toBe(hourOfFixed)
    return await fn()
  } finally {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  }
}

async function originalCharx(): Promise<Uint8Array> {
  return withFixedTime(async () => {
    const o = await originalExportCard(charFx.char, 'charx', 'v3', charFx.store.clone())
    expect(errorsOf(o.alerts), '원본 내보내기 오류').toEqual([])
    return o.bytes!
  })
}

async function projectCharx(timeZone?: string): Promise<Uint8Array> {
  const p = await projectExportCard(charFx.char, 'charx', 'v3', charFx.store.clone(), { timeZone })
  return p.data
}

async function originalModuleCharx(): Promise<Uint8Array> {
  return withFixedTime(async () => {
    const mod = await import('src/ts/process/modules')
    await prepareOriginalDb({ imageCompression: false })
    await installOriginalAssetStore(moduleFx.store.clone())
    parityIds.reset()
    const mark = alertMark()
    await mod.exportModule(toPlain(moduleFx.module), { alertEnd: false })
    expect(errorsOf(alertHistory.slice(mark)), '원본 모듈 내보내기 오류').toEqual([])
    const downloads = await takeDownloads()
    return downloads[0].data
  })
}

async function projectModuleCharx(timeZone?: string): Promise<Uint8Array> {
  parityIds.reset()
  const { exportDeps } = makeProjectDeps(moduleFx.store.clone(), { nowMs: FIXED_TIME.getTime(), timeZone })
  const r = await runProject(() => exportModuleCharxToBuffer(toPlain(moduleFx.module), exportDeps))
  return r.data
}

describe('시계 독립: 이 프로젝트는 진짜 시계에서도 원본(고정 시계)과 같은 바이트다', () => {
  it('카드 charx v3', async () => {
    const o = await originalCharx()
    // withFixedTime 밖: 시계는 진짜다. 시각은 deps.now() 로만 들어간다.
    const p = await projectCharx()
    expectBytesEqual(o, p, '카드 charx 전체 바이트(진짜 시계)')
  })

  it('모듈 charx', async () => {
    const o = await originalModuleCharx()
    const p = await projectModuleCharx()
    expectBytesEqual(o, p, '모듈 charx 전체 바이트(진짜 시계)')
  })
})

describe('시간대: 프로세스 시간대와 사용자 시간대가 달라도 사용자 시간대의 값이 적힌다', () => {
  it('카드 charx v3', async () => {
    // 05:06:07Z 는 Asia/Seoul 14시, America/New_York(3월 4일은 서머타임 전, UTC-5) 0시
    const o = await withProcessTz('Asia/Seoul', 14, originalCharx)
    await withProcessTz('America/New_York', 0, async () => {
      const p = await projectCharx('Asia/Seoul')
      expectBytesEqual(o, p, '카드 charx 전체 바이트(프로세스 뉴욕, 사용자 서울)')
      const wrong = await projectCharx('America/New_York')
      expect(Buffer.from(wrong).equals(Buffer.from(o)), '사용자 시간대를 뉴욕으로 주면 시각이 달라 바이트가 달라야 한다').toBe(false)
    })
  })

  it('모듈 charx', async () => {
    const o = await withProcessTz('Asia/Seoul', 14, originalModuleCharx)
    await withProcessTz('America/New_York', 0, async () => {
      const p = await projectModuleCharx('Asia/Seoul')
      expectBytesEqual(o, p, '모듈 charx 전체 바이트(프로세스 뉴욕, 사용자 서울)')
      const wrong = await projectModuleCharx('America/New_York')
      expect(Buffer.from(wrong).equals(Buffer.from(o)), '사용자 시간대를 뉴욕으로 주면 시각이 달라 바이트가 달라야 한다').toBe(false)
    })
  })
})
