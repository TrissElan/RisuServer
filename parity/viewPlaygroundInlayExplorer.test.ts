// 화면의 원본 교차 확인: PlaygroundInlayExplorer.
// 실제 원본 인레이 저장소에 자산을 넣고, 원본의 blob: 미리보기만 서버 주소로 바꿔 비교한다(AGENTS.md 화면을 만드는 방식).
import { afterEach, describe, expect, it } from 'vitest'
import { registerPlaygroundInlayExplorerActions } from '../src/app/actions/Playground/PlaygroundInlayExplorerActions'
import type { InlayAsset } from '../src/engine/contracts/inlay'
import { languageFor } from '../src/shared/lang'
import { PlaygroundInlayExplorer } from '../src/view/Playground/PlaygroundInlayExplorer'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

let mounted: MountedOriginal | null = null
afterEach(async () => {
  mounted?.destroy()
  mounted = null
  const inlays = await import('src/ts/process/files/inlays')
  await inlays.removeInlayAsset('asset-a')
})

describe('PlaygroundInlayExplorer', () => {
  it('목록·미리보기와 Select All, Deselect All 이 원본과 같다', async () => {
    const Original = await loadOriginalComponent('lib/Playground/PlaygroundInlayExplorer.svelte')
    const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
    const inlays = await import('src/ts/process/files/inlays')
    await inlays.setInlayAsset('asset-a', {
      data: `data:image/png;base64,${Buffer.from(new Uint8Array(2048)).toString('base64')}`,
      ext: 'png', name: 'a.png', type: 'image', width: 20, height: 10,
    })
    // 미리보기의 base64→Blob 마이그레이션 전 목록. 양쪽이 같은 자산을 본다.
    const originalAssets = await inlays.listInlayAssets()
    const projectAssets: [string, InlayAsset][] = originalAssets.map(([id, asset]) => {
      if (typeof asset.data !== 'string') throw new Error('시험 자산은 base64 data URI 여야 한다')
      return [id, { ...asset, data: asset.data }]
    })
    mounted = await mountOriginal(Original)
    const t = await createProjectView({ db, now: 1_700_000_000_000 })
    const press = createProjectPress(t)
    const listInlayAssets = async (): Promise<[string, InlayAsset][]> => projectAssets
    registerPlaygroundInlayExplorerActions(press.registry, {
      getLanguage: () => languageFor('en'),
      listInlayAssets,
      removeInlayAsset: inlays.removeInlayAsset,
      getInlayPreviewUrl: (id) => `/_/inlay/${encodeURIComponent(id)}`,
    })
    await press.run('lib/Playground/PlaygroundInlayExplorer.svelte#load')
    const render = async () => (await PlaygroundInlayExplorer({}, t.ctx)).html
    const diff = async () => {
      for (const media of Array.from(mounted!.host.querySelectorAll('img,video,audio'))) {
        if ((media.getAttribute('src') ?? '').startsWith('blob:')) {
          media.setAttribute('src', '/_/inlay/asset-a')
        }
      }
      return formatDiffs(diffMounted(mounted!.host, await render()))
    }
    const clickBoth = async (label: string) => {
      pressOriginal(mounted!, label)
      await mounted!.settle()
      await pressProject(press, await render(), label)
    }
    expect(await diff()).toBe('')
    await clickBoth('Select All')
    expect(await diff()).toBe('')
    await clickBoth('Deselect All (1)')
    expect(await diff()).toBe('')
  })
})
