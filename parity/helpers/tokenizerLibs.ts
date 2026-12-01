// 토크나이저 교차 확인 도우미: 원본이 불러 쓰는 진짜 라이브러리를 vitest 에서 불러오는 방법과, 원본의 fetch 를 받아 주는 가짜 네트워크.
// 원본 함수는 바꾸지 않는다. 바꾸는 것은 라이브러리를 Node 에서 불러오는 방법과 바깥 세계(네트워크)뿐이다.
// 이 프로젝트 쪽 어댑터의 로더(src/adapters/tokenizer/loadWebTokenizersModule.ts)는 쓰지 않는다(양쪽이 같은 로더 결함을 공유하지 않게).
import { readFileSync, existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parityFetch } from './fetch'

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// 원본: reference/src/ts/tokenizer.ts:319 (await import('@mlc-ai/web-tokenizers')) 가 받는 모듈과 같은 라이브러리 파일을 평가한다.
// 묶음의 emscripten 코드는 process 가 객체이면 Node 로 판단해 동적 import('module') 로 createRequire 를 부르는데, window 가 객체이면 그 길을 타지 않는다.
// 그래서 process 는 undefined 로 가려 Node 로 판단하지 않게 하고, window 는 빈 객체로 넘겨 웹 길을 타게 한다.
// document 는 undefined, location 은 파일 주소(happy-dom 의 document·location 을 가린다). vm 의 실험 기능을 쓰지 않아 경고가 없다.
export async function loadRealWebTokenizers(): Promise<{ Tokenizer: any }> {
  const file = path.join(projectRoot, 'node_modules', '@mlc-ai', 'web-tokenizers', 'lib', 'index.js')
  const src = readFileSync(file, 'utf8')
  const mod: { exports: any } = { exports: {} }
  const fn = new Function('exports', 'module', 'document', 'location', 'process', 'window', src) as (this: unknown, ...args: unknown[]) => void
  fn.call(globalThis, mod.exports, mod, undefined, { href: pathToFileURL(file).href }, undefined, {})
  return mod.exports
}

export interface GoogleRequestRecord {
  url: string
  init: any
}

// 구글 countTokens 응답. 테스트가 정한다.
export const googleControl: { status: number; body: any } = { status: 200, body: { totalTokens: 7 } }
export const googleRequests: GoogleRequestRecord[] = []

const GOOGLE_PREFIX = 'https://generativelanguage.googleapis.com/'

function tokenFile(p: string): string | null {
  const rel = decodeURIComponent(p.split('?')[0]).replace(/^\/token\//, '')
  const file = path.resolve(projectRoot, 'reference', 'public', 'token', rel)
  const base = path.resolve(projectRoot, 'reference', 'public', 'token')
  if (!file.startsWith(base + path.sep)) return null
  return existsSync(file) && statSync(file).isFile() ? file : null
}

// 원본이 쓰는 fetch 자리(원본 tokenizer.ts:258, 323-379, 228)에 넣는 가짜.
// '/token/' 은 reference/public/token 의 파일을, 구글 주소는 테스트가 정한 응답을, 그 밖은 parityFetch 로 넘긴다.
export async function tokenizerFetch(input: any, init?: any): Promise<Response> {
  const url = typeof input === 'string' ? input : String(input?.url ?? input)
  if (url.startsWith('/token/')) {
    const file = tokenFile(url)
    if (file) return new Response(new Uint8Array(readFileSync(file)), { status: 200 })
    return new Response('not found', { status: 404 })
  }
  if (url.startsWith(GOOGLE_PREFIX)) {
    googleRequests.push({ url, init })
    const body = JSON.stringify(googleControl.body)
    return new Response(body, { status: googleControl.status })
  }
  return parityFetch(input)
}
