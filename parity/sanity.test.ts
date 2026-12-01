// 틀이 원본을 실제로 실행한다는 가장 작은 확인.
import { beforeEach, describe, expect, it } from 'vitest'
import { encodeRPack as projectEncodeRPack } from '../src/shared/rpack'
import { installAlertFake, queueFileChoice } from './helpers/ui'
import { runProject } from './helpers/compare'

const ALLOWED_STUBS = new Set([
  '@tauri-apps/api/core', '@tauri-apps/api/path', '@tauri-apps/api/webviewWindow', '@tauri-apps/api/event',
  '@tauri-apps/plugin-fs', '@tauri-apps/plugin-dialog', '@tauri-apps/plugin-shell', '@tauri-apps/plugin-http',
  '@tauri-apps/plugin-updater', '@tauri-apps/plugin-process', '@tauri-apps/plugin-os', '@tauri-apps/plugin-deep-link',
  'streamsaver', 'acorn-walk', 'astring', 'openid-client', 'ollama/dist/browser.mjs', '@huggingface/transformers',
  '@dqbd/tiktoken', '@dqbd/tiktoken/encoders/cl100k_base.json', '@mlc-ai/web-tokenizers', '@mlc-ai/web-llm',
  'wavefile', 'wasmoon', 'peerjs', '@aws-crypto/sha256-js', '@smithy/protocol-http', '@smithy/signature-v4',
  'mobile-drag-drop', 'mobile-drag-drop/scroll-behaviour', 'sucrase', '@browsermt/bergamot-translator',
])

describe('원본 실행 틀', () => {
  beforeEach(async () => {
    await installAlertFake()
  })

  it('원본 getImageType 이 원본 파일에서 읽은 기대값을 돌려준다', async () => {
    // 기대값: reference/src/ts/media/imageType.ts:3-41
    const { getImageType } = await import('src/ts/media/imageType')
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9])
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0])
    const bmp = new Uint8Array([0x42, 0x4d, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    const other = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(getImageType(png)).toBe('PNG')
    expect(getImageType(jpeg)).toBe('JPEG')
    expect(getImageType(gif)).toBe('GIF')
    expect(getImageType(bmp)).toBe('BMP')
    expect(getImageType(other)).toBe('Unknown')
  })

  it('원본 platform: isNodeServer 참, isTauri 거짓', async () => {
    const p = await import('src/ts/platform')
    expect(p.isNodeServer).toBe(true)
    expect(p.isTauri).toBe(false)
  })

  it('원본 모듈이 불러와지고 함수가 있다', async () => {
    const db = await import('src/ts/storage/database.svelte')
    const cc = await import('src/ts/characterCards')
    const mod = await import('src/ts/process/modules')
    expect(typeof db.downloadPreset).toBe('function')
    expect(typeof db.importPreset).toBe('function')
    expect(typeof cc.exportCharacterCard).toBe('function')
    expect(typeof cc.importCharacterProcess).toBe('function')
    expect(typeof mod.exportModule).toBe('function')
    expect(typeof mod.readModule).toBe('function')
  })

  it('가짜로 돌린 패키지는 허용 목록 안에 있고 원본 앱 파일은 없다', async () => {
    const stubbed: string[] = [...(((globalThis as any).__parityStubbed as Set<string>) ?? [])]
    expect(stubbed.length).toBeGreaterThan(0)
    for (const s of stubbed) {
      expect(s.includes('reference'), `원본 파일이 가짜가 됨: ${s}`).toBe(false)
      expect(s.startsWith('.') || s.startsWith('/') || s.startsWith('src/'), `원본 경로가 가짜가 됨: ${s}`).toBe(false)
      expect(ALLOWED_STUBS.has(s), `허용 목록에 없는 가짜 패키지: ${s}`).toBe(true)
    }
  })

  it('원본 rpack: 0~255 전체 바이트가 원래대로 돌아오고 이 프로젝트와 같은 바이트를 낸다', async () => {
    const { encodeRPack, decodeRPack } = await import('src/ts/rpack/rpack_js')
    const all = new Uint8Array(256)
    for (let i = 0; i < 256; i++) all[i] = i
    const enc = await encodeRPack(all)
    const dec = await decodeRPack(enc)
    expect(Array.from(dec)).toEqual(Array.from(all))
    const mine = await runProject(() => projectEncodeRPack(all))
    expect(Array.from(mine)).toEqual(Array.from(enc))
  })

  it('파일 선택 가짜: 원본 selectSingleFile 이 넣은 이름·바이트를 그대로 돌려준다', async () => {
    const { selectSingleFile } = await import('src/ts/util')
    const bytes = new Uint8Array([0, 1, 2, 3, 250, 251, 252, 253, 254, 255])
    queueFileChoice('a.risup', bytes)
    const r: any = await selectSingleFile(['risup'])
    expect(r.name).toBe('a.risup')
    expect(Array.from(r.data)).toEqual(Array.from(bytes))
  })

  it('Buffer: 원본 polyfill 이 대입을 시도했고, Buffer 는 Node 의 것 그대로다', () => {
    const g = globalThis as any
    expect(g.__parityBufferSetAttempts).toBeGreaterThan(0)
    expect(g.Buffer).toBe(g.__parityNodeBuffer)
  })

  it('Buffer: 원본 polyfill 이 넣으려던 것은 npm buffer 이고, 원본 파일의 전역 Buffer 참조는 그것으로 바뀐다', async () => {
    const g = globalThis as any
    expect(g.__parityBrowserBuffer).toBeDefined()
    expect(g.__parityBrowserBuffer).not.toBe(g.__parityNodeBuffer)
    expect('utf8Write' in g.__parityBrowserBuffer.prototype).toBe(false)
    const injected: Set<string> = g.__parityBufferInjected
    for (const p of ['ts/characterCards.ts', 'ts/process/modules.ts', 'ts/storage/database.svelte.ts', 'ts/util.ts']) {
      expect(injected.has(p), `주입 목록에 없음: ${p}`).toBe(true)
    }
    // pngChunk.ts 는 스스로 import { Buffer } from 'buffer' 를 하므로 주입하지 않는다.
    expect(injected.has('ts/pngChunk.ts')).toBe(false)
  })
})
