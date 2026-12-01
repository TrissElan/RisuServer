// 채팅 메시지의 인레이 문법을 AI 요청용 멀티모달로 바꾸는 부분의 교차 확인.
// 원본: reference/src/ts/process/index.svelte.ts:919-978 (sendChat 안에 들어 있다). 이 프로젝트: src/engine/inlay/messageInlays.ts extractMessageInlays.
// 원본 sendChat 을 진짜로 실행한다(preview 모드: AI 요청을 보내지 않고 요청에 넣을 메시지 목록 previewFormated 를 남기고 끝난다. index.svelte.ts:1549-1552).
// 바깥 세계는 가짜가 아니라 진짜를 쓴다: 저장소(localforage, IndexedDB 처럼 복제하게만 바꿈), 토크나이저(tiktoken). AI 서버에는 아무것도 보내지 않는다.
import sharp from 'sharp'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createSharpImageProcessor } from '../src/adapters/image/sharpImageProcessor'
import { createBlankChar } from '../src/domain/characterLookup'
import { LLMFlags } from '../src/domain/llm'
import { createInlayStore } from '../src/engine/inlay/inlayStore'
import { extractMessageInlays } from '../src/engine/inlay/messageInlays'
import { UnsupportedFeatureError } from '../src/shared/unsupportedFeature'
import { parityIds } from './helpers/ids'
import { prepareOriginalDb } from './helpers/originalDb'
import { clearOriginalInlayStore, installIdbLikeStorage, makeMemoryBlobStore } from './helpers/storeHarness'
import { projectModelCatalog } from './helpers/tokenizerProject'

const orig = await import('src/ts/process/files/inlays')
const origModels = await import('src/ts/model/modellist')

interface Seed {
  id: string
  name: string
  ext: string
  type: 'image' | 'video' | 'audio' | 'signature'
  width?: number
  height?: number
  data: string | { bytes: number[]; mime: string }
}

const SEEDS: Seed[] = [
  { id: 'img1', name: 'i1', ext: 'png', type: 'image', width: 3, height: 4, data: { bytes: [1, 2, 3], mime: 'image/png' } },
  { id: 'img2', name: 'i2', ext: 'png', type: 'image', width: 5, height: 6, data: { bytes: [9, 8, 7, 6], mime: 'image/png' } },
  { id: 'aud1', name: 'a1', ext: 'mp3', type: 'audio', data: { bytes: [4, 4], mime: 'audio/mp3' } },
  { id: 'vid1', name: 'v1', ext: 'mp4', type: 'video', data: { bytes: [5, 5, 5], mime: 'video/mp4' } },
  { id: 'sig1', name: 'sig1', ext: 'json', type: 'signature', data: '{"signatures":[],"sourceFormat":1,"source":"x"}' },
]

type Msg = { role: 'user' | 'char'; data: string }

// 원본의 모델 목록에서 그림 입력을 받는 모델과 받지 않는 모델을 하나씩 고른다.
const visionModel = origModels.LLMModels.find((m: any) => m.id === 'gpt4o')!.id as string
const plainModel = origModels.LLMModels.find((m: any) => m.id === 'gpt35')!.id as string

beforeAll(async () => {
  await installIdbLikeStorage()
  void sharp
})
beforeEach(async () => {
  await clearOriginalInlayStore()
  parityIds.reset()
})

async function runOriginal(messages: Msg[], model: string) {
  for (const s of SEEDS) {
    const { data, ...rest } = s
    await orig.setInlayAsset(s.id, { ...rest, data: typeof data === 'string' ? data : new Blob([new Uint8Array(data.bytes)], { type: data.mime }) } as any)
  }
  const char: any = createBlankChar(() => 'msg-chaid')
  char.name = 'Bot'
  char.chats[0].fmIndex = -1
  char.chats[0].message = messages.map((m) => ({ ...m }))
  await prepareOriginalDb({ characters: [char], aiModel: model, customTokenizer: 'tik', useTokenizerCaching: false })
  const stores = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(0)
  const idx: any = await import('src/ts/process/index.svelte')
  parityIds.reset()
  // preview 로 끝나면 doingChat 이 켜진 채 남아 다음 호출이 바로 돌아간다(index.svelte.ts:1549-1552). 부르기 전에 끈다.
  idx.doingChat.set(false)
  const done = await idx.sendChat(-1, { preview: true })
  idx.doingChat.set(false)
  expect(done).toBe(true)
  // 채팅 메시지로 만든 항목만(attr 가 있는 것). 시스템 틀 항목은 뺀다.
  return (idx.previewFormated as any[]).filter((f) => f.attr !== undefined).map((f) => ({ role: f.role, content: f.content, multimodals: f.multimodals }))
}

async function runProject(messages: Msg[], model: string) {
  const store = createInlayStore({ blobs: makeMemoryBlobStore(), ids: { uuid: () => parityIds.next() }, image: createSharpImageProcessor() })
  for (const s of SEEDS) {
    const { data, ...rest } = s
    await store.setInlayAsset(s.id, { ...rest, data: typeof data === 'string' ? data : { data: new Uint8Array(data.bytes), type: data.mime } })
  }
  const catalog = projectModelCatalog({ aiModel: model })
  const modelHasImageInput = (catalog.getModelInfo(model) as any).flags.includes(LLMFlags.hasImageInput)
  const out: { role: string; content: string; multimodals: unknown }[] = []
  for (const m of messages) {
    const r = await extractMessageInlays({ getInlayAsset: (id) => store.getInlayAsset(id), modelHasImageInput }, m.role, m.data)
    // 원본 index.svelte.ts:1471-1474 는 인레이 처리 뒤 모든 메시지 글을 trim 한다(부르는 쪽 일). 원본 1047-1049 는 멀티모달이 비어 있으면 필드를 지운다(부르는 쪽 일)
    out.push({ role: m.role === 'user' ? 'user' : 'assistant', content: r.formatedChat.trim(), multimodals: r.multimodal.length === 0 ? undefined : r.multimodal })
  }
  return out
}

const CASES: [string, Msg[]][] = [
  ['사용자: 그림 하나', [{ role: 'user', data: 'look {{inlay::img1}} here' }]],
  ['사용자: 세 가지 문법 모두', [{ role: 'user', data: 'a {{inlay::img1}} b {{inlayed::img2}} c {{inlayeddata::img1}} d' }]],
  ['캐릭터: inlay, inlayed 는 지우기만 하고 inlayeddata 만 멀티모달로', [{ role: 'char', data: 'x {{inlay::img1}} y {{inlayed::img2}} z {{inlayeddata::img2}}' }]],
  ['캐릭터: inlayeddata 가 둘', [{ role: 'char', data: '{{inlayeddata::img1}} mid {{inlayeddata::img2}}' }]],
  ['같은 문법이 두 번(사용자): 차례로 지워진다', [{ role: 'user', data: '{{inlay::img1}} and {{inlay::img1}}' }]],
  ['소리와 영상: 멀티모달이 비었을 때만 넣는다(첫 번째만)', [{ role: 'user', data: 'q {{inlay::aud1}} w {{inlay::vid1}} e' }]],
  ['영상 다음 그림', [{ role: 'user', data: '{{inlay::vid1}} then {{inlay::img1}}' }]],
  ['그림 다음 영상: 영상은 넣지 않는다', [{ role: 'user', data: '{{inlay::img1}} then {{inlay::vid1}}' }]],
  ['소리 하나', [{ role: 'user', data: 'listen {{inlay::aud1}}' }]],
  ['서명은 항상 넣는다', [{ role: 'user', data: 'sig {{inlay::sig1}} {{inlay::sig1}}' }]],
  ['없는 id 는 글에서만 지운다', [{ role: 'user', data: 'gone {{inlay::nope}} here' }]],
  ['인레이가 없는 글', [{ role: 'user', data: 'plain text' }]],
  [
    '여러 메시지',
    [
      { role: 'user', data: 'first {{inlay::img1}}' },
      { role: 'char', data: 'reply {{inlayeddata::img2}} and {{inlay::img1}}' },
      { role: 'user', data: 'again {{inlay::sig1}} {{inlay::img2}}' },
    ],
  ],
]

describe('그림 입력을 받는 모델(sendChat 안의 인레이 처리)', () => {
  for (const [label, messages] of CASES) {
    it(label, async () => {
      const o = await runOriginal(messages, visionModel)
      parityIds.reset()
      const p = await runProject(messages, visionModel)
      expect(p).toEqual(o)
      expect(o.length).toBe(messages.length)
    })
  }

  it('원본이 실제로 멀티모달을 만든다(비교가 비어 있지 않다는 확인)', async () => {
    const o = await runOriginal([{ role: 'user', data: 'look {{inlay::img1}} here' }], visionModel)
    expect(o[0].multimodals).toEqual([{ type: 'image', base64: 'data:image/png;base64,AQID', width: 3, height: 4 }])
    expect(o[0].content).toBe('look  here')
  })
})

describe('그림 입력을 받지 않는 모델', () => {
  it('그림이 아닌 인레이(소리·영상·서명)는 모델과 상관없이 같다', async () => {
    const messages: Msg[] = [{ role: 'user', data: 'a {{inlay::aud1}} b {{inlay::sig1}}' }]
    // 이 모델에서 원본이 그림 인레이를 만나면 runImageEmbedding(브라우저 안 캡션 모델)을 불러 실행되지 않는다. 그림이 없는 메시지만 비교한다.
    const o = await runOriginal(messages, plainModel)
    parityIds.reset()
    const p = await runProject(messages, plainModel)
    expect(p).toEqual(o)
    expect(o[0].multimodals).toHaveLength(2)
  })

  it('그림 인레이: UnsupportedFeatureError(imageCaption)로 끝난다', async () => {
    // 원본은 runImageEmbedding(index.svelte.ts:958)을 부르고, 원본 실행은 transformers.ts 의 initTransformers 가 브라우저 Cache API 를 요구해 이 시험 환경에서 실행되지 않는다.
    // AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능(이미지 캡션 모델) 결정대로 오류를 낸다.
    const err = await runProject([{ role: 'user', data: 'look {{inlay::img1}} here' }], plainModel).then(() => null, (e) => e)
    expect(err).toBeInstanceOf(UnsupportedFeatureError)
    expect((err as UnsupportedFeatureError).feature).toBe('imageCaption')
  })
})
