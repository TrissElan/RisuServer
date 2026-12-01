// parity 전용 vitest 설정. 원본(reference/src)의 실제 코드를 불러 실행해 이 프로젝트와 비교한다.
// 원본 설정: reference/vitest.config.ts, reference/vite.config.ts:62-64
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { stubMissingPackages } from './plugins/stubMissingPackages.ts'
import { referenceBrowserBuffer } from './plugins/referenceBrowserBuffer.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const referenceSrc = path.join(root, 'reference', 'src').split(path.sep).join('/') + '/'

export default defineConfig({
  root,
  cacheDir: 'node_modules/.vite-parity',
  plugins: [
    stubMissingPackages({ root }),
    svelte({
      configFile: false,
      compilerOptions: {
        experimental: {
          async: true,
        },
      },
    }),
    referenceBrowserBuffer({ root }),
  ],
  resolve: {
    alias: [{ find: /^src\//, replacement: referenceSrc }],
    conditions: ['browser'],
  },
  test: {
    environment: 'happy-dom',
    environmentOptions: { happyDOM: { url: 'http://localhost:3000/' } },
    include: ['parity/**/*.test.ts'],
    setupFiles: ['parity/setup.ts'],
    testTimeout: 120000,
    // 원본 svelte 컴포넌트를 불러오는 준비(beforeAll)는 기계가 바쁘면 2분을 넘긴다.
    hookTimeout: 600000,
  },
})
