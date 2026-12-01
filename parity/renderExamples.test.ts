// @vitest-environment jsdom
// example 카드로 본문 렌더 비교. 카드 파일은 example/캐릭터 에서 읽기만 한다. 카드가 없으면 사례 0 개로 끝난다.
// 카드 내용(글, 이름, 에셋)이 테스트 출력과 보고에 나오지 않도록 사례 이름은 `카드 #순번` 이고, 어긋났을 때도 위치와 길이만 적는다.
// 카드 읽기는 parity/card.test.ts 와 같은 이 프로젝트의 가져오기 경로(importCharacterFile)를 쓴다.
// 카드의 트리거는 비워서 쓴다: 이 프로젝트 쪽 runDisplayScripts 는 트리거가 빈 캐릭터용 연결이다(parity/helpers/renderCharacter.ts 머리말).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { exampleFiles, isBigExample } from './helpers/examples'
import { MemoryAssetStore } from './helpers/assetStore'
import { projectImportCard } from './helpers/cardRun'
import { createCharacterWorld } from './helpers/renderCharacter'
import type { CharacterWorld } from './helpers/renderCharacter'
import { createRenderHarness } from './helpers/renderHarness'
import type { Pair, RenderMode } from './helpers/renderHarness'

// parity/card.test.ts:524 가 쓰는 확장자
const cards = exampleFiles('캐릭터', ['.charx', '.png', '.jpeg', '.jpg', '.json']).filter((f) => !isBigExample(f))

let w: CharacterWorld
let compared = 0
let skipped = 0

function firstDiff(a: string, b: string): number {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) if (a.charCodeAt(i) !== b.charCodeAt(i)) return i
  return a.length === b.length ? -1 : n
}

function expectSame(n: number, label: string, p: Pair): void {
  compared += 1
  const same = p.proj === p.orig
  expect(same, `카드 #${n} ${label}: 첫 차이 위치 ${firstDiff(p.orig, p.proj)}, 길이 ${p.orig.length}/${p.proj.length}`).toBe(true)
}

// 예외 메시지에 카드 내용이 섞일 수 있어 종류만 적어 다시 던진다.
async function guarded(n: number, label: string, fn: () => Promise<Pair>): Promise<Pair> {
  try {
    return await fn()
  } catch (e: any) {
    throw new Error(`카드 #${n} ${label}: 예외 ${String(e?.name ?? 'Error')}`)
  }
}

describe('example 카드 렌더', () => {
  beforeAll(async () => {
    if (cards.length === 0) return
    const h = await createRenderHarness()
    w = await createCharacterWorld(h)
  })
  afterAll(() => {
    if (w) w.restore()
    process.stderr.write(`example 카드 ${cards.length}개, 비교 ${compared}건, 비어 있어 건너뛴 필드 ${skipped}개\n`)
  })

  cards.forEach((file, index) => {
    const n = index + 1
    it(`카드 #${n}`, async () => {
      const data = new Uint8Array(readFileSync(file))
      const cardStore = new MemoryAssetStore()
      const imported = await projectImportCard(path.basename(file), data, cardStore, { answers: ['yes'] })
      expect(imported.result?.status, `카드 #${n}: 가져오기 결과 종류`).toBe('imported')
      const character: any = (imported.result as any).character
      // 카드의 에셋 바이트를 원본·이 프로젝트가 같이 읽는 저장소에 옮긴다.
      for (const [k, v] of cardStore.map) w.store.map.set(k, v)
      await w.setWorld({ char: { ...JSON.parse(JSON.stringify(character)), triggerscript: [] } })

      const run = async (field: string, text: unknown, mode: RenderMode, simple: boolean) => {
        if (typeof text !== 'string' || text === '') {
          skipped += 1
          return
        }
        const label = `${field}${simple ? '(simple)' : ''} ${mode}`
        if (simple) {
          // 에셋·감정 그림만 담은 simpleCharacterArgument
          const mk = () => ({
            type: 'simple',
            additionalAssets: JSON.parse(JSON.stringify(character.additionalAssets ?? [])),
            emotionImages: JSON.parse(JSON.stringify(character.emotionImages ?? [])),
            customscript: [],
            chaId: character.chaId,
            triggerscript: [],
          })
          expectSame(n, label, await guarded(n, label, () => w.parseWith(text, mk(), mk(), mode)))
          return
        }
        expectSame(n, label, await guarded(n, label, () => w.parse(text, 'none', mode)))
      }

      await run('firstMessage', character.firstMessage, 'normal', false)
      await run('backgroundHTML', character.backgroundHTML, 'back', false)
      await run('firstMessage', character.firstMessage, 'normal', true)
    })
  })
})
