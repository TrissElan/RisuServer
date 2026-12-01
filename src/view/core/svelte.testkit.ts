// 시험 전용: 원본 svelte 컴포넌트를 svelte 의 서버 렌더로 실제로 그려 글로 받는다. 이 프로젝트의 view 가 만든 HTML 과 비교하려는 것이다.
// 원본 .svelte 파일을 svelte/compiler 로 서버용으로 컴파일해 node_modules/.tmp/ 안에 쓰고 불러온다. 끝나면 cleanupSvelte() 로 지운다.
// 컴파일해서 그릴 수 있는 것은 @lucide/svelte 와 reference/src/lib/UI/GUI 처럼 프로젝트 안쪽 모듈(src/ts 등)을 가져오지 않는 컴포넌트뿐이다.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'
import { compile } from 'svelte/compiler'
import { vi } from 'vitest'
import { render } from 'svelte/server'
import { ACTION_ATTRS } from './actionAttrs'

const projectRoot = 'D:/project999'
const tmpBase = path.join(projectRoot, 'node_modules', '.tmp')

let root: string | null = null
let counter = 0
const compiled = new Map<string, string>()

function ensureRoot(): string {
    if (!root) {
        root = path.join(tmpBase, `view-svelte-${process.pid}-${Math.floor(performance.now())}`)
        fs.mkdirSync(root, { recursive: true })
    }
    return root
}

function rewrite(code: string, fromDir: string): string {
    return code.replace(/(\bfrom\s*|\bimport\s*)(['"])([^'"]+)\2/g, (whole, head: string, quote: string, spec: string) => {
        if (spec.endsWith('.svelte')) {
            const abs = path.isAbsolute(spec) ? spec : path.resolve(fromDir, spec)
            return `${head}${quote}${compileFile(abs)}${quote}`
        }
        if (spec.startsWith('./') || spec.startsWith('../')) {
            return `${head}${quote}${pathToFileURL(path.resolve(fromDir, spec)).href}${quote}`
        }
        return whole
    })
}

function compileSource(source: string, filename: string): string {
    const result = compile(source, { filename, generate: 'server', dev: false })
    const out = path.join(ensureRoot(), `c${counter++}.mjs`)
    fs.writeFileSync(out, rewrite(result.js.code, path.dirname(filename)))
    return pathToFileURL(out).href
}

function compileFile(abs: string): string {
    const key = path.resolve(abs)
    const cached = compiled.get(key)
    if (cached) {
        return cached
    }
    const url = compileSource(fs.readFileSync(key, 'utf8'), key)
    compiled.set(key, url)
    return url
}

// 컴포넌트 파일(절대 경로)을 그린다.
export async function renderSvelteFile(file: string, props: Record<string, unknown> = {}): Promise<string> {
    const url = compileFile(file)
    const mod = await vi.importActual<{ default: unknown }>(url)
    return render(mod.default as never, { props } as never).body
}

// 마크업 글(.svelte 의 내용)을 그린다. import 는 절대 경로나 filename 기준 상대 경로를 쓴다. 자식 컴포넌트에 children 을 넣어 그릴 때 쓴다.
export async function renderSvelteSource(source: string, filename = path.join(projectRoot, 'reference', 'src', '__test__.svelte'), props: Record<string, unknown> = {}): Promise<string> {
    const url = compileSource(source, filename)
    const mod = await vi.importActual<{ default: unknown }>(url)
    return render(mod.default as never, { props } as never).body
}

// 시험용 .svelte 파일을 임시 폴더에 쓰고 절대 경로를 돌려준다(다른 시험 컴포넌트가 import 할 대역용).
export function writeSvelteFile(name: string, source: string): string {
    const file = path.join(ensureRoot(), name)
    fs.writeFileSync(file, source)
    return file.split(path.sep).join('/')
}

export function cleanupSvelte(): void {
    if (root) {
        fs.rmSync(root, { recursive: true, force: true })
        root = null
    }
    compiled.clear()
}

// 원본과 비교하려고 HTML 글을 같은 모양으로 정리한다: 먼저 jsdom 으로 풀었다가 다시 직렬화해(엔티티 표기 차이를 없앤다), svelte 가 넣는 hydration 주석과 영역 주석을 지우고, 공백을 한 칸으로 줄이고, 태그 사이 공백을 없앤다.
let normalizeDom: { window: { document: Document } } | null = null
export function normalizeHtml(value: string): string {
    normalizeDom ??= new JSDOM('') as unknown as { window: { document: Document } }
    const template = normalizeDom.window.document.createElement('template')
    template.innerHTML = value
    value = template.innerHTML
    return value
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<!>/g, '')
        // svelte 가 컴포넌트 <style> 범위용으로 붙이는 해시 class 는 CSS 범위용이다. 이 프로젝트는 해시 없는 규칙을 쓰므로 붙이지 않는다.
        .replace(/ svelte-[a-z0-9]+(?=[" ])/g, '')
        .replace(/\s*\/>/g, '>')
        .replace(/\s+/g, ' ')
        .replace(/> </g, '><')
        .replace(/> /g, '>')
        .replace(/ </g, '<')
        .trim()
}

// 동작 표시 속성을 지운다. 원본 svelte 의 서버 렌더는 이벤트 핸들러 속성을 내보내지 않으므로 비교할 때 뺀다.
// ACTION_ATTRS 의 모든 속성과 그 -<이벤트> 꼴을 지운다(긴 이름이 먼저 오게 정렬한다. 끝의 앞보기는 data-actual 같은 다른 속성의 앞부분만 지우는 일을 막는다).
const ACTION_ATTR_NAMES = Object.values(ACTION_ATTRS)
    .sort((x, y) => y.length - x.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
const ACTION_ATTR_PATTERN = new RegExp(' (?:' + ACTION_ATTR_NAMES.join('|') + ')(?:-[a-z]+)?(?=[\\s=>/])(?:="[^"]*")?', 'g')
export function stripActionAttrs(value: string): string {
    return value.replace(ACTION_ATTR_PATTERN, '')
}
