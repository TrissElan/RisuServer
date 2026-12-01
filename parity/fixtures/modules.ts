// 합성 RisuModule. 에셋은 가짜 저장소에 미리 넣는다.
import { MemoryAssetStore } from '../helpers/assetStore'
import { makePng } from '../helpers/cardRun'
import { loreSamples } from './characters'

export interface ModuleFixture {
  id: string
  store: MemoryAssetStore
  module: any
  // mcp 가 있는 모듈: charx 내보내기는 양쪽 모두 오류여야 한다(interchangeability.ts:6-53)
  mcp?: boolean
  // 읽을 수 없는 에셋 경로가 있는 모듈: .risum 은 빈 버퍼로 쓰지만 charx 는 원본도 오류다
  ghost?: boolean
}

async function put(store: MemoryAssetStore, bytes: Uint8Array, fileName = 'a.png'): Promise<string> {
  return store.asCardAssetStore().saveAsset(bytes, '', fileName)
}

export async function buildModuleFixtures(): Promise<ModuleFixture[]> {
  const out: ModuleFixture[] = []

  out.push({ id: 'minimal', store: new MemoryAssetStore(), module: { name: '최소', description: '설명', id: 'mod-fixture-1' } })

  {
    const store = new MemoryAssetStore()
    out.push({
      id: 'lorebook',
      store,
      module: { name: '로어북 모듈', description: '로어북', id: 'mod-fixture-2', lorebook: loreSamples() },
    })
  }

  out.push({
    id: 'scripts',
    store: new MemoryAssetStore(),
    module: {
      name: '스크립트 모듈 😀',
      description: '정규식과 트리거',
      id: 'mod-fixture-3',
      regex: [{ comment: '정규식', in: 'a(.*)', out: 'b$1', type: 'editoutput', flag: 'g', ableFlag: true }],
      trigger: [
        { comment: '트리거', type: 'start', conditions: [{ type: 'var', var: 'a', value: '1', operator: '=' }], effect: [{ type: 'setvar', var: 'b', value: '2', operator: '=' }] },
      ],
      cjs: 'console.log("cjs")',
    },
  })

  out.push({
    id: 'flags',
    store: new MemoryAssetStore(),
    module: {
      name: '옵션 모듈',
      description: '여러 옵션',
      id: 'mod-fixture-4',
      lowLevelAccess: false,
      hideIcon: true,
      backgroundEmbedding: '<div>배경</div>',
      namespace: 'my-ns',
      customModuleToggle: '토글=1',
    },
  })

  out.push({
    id: 'lowLevel',
    store: new MemoryAssetStore(),
    module: { name: '저수준 모듈', description: 'lowLevelAccess', id: 'mod-fixture-5', lowLevelAccess: true, trigger: [] },
  })

  {
    const store = new MemoryAssetStore()
    const icon = await put(store, await makePng(30, 40, 50, 4, 4), 'icon.png')
    const a1 = await put(store, await makePng(1, 2, 3, 2, 2))
    const a2 = await put(store, new Uint8Array([0, 1, 2, 3, 250, 251, 252, 253, 254, 255]), 'raw.bin')
    out.push({
      id: 'assets',
      store,
      module: {
        name: '에셋 모듈',
        description: '에셋',
        id: 'mod-fixture-6',
        icon,
        assets: [
          ['img one', a1, 'png'],
          ['raw', a2, 'bin'],
        ],
      },
    })
  }

  {
    const store = new MemoryAssetStore()
    const a1 = await put(store, await makePng(4, 5, 6, 2, 2))
    out.push({
      id: 'assetsGhost',
      store,
      module: {
        name: '없는 에셋 모듈',
        description: '읽을 수 없는 경로',
        id: 'mod-fixture-8',
        assets: [
          ['img', a1, 'png'],
          ['ghost', 'assets/missing-asset.png', 'png'], // 읽을 수 없는 경로: .risum 은 빈 버퍼로 쓴다(modules.ts:104-106)
        ],
      },
      ghost: true,
    })
  }

  out.push({
    id: 'mcp',
    store: new MemoryAssetStore(),
    module: { name: 'MCP 모듈', description: 'mcp', id: 'mod-fixture-7', mcp: { url: 'https://example.invalid/mcp' } },
    mcp: true,
  })

  return out
}
