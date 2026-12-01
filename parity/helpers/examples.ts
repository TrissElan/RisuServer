// example 폴더의 파일 목록. 폴더가 없으면 빈 배열이다.
import { existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const BIG = 140 * 1024 * 1024

export function exampleFiles(subdir: '캐릭터' | '모듈' | '프리셋', exts: string[]): string[] {
  const dir = path.join(root, 'example', subdir)
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const lower = name.toLowerCase()
    if (!exts.some((e) => lower.endsWith(e.toLowerCase()))) continue
    const full = path.join(dir, name)
    const st = statSync(full)
    if (!st.isFile()) continue
    if (st.size >= BIG && process.env.PARITY_BIG !== '1') continue
    out.push(full)
  }
  return out.sort()
}

// 목록에 넣는 기준(BIG)과 같은 크기 기준으로, 큰 example 파일인지 알려 준다.
export function isBigExample(file: string): boolean {
  return statSync(file).size >= BIG
}
