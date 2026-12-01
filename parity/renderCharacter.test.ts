// @vitest-environment jsdom
// 캐릭터가 있는 본문 렌더의 원본 교차 확인.
// 원본 reference/src/ts/parser/parser.svelte.ts 의 ParseMarkdown·parseOnboardingHTML(에셋 412-706, 선택이 바뀔 때의 $effect 467-482, 740-781)을 jsdom 에서 그대로 실행하고,
// 이 프로젝트의 createRenderer 결과와 문자열 그대로 비교한다(정규화하지 않는다).
// 원본 쪽 DB·에셋 저장소·인레이 저장소와 이 프로젝트 쪽 입력은 parity/helpers/renderCharacter.ts 가 같은 내용으로 맞춘다.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { luaTrigger } from './fixtures/luaCases'
import { trig, v2 } from './fixtures/trigger'
import { createRenderHarness } from './helpers/renderHarness'
import type { Pair, RenderHarness, RenderMode } from './helpers/renderHarness'
import { createCharacterWorld } from './helpers/renderCharacter'
import type { ArgKind, CharacterWorld, WorldSpec } from './helpers/renderCharacter'
import {
  ARG_TEXTS,
  ASSET_NAMES,
  ASSET_SRC_HTML,
  ASSET_TYPES,
  ASSET_URL,
  CLOSE_NAMES,
  INLAY_CASES,
  INLAY_SEEDS,
  MULTI_NAMES,
  ONBOARDING_TEXTS,
  REGEX_CHAR_SCRIPTS,
  REGEX_GROUP_SCRIPTS,
  REGEX_MODULE,
  REGEX_PRESET,
  REGEX_TEXTS,
  assetModule,
  baseWorld,
  fillAssets,
  multiTags,
  tag,
} from './fixtures/renderCharacters'
import type { AssetPaths } from './fixtures/renderCharacters'

const MODES: RenderMode[] = ['normal', 'back']

let h: RenderHarness
let w: CharacterWorld
let P: AssetPaths
const same = (p: Pair, label = '') => expect(p.proj, label).toBe(p.orig)

beforeAll(async () => {
  h = await createRenderHarness()
  w = await createCharacterWorld(h)
  P = await fillAssets(w.store)
})
afterAll(() => w.restore())

// 세계를 한 번 만들고 그 안에서 사례를 돌린다.
function world(label: string, spec: () => WorldSpec, body: () => void): void {
  describe(label, () => {
    beforeAll(() => w.setWorld(spec()))
    body()
  })
}

describe('준비', () => {
  it('캐릭터를 고르면 원본 $effect 가 resetAssetsCache 를 부른다', async () => {
    await w.setWorld(baseWorld(P))
    expect(w.effectRuns).toBeGreaterThanOrEqual(1)
  })

  it('원본 출력이 비어 있지 않고 기대한 모양이다(빈 문자열끼리 맞는 일을 막는다)', async () => {
    await w.setWorld(baseWorld(P))
    const img = await w.parse('앞 {{img::smile}} 뒤')
    expect(img.orig).toMatch(/<img src="data:image\/png;base64,[A-Za-z0-9+/=]+" alt="data:image\/png;base64,[A-Za-z0-9+/=]+"/)
    same(img)
    const asset = await w.parse('{{asset::clip}}')
    expect(asset.orig).toContain('<video')
    same(asset)
    const emo = await w.parse('{{emotion::happy}}')
    expect(emo.orig).toContain('<img src="data:image/png;base64,')
    same(emo)
    const src = await w.parse('{{source::char}}')
    expect(src.orig).toContain('data:image/png;base64,')
    same(src)
  })

  it('이 세계의 에셋 규칙: 같은 이름 여러 경로는 둘 이상, 모듈 에셋이 이어 붙는다', async () => {
    await w.setWorld(baseWorld(P))
    // 'smile' 은 캐릭터 에셋 1개와 모듈 에셋 1개, 'multi' 는 png 3개(mp4 하나는 확장자가 달라 빠진다)
    const seen = new Set<string>()
    for (const chatID of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
      const p = await w.parse('{{raw::multi}}', 'object', 'normal', chatID)
      same(p)
      seen.add(p.orig)
    }
    expect(seen.size).toBeGreaterThan(1)
  })
})

// 1. 에셋 문법 12종 × 이름 × 모드
world('에셋 문법 12종 × 이름(기본 설정)', () => baseWorld(P), () => {
  for (const mode of MODES) {
    for (const type of ASSET_TYPES) {
      for (const name of ASSET_NAMES) {
        it(`${mode}: ${type}::${name}`, async () => {
          same(await w.parse(tag(type, name), 'object', mode))
        })
      }
    }
  }
})

world('에셋 문법 12종 × 여러 개를 한 글에', () => baseWorld(P), () => {
  for (const mode of MODES) {
    for (const type of ASSET_TYPES) {
      it(`${mode}: ${type}`, async () => {
        same(await w.parse(multiTags(['smile', 'Smile', 'hero', 'clip', 'multi', 'unknown_xyz', 'happy'], type), 'object', mode))
      })
    }
  }
  it('섞어 쓴 문법', async () => {
    const mixed = '{{img::smile}} {{raw::hero}}\n{{video::clip}} {{audio::song}} {{bgm::song}} {{bg::smile}} {{emotion::Sad}} {{asset::multi}} {{video-img::clip}} {{source::char}} {{path::smile}} {{image::smile}}'
    for (const mode of MODES) same(await w.parse(mixed, 'object', mode))
  })
  it('여러 줄에 걸친 이름(s 플래그)', async () => {
    same(await w.parse('{{img::sm\nile}} {{img::smile}}'))
  })
  it('문법이 아닌 비슷한 글', async () => {
    same(await w.parse('{{imgs::smile}} {{img:smile}} {img::smile} {{IMG::smile}} {{img::}}'))
  })
})

// 2. 비슷한 이름(assetMaxDifference)
for (const diff of [0, 4, 10]) {
  world(`비슷한 이름: assetMaxDifference ${diff}`, () => baseWorld(P, { settings: { assetMaxDifference: diff } }), () => {
    for (const type of ['img', 'asset', 'raw', 'video', 'emotion']) {
      for (const name of CLOSE_NAMES) {
        it(`${type}::${name}`, async () => {
          same(await w.parse(tag(type, name)))
        })
      }
    }
    it('원본 출력 모양: 거리 1 인 이름은 허용 거리가 0 이면 비고 1 이상이면 그림이 된다', async () => {
      const p = await w.parse(tag('img', 'smle'))
      if (diff === 0) expect(p.orig).not.toContain('data:image')
      else expect(p.orig).toContain('data:image/png;base64,')
      same(p)
    })
  })
}

// 3. 설정: assetWidth, legacyMediaFindings, hideAllImages
for (const width of [-1, 0, 12]) {
  world(`assetWidth ${width}`, () => baseWorld(P, { settings: { assetWidth: width } }), () => {
    for (const type of ['img', 'image', 'asset', 'emotion', 'video-img', 'video', 'raw']) {
      for (const name of ['smile', 'happy', 'clip', 'multi']) {
        it(`${type}::${name}`, async () => {
          same(await w.parse(tag(type, name)))
        })
      }
    }
  })
}

for (const legacy of [true, false]) {
  world(`legacyMediaFindings ${legacy}`, () => baseWorld(P, { settings: { legacyMediaFindings: legacy } }), () => {
    for (const type of ['img', 'asset']) {
      for (const name of [...ASSET_NAMES, ...CLOSE_NAMES]) {
        it(`${type}::${name}`, async () => {
          same(await w.parse(tag(type, name)))
        })
      }
    }
  })
}

world('hideAllImages 참', () => baseWorld(P, { settings: { hideAllImages: true } }), () => {
  for (const mode of MODES) {
    for (const type of ASSET_TYPES) {
      for (const name of ['smile', 'hero', 'clip', 'song', 'happy', 'char', 'user', 'unknown_xyz']) {
        it(`${mode}: ${type}::${name}`, async () => {
          same(await w.parse(tag(type, name), 'object', mode))
        })
      }
    }
  }
  it('원본 출력 모양: 그림은 지워지고 영상은 남는다', async () => {
    const img = await w.parse(tag('img', 'smile'))
    expect(img.orig).not.toContain('data:image')
    same(img)
    const video = await w.parse(tag('video', 'clip'))
    expect(video.orig).toContain('<video')
    same(video)
  })
  it('에셋과 마크업을 섞은 글', async () => {
    same(await w.parse('<img src="https://example.com/a.png">{{img::smile}}{{video::clip}}<div style="background: url(x.png)">{{bg::smile}}</div>'))
  })
})

// 4. 같은 이름 여러 경로 × chatID
for (const chaId of [undefined, '']) {
  world(`같은 이름 여러 경로 × chatID (chaId ${chaId === undefined ? '있음' : "''"})`, () => baseWorld(P, chaId === undefined ? {} : { char: { chaId } }), () => {
    for (const chatID of [-1, 0, 3, 7, 12]) {
      for (const type of ['img', 'raw', 'asset']) {
        for (const name of MULTI_NAMES) {
          it(`chatID ${chatID}: ${type}::${name}`, async () => {
            same(await w.parse(tag(type, name), 'object', 'normal', chatID))
          })
        }
      }
      it(`chatID ${chatID}: 한 글에 여러 개(첫 번호를 같이 쓴다)`, async () => {
        same(await w.parse(multiTags(MULTI_NAMES, 'raw'), 'object', 'normal', chatID))
      })
    }
  })
}

// 5. source: 캐릭터 대표 그림, 사용자 아이콘
const SOURCE_TEXTS = ['{{source::char}}', '{{source::user}}', '{{source::CHAR}}', '{{source::User}}', '{{source::other}}', '{{source::char}} {{source::user}} {{img::smile}}', '<img src="{{source::char}}"> <img src="{{source::user}}">', '{{source::}}']
const sourceWorlds: [string, () => WorldSpec][] = [
  ['대표 그림과 사용자 아이콘이 있다', () => baseWorld(P)],
  ['둘 다 없다', () => baseWorld(P, { char: { image: undefined }, db: { userIcon: undefined } })],
  ['대표 그림이 빈 글자, 사용자 아이콘이 빈 글자', () => baseWorld(P, { char: { image: '' }, db: { userIcon: '' } })],
  ['경로에 바이트가 없다', () => baseWorld(P, { char: { image: 'assets/missing-char.png' }, db: { userIcon: 'assets/missing-user.png' } })],
  [
    '채팅에 페르소나가 묶여 있다(아이콘이 페르소나 것)',
    () =>
      baseWorld(P, {
        char: { chats: [{ message: [], note: '', name: 'Chat 1', localLore: [], bindedPersona: 'persona-x' }] },
        db: { personas: [{ id: 'persona-x', name: '페르소나', personaPrompt: '', icon: P.personaIcon }] },
      }),
  ],
  [
    '채팅에 묶인 페르소나가 DB 에 없다',
    () =>
      baseWorld(P, {
        char: { chats: [{ message: [], note: '', name: 'Chat 1', localLore: [], bindedPersona: 'persona-none' }] },
        db: { personas: [{ id: 'persona-x', name: '페르소나', personaPrompt: '', icon: P.personaIcon }] },
      }),
  ],
]
for (const [label, spec] of sourceWorlds) {
  world(`source: ${label}`, spec, () => {
    for (const mode of MODES) {
      SOURCE_TEXTS.forEach((text, i) => {
        it(`${mode}: 글 #${i} ${text.slice(0, 24)}`, async () => {
          same(await w.parse(text, 'object', mode))
        })
      })
    }
    it('source 와 다른 캐릭터 인자(simple)', async () => {
      same(await w.parse('{{source::char}} {{source::user}}', 'simple'))
    })
  })
}

// 6. 캐릭터 인자 종류
world('캐릭터 인자 종류', () => baseWorld(P, { char: { customscript: REGEX_CHAR_SCRIPTS }, group: { customscript: REGEX_GROUP_SCRIPTS } }), () => {
  const kinds: ArgKind[] = ['object', 'id', 'unknownId', 'simple', 'simpleOther', 'other', 'group', 'none']
  for (const kind of kinds) {
    for (const mode of MODES) {
      for (const [name, input] of ARG_TEXTS) {
        it(`${kind} ${mode}: ${name}`, async () => {
          same(await w.parse(input, kind, mode))
        })
      }
    }
  }
})

// 7. 정규식 스크립트(editdisplay)로 글이 바뀌는 경로와 안 바뀌는 경로
world(
  'editdisplay 정규식 스크립트(캐릭터, 프리셋, 모듈)',
  () => baseWorld(P, { char: { customscript: REGEX_CHAR_SCRIPTS }, db: { presetRegex: REGEX_PRESET }, modules: [{ id: 'mod-assets', name: '에셋·정규식 모듈', description: '', assets: [['ModAsset', P.modAsset, 'png'], ['smile', P.modSmile, 'png']], regex: REGEX_MODULE }] }),
  () => {
    for (const kind of ['object', 'id', 'simple', 'other'] as ArgKind[]) {
      for (const mode of MODES) {
        for (const [name, input] of REGEX_TEXTS) {
          it(`${kind} ${mode}: ${name}`, async () => {
            same(await w.parse(input, kind, mode))
          })
        }
      }
    }
    it('원본 출력 모양: 스크립트가 만든 태그가 에셋 그림이 되고, html 은 바뀐다', async () => {
      const a = await w.parse('핵심')
      expect(a.orig).toContain('data:image/png;base64,')
      same(a)
      const b = await w.parse('둘째 줄')
      expect(b.orig).toContain('<b>굵게</b>')
      same(b)
      const c = await w.parse('프리셋 글')
      expect(c.orig).toContain('<video')
      same(c)
      const d = await w.parse('모듈 글')
      expect(d.orig).toContain('data:image/png;base64,')
      same(d)
    })
    it('chatID 가 있는 호출', async () => {
      for (const chatID of [0, 3]) same(await w.parse('프리셋 모듈 핵심', 'object', 'normal', chatID))
    })
    it('스크립트가 만든 asset: 주소 img 를 지킨다(원본 assetSrcSanitize.test.ts)', async () => {
      for (const mode of MODES) {
        const p = await w.parse('ASSETURL', 'object', mode)
        expect(p.orig).toContain(`src="${ASSET_URL}"`)
        same(p)
      }
    })
    it('원본 assetSrcSanitize.test.ts 의 입력을 캐릭터와 함께', async () => {
      for (const kind of ['object', 'simple', 'group', 'none'] as ArgKind[]) {
        for (const mode of MODES) {
          const p = await w.parse(ASSET_SRC_HTML, kind, mode)
          expect(p.orig).toContain(`src="${ASSET_URL}"`)
          same(p)
        }
      }
    })
  },
)

world('editdisplay 정규식 스크립트: 모듈이 꺼져 있다', () => baseWorld(P, { char: { customscript: REGEX_CHAR_SCRIPTS }, enabledModules: [] }), () => {
  for (const [name, input] of REGEX_TEXTS) {
    it(name, async () => {
      same(await w.parse(input))
    })
  }
  it('모듈 에셋 이름은 찾지 못한다', async () => {
    same(await w.parse(tag('img', 'ModAsset')))
  })
})

// 8. 인레이
for (const hide of [false, true]) {
  world(`인레이 3종(hideAllImages ${hide})`, () => baseWorld(P, { settings: { hideAllImages: hide }, inlays: INLAY_SEEDS }), () => {
    for (const mode of MODES) {
      for (const [name, input] of INLAY_CASES) {
        it(`${mode}: ${name}`, async () => {
          same(await w.parse(input, 'object', mode))
        })
      }
    }
    for (const kind of ['none', 'group', 'simple', 'id'] as ArgKind[]) {
      it(`${kind}: 여러 종류 섞음`, async () => {
        same(await w.parse('{{inlay::imgOne}}\n{{inlayed::imgTwo}}\n{{inlay::vidOne}}\n{{inlayeddata::audOne}}', kind))
      })
    }
    it('원본 출력 모양', async () => {
      const p = await w.parse('{{inlay::imgOne}} {{inlay::vidOne}}')
      if (hide) expect(p.orig).not.toContain('<img')
      else expect(p.orig).toContain('blob:parity/0')
      expect(p.orig).toContain('blob:parity/')
      same(p)
    })
    it('에셋과 인레이를 같이', async () => {
      same(await w.parse('{{img::smile}} {{inlay::imgOne}} {{asset::clip}} {{inlayed::vidOne}}'))
    })
  })
}

// 9. parseOnboardingHTML
world('parseOnboardingHTML', () => baseWorld(P, { inlays: INLAY_SEEDS }), () => {
  for (const [name, input] of ONBOARDING_TEXTS) {
    it(name, async () => {
      same(await w.onboarding(input))
    })
  }
  it('인레이가 든 글', async () => {
    same(await w.onboarding('{{inlay::imgOne}} {{inlayed::imgTwo}} {{img::smile}}'))
  })
})
world('parseOnboardingHTML(hideAllImages 참)', () => baseWorld(P, { settings: { hideAllImages: true }, inlays: INLAY_SEEDS }), () => {
  for (const [name, input] of ONBOARDING_TEXTS.slice(0, 5)) {
    it(name, async () => {
      same(await w.onboarding(input))
    })
  }
  it('인레이가 든 글', async () => {
    same(await w.onboarding('{{inlay::imgOne}} {{img::smile}} {{asset::clip}}'))
  })
})

// 10. 선택 캐릭터가 바뀔 때
describe('선택 캐릭터가 바뀌면 에셋 목록을 다시 만든다', () => {
  it('세계를 바꿔도(다른 에셋의 캐릭터) 양쪽이 같다', async () => {
    await w.setWorld(baseWorld(P))
    const a = await w.parse(tag('img', 'smile'))
    same(a)
    await w.setWorld(baseWorld(P, { char: { additionalAssets: [['smile', P.hero, 'jpg']], emotionImages: [] }, enabledModules: [] }))
    const b = await w.parse(tag('img', 'smile'))
    same(b)
    expect(b.orig).not.toBe(a.orig)
  })
  it('그룹만 고른 뒤에는 이전 캐릭터의 에셋 목록이 남는다(양쪽 모두)', async () => {
    await w.setWorld(baseWorld(P))
    const g = await w.argsOf('simple')
    same(await w.parseWith(tag('img', 'smile'), g.orig, g.proj))
  })
})

// 11. Lua editDisplay 리스너(원본 runLuaEditTrigger: reference/src/ts/process/scriptings.ts:1478-1519, 글이 바뀐 뒤 에셋을 다시 푸는 경로 parser.svelte.ts:762-766)
const L1 = "listenEdit('editDisplay', function(id, value, meta) return (string.gsub(value, '사과', '배')) end)"
const L2 = "listenEdit('editDisplay', function(id, value, meta) return value .. ' {{img::smile}}' end)"
const L3 = "listenEdit('editDisplay', function(id, value, meta) return value .. '#' .. tostring(meta.index) end)"
const L4 = "listenEdit('editDisplay', function(id, value, meta) return 1 end)"
const L5 = "listenEdit('editDisplay', function(id, value, meta) error('x') end)"
const L6B = "listenEdit('editDisplay', function(id, value, meta) return value .. '(둘)' end)"
const LUA_TEXTS = ['사과 하나 사과', '사과 {{img::smile}}', '없음']
const LUA_ARGS: ArgKind[] = ['object', 'id', 'simple', 'group']

world('Lua editDisplay: L1 사과를 배로', () => baseWorld(P, { char: { triggerscript: [luaTrigger(L1)] } }), () => {
  for (const mode of MODES) {
    for (const kind of LUA_ARGS) {
      for (const text of LUA_TEXTS) {
        it(`${mode}/${kind}: ${text}`, async () => {
          same(await w.parse(text, kind, mode))
        })
      }
    }
  }
  it('원본 출력 모양: 캐릭터 객체와 id 에서 사과가 배로 바뀐다(simple·group 은 캐릭터의 트리거를 쓰지 않는다)', async () => {
    for (const kind of ['object', 'id'] as ArgKind[]) {
      const p = await w.parse('사과 하나 사과', kind)
      expect(p.orig).toContain('배 하나 배')
      expect(p.orig).not.toContain('사과')
      same(p)
    }
    const s = await w.parse('사과 하나 사과', 'simple')
    expect(s.orig).toContain('사과')
    same(s)
  })
})

world('Lua editDisplay: L2 바꾼 뒤 에셋을 다시 푼다', () => baseWorld(P, { char: { triggerscript: [luaTrigger(L2)] } }), () => {
  for (const mode of MODES) {
    for (const text of LUA_TEXTS) {
      it(`${mode}: ${text}`, async () => {
        same(await w.parse(text, 'object', mode))
      })
    }
  }
  it('원본 출력 모양: 스크립트가 덧붙인 {{img::smile}} 가 그림이 된다', async () => {
    const p = await w.parse('없음')
    expect(p.orig).toContain('<img')
    expect(p.orig).not.toContain('{{img::smile}}')
    same(p)
  })
})

world('Lua editDisplay: L3 meta.index', () => baseWorld(P, { char: { triggerscript: [luaTrigger(L3)] } }), () => {
  for (const chatID of [undefined, 2]) {
    for (const text of LUA_TEXTS) {
      it(`chatID ${chatID ?? '없음'}: ${text}`, async () => {
        same(await w.parse(text, 'object', 'normal', chatID))
      })
    }
  }
  it('원본 출력 모양: chatID 가 글에 붙는다', async () => {
    const none = await w.parse('없음', 'object', 'normal')
    const two = await w.parse('없음', 'object', 'normal', 2)
    expect(none.orig).toContain('#-1')
    expect(two.orig).toContain('#2')
    same(none)
    same(two)
  })
})

const l4Spec = () => baseWorld(P, { char: { triggerscript: [luaTrigger(L4)] } })
// baseWorld(parity/fixtures/renderCharacters.ts)는 isolateConsoleErrors 를 넘기지 않으므로 바깥에서 얹는다.
const l5Spec = (): WorldSpec => ({ ...baseWorld(P, { char: { triggerscript: [luaTrigger(L5)] } }), isolateConsoleErrors: true })
// 원본 Lua 오류 글: console.error(error) 로 나오는 한 개의 문자열(reference/src/ts/process/scriptings.ts:1185-1187)
const LUA_ERROR_TEXT = /^\[string ".*"\]:\d+: x$/

// L5 에서 parse 한 한 번에 원본 console.error 가 한 번 났고, 이 프로젝트 logger.error 가 같은 값을 받았는지 본다.
function expectOneLuaError(): void {
  expect(w.lastCall.origConsoleErrors).toHaveLength(1)
  const e = w.lastCall.origConsoleErrors[0]
  expect(e).toHaveLength(1)
  expect(typeof e[0]).toBe('string')
  expect(e[0]).toMatch(LUA_ERROR_TEXT)
  expect(w.lastCall.projLuaErrors).toEqual([[e[0]]])
}

world('Lua editDisplay: L4 문자열이 아닌 값을 돌려준다', l4Spec, () => {
  for (const text of LUA_TEXTS) {
    it(text, async () => {
      same(await w.parse(text))
    })
  }
  it('원본 출력 모양: 문자열이 아닌 반환은 무시되어 Lua 트리거가 없는 세계와 같은 출력이다', async () => {
    const l4: string[] = []
    for (const text of LUA_TEXTS) {
      const p = await w.parse(text)
      same(p)
      expect(w.lastCall.origConsoleErrors).toEqual([])
      expect(w.lastCall.projLuaErrors).toEqual([])
      l4.push(p.orig)
    }
    try {
      await w.setWorld(baseWorld(P))
      for (let i = 0; i < LUA_TEXTS.length; i++) {
        const base = await w.parse(LUA_TEXTS[i])
        expect(l4[i], LUA_TEXTS[i]).toBe(base.orig)
      }
    } finally {
      await w.setWorld(l4Spec())
    }
    expect(l4[LUA_TEXTS.indexOf('사과 하나 사과')]).toContain('사과 하나 사과')
  })
})

world('Lua editDisplay: L5 함수 안에서 error', l5Spec, () => {
  for (const text of LUA_TEXTS) {
    it(text, async () => {
      same(await w.parse(text))
      expectOneLuaError()
    })
  }
  it('원본 출력 모양: 오류가 나면 입력 그대로이고 원본 Lua 가 실제로 돌았다', async () => {
    const l5: string[] = []
    for (const text of LUA_TEXTS) {
      const p = await w.parse(text)
      same(p)
      expectOneLuaError()
      l5.push(p.orig)
    }
    try {
      await w.setWorld(baseWorld(P))
      for (let i = 0; i < LUA_TEXTS.length; i++) {
        const base = await w.parse(LUA_TEXTS[i])
        expect(l5[i], LUA_TEXTS[i]).toBe(base.orig)
      }
    } finally {
      await w.setWorld(l5Spec())
    }
    expect(l5[LUA_TEXTS.indexOf('사과 하나 사과')]).toContain('사과 하나 사과')
  })
})

world('Lua editDisplay: L6 서로 다른 Lua 트리거 둘', () => baseWorld(P, { char: { triggerscript: [luaTrigger(L1), luaTrigger(L6B)] } }), () => {
  for (const text of LUA_TEXTS) {
    it(text, async () => {
      same(await w.parse(text))
    })
  }
  it('원본 출력 모양: 둘 다 적용된다', async () => {
    const p = await w.parse('사과 하나 사과')
    expect(p.orig).toContain('배 하나 배(둘)')
    same(p)
  })
})

world('Lua editDisplay: L7 첫 효과가 triggerlua 가 아닌 트리거', () => baseWorld(P, {
  char: { triggerscript: [{ comment: '', type: 'manual', conditions: [], effect: [{ type: 'systemprompt', location: 'start', value: 'x' }, { type: 'triggerlua', code: L1 }] }] },
}), () => {
  for (const text of LUA_TEXTS) {
    it(text, async () => {
      same(await w.parse(text))
    })
  }
  it('원본 출력 모양: 건너뛰어 사과가 그대로다', async () => {
    const p = await w.parse('사과 하나 사과')
    expect(p.orig).toContain('사과 하나 사과')
    same(p)
  })
})

world('Lua editDisplay: L8 모듈 트리거', () => baseWorld(P, { modules: [assetModule(P, { trigger: [luaTrigger(L1)], lowLevelAccess: false })] }), () => {
  for (const kind of ['object', 'group'] as ArgKind[]) {
    for (const text of LUA_TEXTS) {
      it(`${kind}: ${text}`, async () => {
        same(await w.parse(text, kind))
      })
    }
  }
  it('원본 출력 모양: 모듈 트리거는 그룹에서도 돈다', async () => {
    for (const kind of ['object', 'group'] as ArgKind[]) {
      const p = await w.parse('사과 하나 사과', kind)
      expect(p.orig).toContain('배 하나 배')
      same(p)
    }
  })
})

// 12. 표시 트리거(원본 processScriptFull scripts.ts:99-121 → runTrigger 'display': triggers.ts:1058-1090, 1185-1214, 2361-2375)
const D1 = [
  v2('v2Header'),
  v2('v2GetDisplayState', { outputVar: 'd' }),
  v2('v2ConcatString', { source1: 'd', source1Type: 'var', source2: ' (표시)', source2Type: 'value', outputVar: 'd2' }),
  v2('v2SetDisplayState', { valueType: 'var', value: 'd2' }),
]
const D2 = [v2('v2Header'), v2('v2SetDisplayState', { valueType: 'value', value: '{{char}} 표시' })]
const D3 = [
  D1[0],
  D1[1],
  v2('v2ReplaceString', { source: 'd', sourceType: 'var', regex: '본문', regexType: 'value', result: '$&', resultType: 'value', replacement: '바뀜', replacementType: 'value', flags: 'g', flagsType: 'value', outputVar: 'd' }),
  D1[2],
  D1[3],
]
const DISPLAY_TEXTS = ['본문 {{img::smile}}', '본문', '']

world('표시 트리거: D1 가져와 이어 붙여 되돌린다', () => baseWorld(P, { char: { triggerscript: [trig(D1, { type: 'display' })] } }), () => {
  for (const mode of MODES) {
    for (const text of DISPLAY_TEXTS) {
      it(`${mode}: ${JSON.stringify(text)}`, async () => {
        same(await w.parse(text, 'object', mode))
      })
    }
  }
  it('원본 출력 모양: 글 뒤에 (표시)가 붙고 그림이 풀린다', async () => {
    const p = await w.parse('본문 {{img::smile}}')
    expect(p.orig).toContain('(표시)')
    expect(p.orig).toContain('<img')
    same(p)
  })
  // D6: 인자와 상관없이 선택된 캐릭터 0 의 표시 트리거를 돈다(scripts.ts:104-110)
  for (const kind of ['group', 'simple'] as ArgKind[]) {
    it(`D6 ${kind}`, async () => {
      const p = await w.parse('본문', kind)
      expect(p.orig).toContain('(표시)')
      same(p)
    })
  }
})

world('표시 트리거: D2 값 설정', () => baseWorld(P, { char: { triggerscript: [trig(D2, { type: 'display' })] } }), () => {
  for (const text of DISPLAY_TEXTS) {
    it(JSON.stringify(text), async () => {
      same(await w.parse(text))
    })
  }
  it('원본 출력 모양: 글이 {{char}} 표시 로 바뀐다', async () => {
    const p = await w.parse('본문')
    expect(p.orig).toContain('Rchar 표시')
    same(p)
  })
})

world('표시 트리거: D3 표시 모드에서 허용되지 않는 효과를 끼운다', () => baseWorld(P, { char: { triggerscript: [trig(D3, { type: 'display' })] } }), () => {
  for (const text of DISPLAY_TEXTS) {
    it(JSON.stringify(text), async () => {
      same(await w.parse(text))
    })
  }
  it('원본 출력 모양: 끼운 효과는 건너뛰어 본문이 그대로다', async () => {
    const p = await w.parse('본문')
    expect(p.orig).toContain('본문')
    expect(p.orig).not.toContain('바뀜')
    same(p)
  })
})

world('표시 트리거: D4 채팅 변수가 먼저 읽힌다', () => baseWorld(P, {
  char: {
    triggerscript: [trig(D1, { type: 'display' })],
    chats: [{ message: [], note: '', name: 'Chat 1', localLore: [], scriptstate: { $d: '저장값' } }],
  },
}), () => {
  for (const text of DISPLAY_TEXTS) {
    it(JSON.stringify(text), async () => {
      same(await w.parse(text))
    })
  }
  it('원본 출력 모양: 저장값이 쓰인다', async () => {
    const p = await w.parse('본문')
    expect(p.orig).toContain('저장값')
    same(p)
  })
})

world('표시 트리거: D5 manual 트리거는 표시 모드에서 돌지 않는다', () => baseWorld(P, { char: { triggerscript: [trig(D1, { type: 'manual' })] } }), () => {
  for (const text of DISPLAY_TEXTS) {
    it(JSON.stringify(text), async () => {
      same(await w.parse(text))
    })
  }
  it('원본 출력 모양: (표시)가 붙지 않는다', async () => {
    const p = await w.parse('본문')
    expect(p.orig).not.toContain('(표시)')
    same(p)
  })
})

world('표시 트리거: D7 트리거 뒤에 정규식이 돈다', () => baseWorld(P, {
  char: {
    triggerscript: [trig(D1, { type: 'display' })],
    customscript: [{ comment: '표시', in: '표시', out: '보임', type: 'editdisplay', flag: 'g', ableFlag: false }],
  },
}), () => {
  for (const text of DISPLAY_TEXTS) {
    it(JSON.stringify(text), async () => {
      same(await w.parse(text))
    })
  }
  it('원본 출력 모양: 트리거가 붙인 (표시)가 (보임)이 된다', async () => {
    const p = await w.parse('본문')
    expect(p.orig).toContain('(보임)')
    same(p)
  })
})

world('표시 트리거: D8 Lua L1 과 D1 을 함께', () => baseWorld(P, { char: { triggerscript: [luaTrigger(L1), trig(D1, { type: 'display' })] } }), () => {
  for (const mode of MODES) {
    for (const text of LUA_TEXTS) {
      it(`${mode}: ${text}`, async () => {
        same(await w.parse(text, 'object', mode))
      })
    }
  }
  it('원본 출력 모양: Lua 가 바꾼 글 뒤에 (표시)가 붙는다', async () => {
    const p = await w.parse('사과 하나 사과')
    expect(p.orig).toContain('배 하나 배 (표시)')
    same(p)
  })
})

// 13. 모듈 CBS(원본 cbs.ts:320-332, 1614-1643)
const MODULE_BOOK = { key: 'k', secondkey: '', insertorder: 100, comment: '모듈 항목', content: '모듈 로어북 내용', mode: 'normal', alwaysActive: true, selective: false }
const MODULE_CBS_OUT = '{{moduleenabled::ns-render}}|{{module_enabled::없는ns}}|{{moduleassetlist::ns-render}}|{{lorebook}}'
const MODULE_CBS_SCRIPT = { comment: '모듈 CBS', in: '모듈표시', out: MODULE_CBS_OUT, type: 'editdisplay', flag: 'g', ableFlag: false }
const moduleCbsWorld = (enabled: boolean) => () => baseWorld(P, {
  char: { customscript: [MODULE_CBS_SCRIPT] },
  modules: [assetModule(P, { namespace: 'ns-render', lorebook: [MODULE_BOOK] })],
  enabledModules: enabled ? ['mod-assets'] : [],
})

world('모듈 CBS: 모듈이 켜져 있다', moduleCbsWorld(true), () => {
  for (const mode of MODES) {
    it(`${mode}: 모듈표시`, async () => {
      same(await w.parse('모듈표시', 'object', mode))
    })
  }
  it('onboarding', async () => {
    same(await w.onboarding(`모듈표시 ${MODULE_CBS_OUT}`))
  })
  it('원본 출력 모양: 1|0| 과 모듈 에셋 이름이 들어 있다', async () => {
    const p = await w.parse('모듈표시')
    expect(p.orig).toContain('1|0|')
    expect(p.orig).toContain('ModAsset')
    expect(p.orig).toContain('모듈 로어북 내용')
    same(p)
  })
})

world('모듈 CBS: 모듈이 꺼져 있다', moduleCbsWorld(false), () => {
  for (const mode of MODES) {
    it(`${mode}: 모듈표시`, async () => {
      same(await w.parse('모듈표시', 'object', mode))
    })
  }
  it('onboarding', async () => {
    same(await w.onboarding(`모듈표시 ${MODULE_CBS_OUT}`))
  })
  it('원본 출력 모양: 0|0| 이고 모듈 에셋 이름이 없다', async () => {
    const p = await w.parse('모듈표시')
    expect(p.orig).toContain('0|0|')
    expect(p.orig).not.toContain('ModAsset')
    same(p)
  })
})

describe('원본이 낸 console.error', () => {
  it('바이트 없는 경로(Buffer.from(null))와 깨진 정규식에서 나는 오류 객체 뿐이다', () => {
    for (const call of w.consoleErrors) {
      expect(call[0]).toBeInstanceOf(Error)
    }
  })
  it('L5 세계의 원본 console.error 는 따로 모였다(모두 Lua 오류 문자열)', () => {
    expect(w.isolatedConsoleErrors.length).toBeGreaterThanOrEqual(LUA_TEXTS.length)
    for (const call of w.isolatedConsoleErrors) {
      expect(typeof call[0]).toBe('string')
      expect(call[0]).toMatch(LUA_ERROR_TEXT)
    }
  })
})
