// 가짜 네트워크. 외부 주소로는 나가지 않는다. 기록은 globalThis.__parityFetched 에 쌓는다.
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

function fileResponse(file: string): Response {
  return new Response(new Uint8Array(readFileSync(file)), { status: 200 })
}

function insideRoot(file: string): boolean {
  const rel = path.relative(root, file)
  return !rel.startsWith('..') && !path.isAbsolute(rel) && existsSync(file) && statSync(file).isFile()
}

export async function parityFetch(input: any): Promise<Response> {
  const url = typeof input === 'string' ? input : String(input?.url ?? input)
  ;((globalThis as any).__parityFetched ??= [] as string[]).push(url)
  let p = url
  try {
    if (/^https?:\/\/localhost(:\d+)?\//.test(p)) p = new URL(p).pathname
  } catch {
    // 그대로 둔다
  }
  p = p.split('?')[0]
  if (p === '/none.webp') {
    return fileResponse(path.join(root, 'reference', 'public', 'none.webp'))
  }
  if (p.startsWith('/')) {
    const m = /^\/@fs\/(.*)$/.exec(p)
    const file = m ? path.resolve(decodeURIComponent(m[1])) : path.resolve(root, '.' + decodeURIComponent(p))
    if (insideRoot(file)) return fileResponse(file)
  }
  return new Response('not found', { status: 404 })
}
