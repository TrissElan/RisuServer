// 설치되지 않은 패키지(원본이 쓰는 데스크톱 앱·브라우저 전용 패키지)를 가짜 모듈로 바꾸는 vite 플러그인.
// reference/src 의 파일은 절대 가짜로 돌리지 않는다. 바깥 세계의 패키지만 대상이다.
import { createRequire } from 'node:module'
import path from 'node:path'

const PREFIX = '\0parity-stub:'

function packageNameOf(id: string): string {
  const parts = id.split('/')
  return id.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

// 내려받기를 잡는 streamsaver 가짜. 쓰인 조각은 close 때 globalThis.__parityDownloads 에 넣는다.
const STREAMSAVER_STUB = `
export default {
  createWriteStream(name) {
    const chunks = []
    return new WritableStream({
      write(chunk) { chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk)) },
      close() {
        let total = 0
        for (const c of chunks) total += c.byteLength
        const data = new Uint8Array(total)
        let off = 0
        for (const c of chunks) { data.set(c, off); off += c.byteLength }
        ;(globalThis.__parityDownloads ??= []).push({ name, data })
      },
    })
  },
}
`

export function stubMissingPackages(options: { root: string }) {
  const req = createRequire(path.join(options.root, 'package.json'))
  const installed = new Map<string, boolean>()

  function isInstalled(id: string): boolean {
    const name = packageNameOf(id)
    const cached = installed.get(name)
    if (cached !== undefined) return cached
    let ok = false
    for (const probe of [`${name}/package.json`, name]) {
      try {
        req.resolve(probe)
        ok = true
        break
      } catch {
        // 다음 후보
      }
    }
    installed.set(name, ok)
    return ok
  }

  return {
    name: 'parity-stub-missing-packages',
    enforce: 'pre' as const,
    resolveId(id: string) {
      if (/^(\0|\.|\/|#|[A-Za-z]:|src\/|node:)/.test(id) || id.endsWith('.html')) return null
      if (id.startsWith('virtual:') || id.startsWith('vite/')) return null
      if (isInstalled(id)) return null
      return PREFIX + id
    },
    load(id: string) {
      if (!id.startsWith(PREFIX)) return null
      const name = id.slice(PREFIX.length)
      // 가짜 모듈이 실제로 불려 올 때(시험 작업자 안에서) 이름을 기록한다. 플러그인은 vite 서버 쪽에서 돌아 globalThis 를 공유하지 않는다.
      const record = `;(globalThis.__parityStubbed ??= new Set()).add(${JSON.stringify(name)})
`
      if (name === 'streamsaver') return record + STREAMSAVER_STUB
      return record + 'export default {}'
    },
  }
}
