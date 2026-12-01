// 합성 캐릭터. 양쪽(원본·이 프로젝트)에 깊은 복사본으로 넘긴다.
// 에셋은 가짜 저장소에 미리 넣는다. 경로는 저장소가 해시로 정하므로 양쪽이 같다.
import { createBlankChar } from '../../src/domain/characterLookup'
import { MemoryAssetStore } from '../helpers/assetStore'
import { makePng } from '../helpers/cardRun'

export interface CharFixture {
  id: string
  store: MemoryAssetStore
  char: any
  // 대표 그림이 PNG 가 아니라서 png 내보내기에 그림 가짜가 필요한지
  needsImageFake?: boolean
}

async function put(store: MemoryAssetStore, bytes: Uint8Array, fileName = 'a.png'): Promise<string> {
  return store.asCardAssetStore().saveAsset(bytes, '', fileName)
}

function base(name: string, image: string | undefined): any {
  const c: any = createBlankChar(() => 'fixture-chaid-' + name)
  c.name = name
  c.desc = '설명 ' + name
  c.firstMessage = '첫 메시지'
  if (image !== undefined) c.image = image
  return c
}

const lore = (o: Record<string, any>) => ({
  key: 'k',
  secondkey: '',
  insertorder: 100,
  comment: '',
  content: '내용',
  mode: 'normal',
  alwaysActive: false,
  selective: false,
  ...o,
})

const FOLDER_KEY = '\uF000folder:11111111-1111-4111-8111-111111111111'

export function loreSamples(): any[] {
  return [
    lore({ key: 'alpha, beta ,gamma', comment: '일반', content: '일반 항목 😀', insertorder: 10 }),
    lore({ key: '^abc.*$', comment: '정규식', useRegex: true, content: 'regex 항목', insertorder: 20 }),
    lore({ key: FOLDER_KEY, comment: '폴더', mode: 'folder', content: '', insertorder: 30 }),
    lore({ key: 'child', comment: '폴더 안', folder: FOLDER_KEY, content: '폴더 안 항목', insertorder: 40 }),
    lore({ key: 'always', comment: '항상', alwaysActive: true, content: '항상 켜짐', insertorder: 50 }),
    lore({ key: 'main1, main2', secondkey: 'sec1 , sec2', selective: true, comment: '선택', content: '선택 항목', insertorder: 60 }),
    lore({
      key: 'ext',
      comment: '확장',
      content: '확장 필드가 있는 항목',
      insertorder: 70,
      bookVersion: 2,
      activationPercent: 50,
      extentions: { risu_case_sensitive: true },
      loreCache: { key: 'cachekey', data: ['a', 'b'] },
      id: 'lore-id-1',
    }),
  ]
}

export async function buildCharacterFixtures(): Promise<CharFixture[]> {
  const out: CharFixture[] = []

  // 1. 최소
  {
    const store = new MemoryAssetStore()
    const img = await put(store, await makePng(10, 20, 30, 4, 3))
    out.push({ id: 'minimal', store, char: base('최소', img) })
  }

  // 2. 모든 글 필드
  {
    const store = new MemoryAssetStore()
    const img = await put(store, await makePng(40, 50, 60))
    const c = base('모든 글 필드 😀 <a>:b/c|d?e*f.g,h', img)
    Object.assign(c, {
      desc: '설명\n둘째 줄 한글 😀',
      firstMessage: '안녕 {{user}}',
      alternateGreetings: ['대체 1', '대체 2 😀'],
      exampleMessage: '<START>\n{{user}}: 안녕',
      creatorNotes: '제작자 메모',
      systemPrompt: '시스템 프롬프트',
      replaceGlobalNote: '전역 노트 대체',
      postHistoryInstructions: '기록 뒤 지시',
      tags: ['태그1', 'tag2'],
      creator: '제작자',
      characterVersion: '1.2.3',
      personality: '성격',
      scenario: '시나리오',
      nickname: '별명',
      source: ['https://example.invalid/a', 'b'],
      creation_date: 1700000000,
      group_only_greetings: ['그룹 인사'],
      additionalText: '추가 글',
      backgroundHTML: '<div>배경</div>',
      license: 'CC-BY',
      defaultVariables: 'a=1\nb=2',
      prebuiltAssetCommand: true,
      prebuiltAssetExclude: ['x', 'y'],
      prebuiltAssetStyle: 'css',
      customModuleToggle: '토글',
      moduleNamespace: 'ns',
      hideChatIcon: true,
      onboarding: { prompt: 'p', model: 'm' },
      utilityBot: true,
      sdData: [['a', 'b'], ['c', 'd']],
      bias: [['x', 5], ['y', -5]],
      viewScreen: 'emotion',
      largePortrait: true,
      lorePlus: true,
      inlayViewScreen: true,
      newGenData: { prompt: 'np', negative: 'nn', instructions: 'ni', emotionInstructions: 'ne' },
      additionalData: { tag: ['t'], creator: '추가 제작자', character_version: '9' },
      depth_prompt: { depth: 4, prompt: '깊이 프롬프트' },
      extentions: { custom_key: { a: 1, b: [1, 2] }, depth_prompt: { depth: 9, prompt: '확장 안' }, risuai: { ignored: true } },
      loreSettings: { tokenBudget: 1000, scanDepth: 5, recursiveScanning: true, fullWordMatching: true },
      loreExt: { some: 'thing' },
    })
    out.push({ id: 'allText', store, char: c })
  }

  // 3. 로어북
  {
    const store = new MemoryAssetStore()
    const img = await put(store, await makePng(70, 80, 90))
    const c = base('로어북', img)
    c.globalLore = loreSamples()
    c.loreSettings = { tokenBudget: 500, scanDepth: 3, recursiveScanning: false }
    c.loreExt = { risu_x: 1 }
    out.push({ id: 'lore', store, char: c })
  }

  // 4. 스크립트
  {
    const store = new MemoryAssetStore()
    const img = await put(store, await makePng(1, 2, 3))
    const c = base('스크립트', img)
    c.customscript = [
      { comment: '정규식 1', in: 'a(.*)', out: 'b$1', type: 'editoutput', flag: 'g', ableFlag: true },
      { comment: '정규식 2', in: 'x', out: 'y', type: 'editinput' },
    ]
    c.triggerscript = [
      {
        comment: '트리거 1',
        type: 'start',
        conditions: [{ type: 'var', var: 'a', value: '1', operator: '=' }],
        effect: [{ type: 'setvar', var: 'b', value: '2', operator: '=' }],
      },
      { comment: '', type: 'manual', conditions: [], effect: [{ type: 'v2Header', code: '', indent: 0 }] },
    ]
    out.push({ id: 'scripts', store, char: c })
  }

  // 5. 에셋
  {
    const store = new MemoryAssetStore()
    const img = await put(store, await makePng(100, 110, 120))
    const e1 = await put(store, await makePng(1, 1, 1, 2, 2))
    const e2 = await put(store, await makePng(2, 2, 2, 3, 3))
    const a1 = await put(store, await makePng(3, 3, 3, 2, 3), 'x.png')
    const a2 = await put(store, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), 'sound.mp3')
    const a3 = await put(store, await makePng(4, 4, 4, 3, 2))
    const a4 = await put(store, await makePng(5, 5, 5, 2, 2))
    const a5 = await put(store, await makePng(6, 6, 6, 5, 5))
    const cc1 = await put(store, await makePng(7, 7, 7), 'bg.png')
    const cc2 = await put(store, await makePng(8, 8, 8), 'u.png')
    const cc3 = await put(store, await makePng(9, 9, 9), 'o.png')
    const v1 = await put(store, new Uint8Array([9, 9, 9, 1]), 'm.onnx')
    const v2 = await put(store, new Uint8Array([8, 8, 8, 2]), 'c.json')
    const c = base('에셋', img)
    c.emotionImages = [['happy', e1], ['sad', e2]]
    c.additionalAssets = [
      ['asset one', a1, 'png'],
      ['sound', a2, 'mp3'],
      ['x'.repeat(120), a3, 'png'],
      ['dup', a4, 'png'],
      ['dup', a5, 'png'],
    ]
    c.ccAssets = [
      { type: 'background', uri: cc1, name: 'bgname', ext: 'png' },
      { type: 'user_icon', uri: cc2, name: 'uname', ext: 'png' },
      { type: 'other', uri: cc3, name: 'oname', ext: 'unknown' },
    ]
    c.ttsMode = 'vits'
    c.vits = { id: 'vits-id', name: 'vits-name', files: { 'model.onnx': v1, 'config.json': v2 } }
    out.push({ id: 'assets', store, char: c })
  }

  // 6. 대표 그림 없음(원본 /none.webp 로 대체 → png 내보내기에 그림 가짜 필요)
  {
    const store = new MemoryAssetStore()
    const c = base('그림 없음', undefined)
    out.push({ id: 'noImage', store, char: c, needsImageFake: true })
  }

  // 7. lowLevelAccess
  {
    const store = new MemoryAssetStore()
    const img = await put(store, await makePng(12, 13, 14))
    const c = base('저수준 접근', img)
    c.lowLevelAccess = true
    out.push({ id: 'lowLevel', store, char: c })
  }

  return out
}
