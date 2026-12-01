// pdf 첨부 교차 확인: 원본 sendPDFFile(reference/src/ts/process/files/multisend.ts:111-138)을 실제로 실행해
// 이 프로젝트(src/engine/inlay/chatFiles.ts + src/adapters/pdf/pdfjsTextExtractor.ts)와 비교한다.
// inlay.test.ts 의 postChatFile 묶음과 같은 방식이다: 벡터가 저장소에 없는 처음 상태와 미리 채운 상태를 모두 비교하고, 임베딩 요청 목록 전체를 비교한다.
// 원본은 `import('pdfjs-dist/build/pdf.worker?worker&url')` 로 번들러(vite)가 만든 작업자 주소를 받는다. 이 환경에는 그 번들러 전용 주소가 없어
// 아래 두 가지 바깥 세계만 바꾼다: ① 그 주소 모듈을 빈 주소 하나로 대신한다 ② pdfjs 4.x 는 globalThis.pdfjsWorker 가 있으면 작업자 없이 같은 스레드에서 돌린다
// (node_modules/pdfjs-dist/build/pdf.mjs 의 fake worker 경로). 원본 함수(sendPDFFile)와 pdfjs-dist 자체는 바꾸지 않는다.
import localforage from 'localforage'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPdfjsTextExtractor } from '../src/adapters/pdf/pdfjsTextExtractor'
import { postChatFile as projectPostChatFile } from '../src/engine/inlay/chatFiles'
import { HypaProcesser as ProjectProcesser } from '../src/engine/memory/embedding/hypaProcesser'
import { fakeEmbeddingServer } from '../src/engine/memory/embedding/embedding.testkit'
import { prepareOriginalDb } from './helpers/originalDb'
import { PARITY_EMBEDDING_CUSTOM, delayedOriginalFetch, makeProjectEmbeddingSide, tick } from './helpers/storeHarness'

vi.mock('pdfjs-dist/build/pdf.worker?worker&url', () => ({ default: 'parity-unused-worker-url' }))

const origMulti = await import('src/ts/process/files/multisend')

beforeAll(async () => {
  ;(globalThis as any).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.mjs')
})

// 글자 객체가 줄마다 하나인, ASCII 만으로 된 작은 PDF. 원본은 바이트를 BufferToText 로 글로 바꿔 그대로 getDocument 에 넘기므로 ASCII 가 아니면 깨진다.
function makePdf(lines: string[]): Uint8Array {
  const content = 'BT /F1 12 Tf ' + lines.map((l, i) => `1 0 0 1 10 ${700 - 20 * i} Tm (${l}) Tj`).join(' ') + ' ET'
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(out)
}

type Settled<T> = { ok: T } | { err: string }
async function settle<T>(fn: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: await fn() }
  } catch (e) {
    return { err: (e instanceof Error ? 'error:' : 'string:') + (e instanceof Error ? e.message : String(e)) }
  }
}

describe('pdf 첨부(postChatFile)', () => {
  let origServer: ReturnType<typeof fakeEmbeddingServer>
  const savedFetch = globalThis.fetch
  beforeEach(async () => {
    origServer = fakeEmbeddingServer()
    vi.stubGlobal('fetch', delayedOriginalFetch(origServer))
    await localforage.createInstance({ name: 'hypaVector' }).clear()
    await prepareOriginalDb({ hypaModel: 'custom', hypaCustomSettings: structuredClone(PARITY_EMBEDDING_CUSTOM), usePlainFetch: true })
  })
  afterEach(() => {
    vi.stubGlobal('fetch', savedFetch)
  })

  async function bothPdf(file: { name: string; data: Uint8Array }, warm: boolean) {
    const side = makeProjectEmbeddingSide()
    const errors: unknown[] = []
    const deps: any = {
      selectMultipleFile: async () => null,
      postInlayAsset: async () => null,
      createFileIndex: () => new ProjectProcesser(side.env),
      logger: { error: (...a: unknown[]) => void errors.push(a[0]) },
      extractPdfText: createPdfjsTextExtractor().extractPdfText,
      extractXmlNodeTexts: () => [],
      getCurrentChat: () => ({ message: [] }),
      resetDoingChat: () => {},
      sendChat: async () => {},
      downloadFile: async () => {},
    }
    if (warm) {
      await settle(() => origMulti.postChatFile(file as any))
      await tick(600)
      origServer.requests.length = 0
    }
    const o = await settle(() => origMulti.postChatFile(file as any))
    await tick(600)
    const oReq = origServer.requests.map((r) => ({ url: r.url, authorization: r.authorization, body: r.body }))
    if (warm) {
      await settle(() => projectPostChatFile(deps, file))
      await tick(600)
      side.server.requests.length = 0
    }
    const r = await settle(() => projectPostChatFile(deps, file))
    await tick(600)
    const pReq = side.server.requests.map((x: any) => ({ url: x.url, authorization: x.authorization, body: x.body }))
    expect(r).toEqual(o)
    expect(pReq).toEqual(oReq)
    expect(errors).toEqual([])
    return { o, requests: oReq }
  }

  const lines = ['apple pie recipe', 'banana bread', 'zzzz yyyy', 'apple tart recipe']

  for (const warm of [false, true]) {
    it(`pdf: 글자 조각을 뽑아 검색한다 (${warm ? '벡터를 미리 채운 상태' : '벡터가 없는 처음 상태'})`, async () => {
      const r: any = await bothPdf({ name: 'd.pdf', data: makePdf(lines) }, warm)
      expect(r.o.ok[0].type).toBe('text')
      expect(r.o.ok[0].name).toBe('d.pdf')
      // pdf 에서 글이 실제로 뽑혔다. 처음 상태에서는 후보를 임베딩하는 요청에 줄이 들어 있고 결과는 원본처럼 빈 <File> 이다.
      // 미리 채운 상태에서는 결과에 줄이 들어 있다.
      const decoded = Buffer.from(r.o.ok[0].data, 'base64').toString()
      if (warm) {
        expect(decoded).toContain('apple pie recipe')
      } else {
        expect(JSON.stringify(r.requests)).toContain('apple pie recipe')
        expect(decoded).toBe('<File>\n\n</File>\n')
      }
    })
  }

  it('pdf: 글자가 없는 빈 쪽', async () => {
    await bothPdf({ name: 'empty.pdf', data: makePdf([]) }, true)
  })
})
