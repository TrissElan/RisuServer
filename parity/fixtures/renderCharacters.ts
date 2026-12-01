// 캐릭터가 있는 본문 렌더 교차 확인의 입력 집합. 글 내용은 직접 지은 것만 쓴다.
// 에셋 바이트는 가짜 저장소(MemoryAssetStore)에 넣고, 경로는 저장소가 해시로 정한다(양쪽이 같다).
import type { MemoryAssetStore } from '../helpers/assetStore'
import type { InlaySeed, WorldSpec } from '../helpers/renderCharacter'

export type Case = [name: string, input: string]

// 원본: reference/src/ts/parser/parser.svelte.ts:412 (assetRegex)
export const ASSET_TYPES = ['raw', 'path', 'img', 'image', 'video', 'audio', 'bgm', 'bg', 'emotion', 'asset', 'video-img', 'source'] as const

// 파일 이름(저장소 경로의 확장자가 여기서 정해진다)
const FILES: Record<string, string> = {
  smile: 'smile.png',
  smileBig: 'smile_big.png',
  hero: 'hero.jpg',
  clip: 'clip.mp4',
  song: 'song.mp3',
  multi1: 'multi1.png',
  multi2: 'multi2.png',
  multi3: 'multi3.png',
  multiVideo: 'multiv.mp4',
  mixed1: 'mixed1.png',
  mixed2: 'mixed2.png',
  istanbul: 'istanbul.png',
  korean: 'korean.png',
  modAsset: 'modasset.png',
  modSmile: 'modsmile.png',
  emoHappy: 'happy.png',
  emoSad: 'sad.png',
  charImg: 'char.png',
  userIcon: 'user.png',
  personaIcon: 'persona.png',
}

export type AssetPaths = Record<keyof typeof FILES, string>

// 파일마다 다른 바이트를 저장소에 넣고 경로를 돌려준다.
export async function fillAssets(store: MemoryAssetStore): Promise<AssetPaths> {
  const out: Record<string, string> = {}
  const saver = store.asCardAssetStore()
  for (const [key, fileName] of Object.entries(FILES)) {
    out[key] = await saver.saveAsset(new TextEncoder().encode(`bytes-of-${key}-${fileName}`), '', fileName)
  }
  return out as AssetPaths
}

// 저장소에 바이트가 없는 경로
export const MISSING_PATH = 'assets/missing-in-store.png'

// 캐릭터 0 의 에셋과 감정 그림
export function charAssets(p: AssetPaths): [string, string, string][] {
  return [
    ['Smile', p.smile, 'png'],
    ['smile_big', p.smileBig, 'png'],
    ['hero.jpg', p.hero, 'jpg'],
    ['clip', p.clip, 'mp4'],
    ['song', p.song, 'mp3'],
    ['multi', p.multi1, 'png'],
    ['multi', p.multi2, 'png'],
    ['MULTI', p.multi3, 'png'],
    ['multi', p.multiVideo, 'mp4'],
    ['Mixed', p.mixed1, 'png'],
    ['mixed', p.mixed2, 'png'],
    ['ghost', MISSING_PATH, 'png'],
    ['İstanbul', p.istanbul, 'png'],
    ['한글 이름', p.korean, 'png'],
  ]
}

export function emotions(p: AssetPaths): [string, string][] {
  return [
    ['happy', p.emoHappy],
    ['Sad', p.emoSad],
    ['gone', MISSING_PATH],
  ]
}

// 모듈의 에셋(캐릭터 에셋과 같은 이름 'smile' 도 넣는다: 같은 확장자면 경로가 이어 붙는다)
export function moduleAssets(p: AssetPaths): [string, string, string][] {
  return [
    ['ModAsset', p.modAsset, 'png'],
    ['smile', p.modSmile, 'png'],
  ]
}

// 모듈 하나(에셋, 정규식). enabledModules 에 'mod-assets' 를 넣어 켠다.
export function assetModule(p: AssetPaths, extra: Record<string, any> = {}): any {
  return { name: '에셋 모듈', description: '', id: 'mod-assets', assets: moduleAssets(p), ...extra }
}

// 기본 세계: 캐릭터 0 에 에셋·감정·대표 그림, 모듈 에셋, 사용자 아이콘
export function baseWorld(p: AssetPaths, over: Partial<WorldSpec> = {}): WorldSpec {
  return {
    char: { additionalAssets: charAssets(p), emotionImages: emotions(p), image: p.charImg, ...(over.char ?? {}) },
    modules: over.modules ?? [assetModule(p)],
    enabledModules: over.enabledModules ?? ['mod-assets'],
    db: { userIcon: p.userIcon, ...(over.db ?? {}) },
    settings: over.settings,
    group: over.group,
    inlays: over.inlays,
  }
}

// 이름 후보: 대소문자, 확장자, 비슷한 이름, 같은 이름 여러 경로, 없는 이름, 한글, 모듈 에셋, 감정 이름
export const ASSET_NAMES = [
  'smile', 'SMILE', 'Smile', 'smile_big', 'smile big', 'smil', 'smilee',
  'hero', 'Hero.jpg', 'hero.png',
  'clip', 'song', 'multi', 'MULTI', 'mixed', 'ghost',
  'unknown_xyz', 'modasset', 'ModAsset',
  '한글 이름', '한글이름', 'istanbul', 'İSTANBUL',
  'happy', 'Sad', 'gone',
] as const

// 비슷한 이름 사례에서 쓰는 이름(거리가 0, 1, 3, 5, 12 쯤인 것)
export const CLOSE_NAMES = ['smile', 'smle', 'smyle_big', 'smile big', 'smiiile', 'xxsmilexx', 'hero', 'her0.png', 'hr', 'clap', 'sng', 'qqqqqqqqqqqqqqqq'] as const

// 에셋 한 개를 글에 넣는 사례 글
export function tag(type: string, name: string): string {
  return `앞 {{${type}::${name}}} 뒤`
}

// 같은 글에 여러 개
export function multiTags(names: string[], type = 'img'): string {
  return names.map((n) => `{{${type}::${n}}}`).join('\n')
}

export const MULTI_NAMES = ['multi', 'MULTI', 'mixed', 'smile']

// 원본: reference/src/ts/parser/tests/assetSrcSanitize.test.ts 의 입력
export const ASSET_URL = 'asset://localhost/Users/test/Library/Application%20Support/co.aiclient.risu/assets/pic.png'
export const ASSET_SRC_HTML = `<img src="${ASSET_URL}" alt="${ASSET_URL}">`

// 인레이 저장소 내용과 글
export const INLAY_SEEDS: Record<string, InlaySeed> = {
  imgOne: { type: 'image', ext: 'png', data: { kind: 'blob', mime: 'image/png', text: 'png-bytes-1' } },
  imgTwo: { type: 'image', ext: 'jpg', data: { kind: 'blob', mime: 'image/jpeg', text: 'jpg-bytes-2' } },
  vidOne: { type: 'video', ext: 'mp4', data: { kind: 'blob', mime: 'video/mp4', text: 'mp4-bytes' } },
  audOne: { type: 'audio', ext: 'mp3', data: { kind: 'blob', mime: 'audio/mpeg', text: 'mp3-bytes' } },
  sigOne: { type: 'signature', ext: 'json', data: { kind: 'json', value: { signatures: [{ type: 'text', content: 's' }], sourceFormat: 1, source: 'x' } } },
  oldStr: { type: 'image', ext: 'png', data: { kind: 'string', value: 'data:image/png;base64,aGVsbG8=' } },
  nullData: { type: 'image', ext: 'png', data: { kind: 'null' } },
  nullVideo: { type: 'video', ext: 'mp4', data: { kind: 'null' } },
}

export const INLAY_CASES: Case[] = [
  ['inlay image', '앞 {{inlay::imgOne}} 뒤'],
  ['inlayed image', '앞 {{inlayed::imgOne}} 뒤'],
  ['inlayeddata image', '앞 {{inlayeddata::imgTwo}} 뒤'],
  ['inlay video', '{{inlay::vidOne}}'],
  ['inlayed video', '{{inlayed::vidOne}}'],
  ['inlayeddata video', '{{inlayeddata::vidOne}}'],
  ['inlay audio', '{{inlay::audOne}}'],
  ['inlayed audio', '{{inlayed::audOne}}'],
  ['inlayeddata audio', '{{inlayeddata::audOne}}'],
  ['inlay signature(렌더하지 않음)', '앞 {{inlay::sigOne}} 뒤'],
  ['inlayed signature', '앞 {{inlayed::sigOne}} 뒤'],
  ['옛 글자 데이터 이미지', '{{inlay::oldStr}}'],
  ['데이터 없는 이미지', '{{inlay::nullData}} / {{inlayed::nullData}}'],
  ['데이터 없는 영상', '{{inlay::nullVideo}}'],
  ['없는 id', '앞 {{inlay::nothingHere}} 뒤'],
  ['같은 id 두 번', '{{inlay::imgOne}} 와 {{inlay::imgOne}}'],
  ['여러 종류 섞음', '{{inlay::imgOne}}\n{{inlayed::imgTwo}}\n{{inlay::vidOne}}\n{{inlayeddata::audOne}}\n{{inlay::nothingHere}}'],
  ['한 줄에 붙여', '{{inlay::imgOne}}{{inlay::imgTwo}}'],
  ['빈 id', '{{inlay::}}'],
  ['마크다운 안', '**굵게 {{inlay::imgOne}}**\n\n> 인용 {{inlayed::imgTwo}}'],
]

// 정규식 스크립트(editdisplay)로 글이 바뀌는 사례의 스크립트들. id 와 에셋 이름은 baseWorld 와 같다.
export const REGEX_CHAR_SCRIPTS = [
  { comment: '핵심', in: '핵심', out: '{{img::smile}}', type: 'editdisplay', flag: 'g', ableFlag: false },
  { comment: '굵게', in: '둘째', out: '<b>굵게</b>', type: 'editdisplay', flag: '', ableFlag: false },
  { comment: '입력용', in: '입력용', out: '바뀜', type: 'editinput', flag: 'g', ableFlag: false },
  { comment: '빈 in', in: '', out: 'x', type: 'editdisplay', flag: 'g', ableFlag: false },
  { comment: '플래그', in: '(\\w+)@@', out: '$1!', type: 'editdisplay', flag: 'gi', ableFlag: true },
  { comment: '깨진 정규식', in: '(깨짐', out: '아무거나', type: 'editdisplay', flag: 'g', ableFlag: false },
  { comment: '에셋 만들기', in: '감정!', out: '{{emotion::happy}}', type: 'editdisplay', flag: 'g', ableFlag: false },
  { comment: 'asset 주소', in: 'ASSETURL', out: ASSET_SRC_HTML, type: 'editdisplay', flag: 'g', ableFlag: false },
  { comment: '줄바꿈 $n', in: '두줄', out: '가$n나', type: 'editdisplay', flag: 'g', ableFlag: false },
]
export const REGEX_PRESET = [{ comment: '프리셋', in: '프리셋', out: '{{asset::clip}}', type: 'editdisplay', flag: 'g', ableFlag: false }]
export const REGEX_MODULE = [{ comment: '모듈', in: '모듈', out: '{{raw::hero}}', type: 'editdisplay', flag: 'g', ableFlag: false }]
export const REGEX_GROUP_SCRIPTS = [{ comment: '그룹', in: '그룹', out: '<i>그룹 변환</i>', type: 'editdisplay', flag: 'g', ableFlag: false }]

export const REGEX_TEXTS: Case[] = [
  ['핵심 하나', '핵심'],
  ['앞뒤 글과 핵심', '앞 핵심 뒤'],
  ['둘째(html 만 바뀜)', '둘째 줄'],
  ['핵심과 둘째', '핵심 그리고 둘째'],
  ['입력용(editinput 은 적용 안 됨)', '입력용 글'],
  ['프리셋 정규식', '프리셋 글'],
  ['모듈 정규식', '모듈 글'],
  ['모두 섞음', '프리셋 모듈 핵심 {{img::smile}} 둘째'],
  ['플래그 있는 정규식', 'abc@@ DEF@@'],
  ['깨진 정규식이 있어도 계속', '(깨짐 핵심'],
  ['스크립트가 감정 태그를 만듦', '감정! 감정!'],
  ['스크립트가 asset: 주소 img 를 만듦', 'ASSETURL'],
  ['$n 줄바꿈', '두줄'],
  ['해당 없음', '아무 글'],
  ['이미 태그가 있는 글(바뀌지 않음)', '{{img::smile}} 만'],
  ['그룹 정규식', '그룹 글'],
]

// 원본 DB 가 쓰는 오래된 캐릭터 인자 종류별로 같이 볼 글
export const ARG_TEXTS: Case[] = [
  ['img', tag('img', 'smile')],
  ['emotion', tag('emotion', 'happy')],
  ['raw 대소문자', tag('raw', 'HERO.JPG')],
  ['source char', tag('source', 'char')],
  ['source user', tag('source', 'user')],
  ['모르는 이름', tag('img', 'unknown_xyz')],
  ['여러 개', multiTags(['smile', 'happy', 'clip', 'multi', 'nothing'], 'asset')],
  ['에셋 없는 글', '**굵게** 와 <b>태그</b>'],
  ['그룹 정규식 글', '그룹 글'],
]

// 온보딩: CBS 가 든 글
export const ONBOARDING_TEXTS: Case[] = [
  ['CBS 이름', '안녕 {{char}} 와 {{user}}'],
  ['CBS 와 에셋', '{{img::smile}} {{char}}'],
  ['에셋만', '{{asset::clip}}\n{{emotion::happy}}'],
  ['source', '{{source::char}} / {{source::user}}'],
  ['마크업과 스크립트', '<div style="color:red">{{char}}</div><script>alert(1)</script>'],
  ['스타일', '<style>.a { color: {{char}}; }</style><p class="a">가</p>'],
  ['인레이 없음', '{{inlay::nothing}}'],
  ['마크다운은 처리하지 않음', '**굵게** {{char}}'],
  ['CBS 조건', '{{#if true}}참{{/if}}{{#if false}}거짓{{/if}}'],
  ['빈 글', ''],
]
