// 원본이 브라우저에서 쓰는 Buffer. 원본: reference/src/ts/polyfill.ts:2,43 (globalThis.Buffer = npm 'buffer'), reference/src/ts/pngChunk.ts:1
// npm 'buffer' 패키지는 이 파일 한 곳에서만 가져온다(AGENTS.md). 'buffer/' 가 아니라 'buffer/index.js' 로 가져와야 node ESM·tsx 에서도 npm 패키지가 잡힌다.
export { Buffer as BrowserBuffer } from 'buffer/index.js'
