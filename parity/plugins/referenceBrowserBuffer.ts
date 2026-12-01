// 원본 코드가 브라우저처럼 npm 'buffer' 의 Buffer 를 쓰게 하는 vite 플러그인.
// 원본: reference/src/ts/polyfill.ts:2,43 (브라우저에서 globalThis.Buffer 를 npm 'buffer' 로 바꿈), reference/src/ts/pngChunk.ts:1 (import { Buffer } from 'buffer')
// 원본 파일은 Buffer 를 가져오지 않고 전역 Buffer 를 쓰는데, parity 에서는 전역 Buffer 를 msgpackr 때문에 Node 것으로 둔다(setup.ts).
// 그래서 원본 파일이 Buffer 이름을 직접 묶지 않았으면 맨 앞에 `import { Buffer } from 'buffer'` 를 붙여 npm 'buffer' 를 쓰게 한다.
// 같은 'buffer' 지정자라 원본 polyfill 과 pngChunk 가 잡는 모듈과 같은 모듈이 잡힌다.
import path from 'node:path'

// import 절을 풀어 묶이는 이름을 모은다.
function importedNames(code: string): Set<string> {
  const names = new Set<string>()
  const re = /(^|[\n;])\s*import\s+(?!\()([^'"]*?)\s+from\s+['"][^'"]+['"]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(code))) {
    let clause = m[2].trim()
    if (clause.startsWith('type ')) continue
    const braces = clause.match(/\{([^}]*)\}/)
    if (braces) {
      for (const part of braces[1].split(',')) {
        const p = part.trim()
        if (!p) continue
        const q = p.replace(/^type\s+/, '')
        const asM = q.match(/\bas\s+([\w$]+)$/)
        names.add(asM ? asM[1] : q)
      }
      clause = clause.replace(/\{[^}]*\}/, '').trim()
    }
    const star = clause.match(/\*\s*as\s+([\w$]+)/)
    if (star) {
      names.add(star[1])
      clause = clause.replace(/\*\s*as\s+[\w$]+/, '')
    }
    for (const part of clause.split(',')) {
      const p = part.trim()
      if (p) names.add(p)
    }
  }
  return names
}

export function referenceBrowserBuffer(options: { root: string }) {
  const refSrc = path.join(options.root, 'reference', 'src').split(path.sep).join('/') + '/'
  return {
    name: 'parity-reference-browser-buffer',
    enforce: 'post' as const,
    transform(code: string, id: string) {
      if (id.includes('?')) return null
      const norm = id.split('\\').join('/')
      if (!norm.startsWith(refSrc)) return null
      if (!/\.(ts|js|svelte)$/.test(norm)) return null
      if (!/\bBuffer\b/.test(code)) return null
      if (importedNames(code).has('Buffer')) return null
      if (/(^|[\s;{}()])(const|let|var|class|function)\s+Buffer\b/m.test(code)) return null
      const rel = norm.slice(refSrc.length)
      const head = `import { Buffer } from 'buffer';\n;(globalThis.__parityBufferInjected ??= new Set()).add(${JSON.stringify(rel)});\n`
      return { code: head + code, map: null }
    },
  }
}
