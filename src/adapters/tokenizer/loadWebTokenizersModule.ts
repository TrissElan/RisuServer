import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import type { Tokenizer } from '@mlc-ai/web-tokenizers'

// 원본: reference/src/ts/tokenizer.ts:319 (await import('@mlc-ai/web-tokenizers'))
// @mlc-ai/web-tokenizers 의 lib/index.js 는 UMD 묶음인데 package.json 이 type: module 이라
// Node 에서 import 하면 'require is not defined in ES module scope' 로 실패한다.
// wasm 은 파일 안에 data:application/octet-stream;base64 로 들어 있어 따로 받지 않는다.
// 그래서 파일을 읽어 함수로 만들어 실행한다.
// 묶음 안의 emscripten 코드는 process 가 객체이면 Node 로 판단해 동적 import('module') 로 createRequire 를 부르는데,
// window 가 객체이면 그 길을 타지 않는다. 그래서 process 는 undefined 로 가려 Node 로 판단하지 않게 하고,
// window 는 빈 객체로 넘겨 웹 길을 타게 한다. document 는 undefined, location 은 파일 주소로 넘겨
// 묶음이 location.href 를 기준 주소로 쓰게 한다. 이 방식은 vm 의 실험 기능(기본 로더 지정)을 쓰지 않아 경고가 없다.
export async function loadWebTokenizersModule(bundleFile: string): Promise<{ Tokenizer: typeof Tokenizer }> {
    const source = await readFile(bundleFile, 'utf8')
    const mod: { exports: any } = { exports: {} }
    const fn = new Function('exports', 'module', 'document', 'location', 'process', 'window', source) as (this: unknown, ...args: unknown[]) => void
    fn.call(globalThis, mod.exports, mod, undefined, { href: pathToFileURL(bundleFile).href }, undefined, {})
    return { Tokenizer: mod.exports.Tokenizer }
}
