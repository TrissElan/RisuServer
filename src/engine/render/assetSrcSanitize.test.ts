// 원본: reference/src/ts/parser/tests/assetSrcSanitize.test.ts (사례 2개를 같은 입력, 같은 단언으로 옮겼다)
import { describe, it, expect } from 'vitest'
import type { HtmlDomWindow } from '../../ports/htmlDom'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { createRenderer } from './renderer'
import type { RenderContext, RenderSettings } from './types'

const renderer = createRenderer({ window: createJsdomWindow() })

const ctx: RenderContext = {
    settings: {} as RenderSettings,
    strings: { error: 'Error', cot: 'Chain of Thoughts', toolCalled: "Tool '{{tool}}' Called" },
    clientInfo: { screenWidth: 1000, screenHeight: 800, language: 'en-US', timeZone: 'UTC' },
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    parseCbs: (text) => text,
    findCharacterById: () => { throw new Error('not used') },
    currentCharacter: {} as RenderContext['currentCharacter'],
    getUserIcon: () => '',
    getModuleAssets: () => [],
    getFileSrc: () => Promise.resolve(''),
    inlays: { get: async () => null, createUrl: () => '' },
    runDisplayScripts: async (_c, data) => ({ data }),
}

// On desktop (Tauri) getFileSrc resolves local assets to an asset: URL via
// convertFileSrc (globalApi.svelte.ts getFileSrc). DOMPurify must not strip
// the src of such images while keeping the path in alt, which renders every
// {{img::}}/{{image::}}/{{asset::}}/{{emotion::}} asset as broken text.
const assetUrl =
  'asset://localhost/Users/test/Library/Application%20Support/co.aiclient.risu/assets/pic.png'

describe('asset: image src sanitization', () => {
  it('keeps the src of an img whose URL uses the asset: scheme', () => {
    const out = renderer.trimMarkdown(ctx, `<img src="${assetUrl}" alt="${assetUrl}">`)
    expect(out).toContain(`src="${assetUrl}"`)
  })

  it('keeps the asset: src through the ParseMarkdown chat entry point', async () => {
    const out = await renderer.parseMarkdown(ctx, `<img src="${assetUrl}" alt="${assetUrl}">`, null, 'back')
    expect(out).toContain(`src="${assetUrl}"`)
  })
})
