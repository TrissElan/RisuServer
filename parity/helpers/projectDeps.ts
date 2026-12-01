// 이 프로젝트 쪽 함수에 넘길 deps 를 만든다. 바깥 세계는 가짜 저장소·고정 시각·기록만 하는 진행 표시다.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CardExportDeps } from '../../src/formats/card/export/exportCharacterCard'
import type { ModuleCharxExportDeps } from '../../src/formats/module/moduleCharx'
import type { CardFileImportDeps } from '../../src/formats/card/import/types'
import type { MemoryAssetStore } from './assetStore'
import { makeProjectImageProcessor } from './imageFake'
import { parityIds } from './ids'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// 원본 fetch('/none.webp') 가짜와 같은 파일(parity/helpers/fetch.ts)
export function noneImageBytes(): Uint8Array {
  return new Uint8Array(readFileSync(path.join(root, 'reference', 'public', 'none.webp')))
}

export interface ProjectDepsOptions {
  compression?: boolean
  canvasInstalled?: boolean
  // 고정 시각(밀리초). 원본 쪽도 같은 시각으로 vi.setSystemTime 한다.
  nowMs: number
  // 가져오기에서 사용자 답 대기열. 비밀번호 입력은 문자열 그대로, 확인은 'yes' 이면 참.
  answers?: string[]
  // zip 항목 시각을 적을 사용자 시간대(IANA 이름). 없으면 이 프로세스의 지역 시간대(원본은 테스트 프로세스의 지역 시각으로 적는다).
  timeZone?: string
}

export function makeProjectDeps(store: MemoryAssetStore, opt: ProjectDepsOptions) {
  const assets = store.asCardAssetStore()
  const img = makeProjectImageProcessor({ compression: opt.compression ?? false, canvasInstalled: opt.canvasInstalled ?? false })
  const answers = opt.answers ?? []
  const progressLog: any[] = []
  const exportDeps: ModuleCharxExportDeps = {
    readImage: assets.readImage,
    loadAsset: assets.loadAsset,
    saveAsset: (data: Uint8Array) => assets.saveAsset(data),
    reencodeImage: img.reencodeImage,
    compressImage: img.compressImage,
    reencodeJpeg: img.reencodeJpeg,
    getNoneImage: async () => noneImageBytes(),
    set: (d) => {
      progressLog.push(d)
    },
    newId: () => parityIds.next(),
    sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
    now: () => opt.nowMs,
    timeZone: () => opt.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  }
  const importDeps: CardFileImportDeps = {
    assets: { saveAsset: assets.saveAsset },
    progress: { set: (d) => void progressLog.push(d) },
    prompts: {
      inputCardPassword: async () => {
        if (answers.length === 0) throw new Error('이 프로젝트 쪽: 비밀번호 답이 준비되지 않았다')
        return answers.shift() as string
      },
      confirmLowLevelAccess: async () => {
        if (answers.length === 0) throw new Error('이 프로젝트 쪽: 확인 답이 준비되지 않았다')
        return answers.shift() === 'yes'
      },
    },
    ids: { newId: () => parityIds.next() },
    sleeper: { sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) },
  }
  return { exportDeps, importDeps, assets, progressLog }
}
