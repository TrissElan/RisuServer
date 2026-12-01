import { describe, expect, it } from 'vitest'
import type { character, groupChat } from './character'
import { getCharacterIndexObject } from './characterIndex'
import { createSimpleCharacter } from './createSimpleCharacter'
import { applyHypaV3AlwaysToggle } from './alwaysToggleSupaMemory'
import { defaultEmotion, getCustomBackground, getEmotion, type EmotionImageDeps } from './emotionImages'

// 기대값은 원본 reference/src/ts/util.ts:232-360, 268-277 과 reference/src/ts/stores.svelte.ts:84-101,190-198 을 따라 손으로 구했다.

function ch(chaId: string, extra: Record<string, unknown> = {}): character {
    return { type: 'character', chaId, name: chaId, viewScreen: 'emotion', emotionImages: [], customscript: [], triggerscript: [], ...extra } as unknown as character
}
function group(characters: string[], viewScreen: string): groupChat {
    return { type: 'group', characters, viewScreen } as unknown as groupChat
}

function deps(list: character[]): EmotionImageDeps & { calls: [string, string][] } {
    const calls: [string, string][] = []
    return {
        calls,
        findCharacterbyId: (id) => list.find(c => c.chaId === id) ?? ch('?', { name: 'Unknown Character', viewScreen: 'none' }),
        getCharImage: async (loc, type) => {
            calls.push([loc, type])
            return loc ? `url(${loc}|${type})` : ''
        },
    }
}

describe('defaultEmotion', () => {
    it('neutral 의 그림을 돌려주고 없으면 빈 문자열', () => {
        expect(defaultEmotion([['happy', 'h.png'], ['neutral', 'n.png']])).toBe('n.png')
        expect(defaultEmotion([['happy', 'h.png']])).toBe('')
        expect(defaultEmotion(undefined as unknown as [string, string][])).toBe('')
    })
})

describe('getEmotion', () => {
    it('선택된 캐릭터가 없으면 빈 목록', async () => {
        expect(await getEmotion([], 0, {}, 'plain', deps([]))).toEqual([])
        expect(await getEmotion([ch('a')], -1, {}, 'plain', deps([]))).toEqual([])
    })
    it('감정 캐릭터는 마지막 감정의 그림, 없으면 neutral 그림을 쓴다', async () => {
        const a = ch('a', { emotionImages: [['neutral', 'n.png']] })
        const d = deps([a])
        expect(await getEmotion([a], 0, {}, 'contain', d)).toEqual(['normal', 'url(n.png|contain)'])
        const d2 = deps([a])
        expect(await getEmotion([a], 0, { a: [['x', 'e1.png', 1], ['y', 'e2.png', 2]] }, 'css', d2))
            .toEqual(['normal', 'url(e2.png|css)'])
        expect(d2.calls).toEqual([['e2.png', 'css']])
    })
    it('그림 주소가 2자 이하면 넣지 않는다', async () => {
        const a = ch('a', { emotionImages: [] })
        expect(await getEmotion([a], 0, {}, 'plain', deps([a]))).toEqual(['normal'])
        const b = ch('b')
        const d = deps([b])
        d.getCharImage = async () => 'ab'
        expect(await getEmotion([b], 0, {}, 'plain', d)).toEqual(['normal'])
    })
    it('imggen 은 생성한 그림이 없으면 캐릭터 그림(plain), 있으면 마지막 값을 그대로 쓴다', async () => {
        const a = ch('a', { viewScreen: 'imggen', image: 'face.png' })
        const d = deps([a])
        expect(await getEmotion([a], 0, {}, 'css', d)).toEqual(['normal', 'url(face.png|plain)'])
        expect(await getEmotion([a], 0, { a: [['', 'gen.png', 3]] }, 'css', d)).toEqual(['normal', 'gen.png'])
    })
    it('imggen 에 그림이 없으면 빈 문자열로 불러 그 결과를 넣는다', async () => {
        const a = ch('a', { viewScreen: 'imggen' })
        const d = deps([a])
        expect(await getEmotion([a], 0, {}, 'plain', d)).toEqual(['normal', ''])
        expect(d.calls).toEqual([['', 'plain']])
    })
    it('감정도 imggen 도 아닌 캐릭터는 아무것도 넣지 않는다', async () => {
        const a = ch('a', { viewScreen: 'none' })
        expect(await getEmotion([a], 0, {}, 'plain', deps([a]))).toEqual(['normal'])
    })
    it('그룹이 비어 있으면 빈 목록', async () => {
        expect(await getEmotion([group([], 'multiple')], 0, {}, 'plain', deps([]))).toEqual([])
    })
    it('그룹 multiple 은 모든 멤버, emp 는 맨 앞이 emp', async () => {
        const a = ch('a', { emotionImages: [['neutral', 'a.png']] })
        const b = ch('b', { emotionImages: [['neutral', 'b.png']] })
        expect(await getEmotion([group(['a', 'b'], 'multiple')], 0, {}, 'plain', deps([a, b])))
            .toEqual(['normal', 'url(a.png|plain)', 'url(b.png|plain)'])
        expect(await getEmotion([group(['a', 'b'], 'emp')], 0, {}, 'plain', deps([a, b])))
            .toEqual(['emp', 'url(a.png|plain)', 'url(b.png|plain)'])
    })
    it('그룹 single 은 가장 최근 감정을 낸 멤버 하나, 아무도 없으면 첫 멤버', async () => {
        const a = ch('a', { emotionImages: [['neutral', 'a.png']] })
        const b = ch('b', { emotionImages: [['neutral', 'b.png']] })
        const g = group(['a', 'b'], 'single')
        expect(await getEmotion([g], 0, { a: [['x', 'a1.png', 5]], b: [['x', 'b1.png', 9]] }, 'plain', deps([a, b])))
            .toEqual(['normal', 'url(b1.png|plain)'])
        expect(await getEmotion([g], 0, {}, 'plain', deps([a, b]))).toEqual(['normal', 'url(a.png|plain)'])
        // 시각이 0 이하이면 새 값으로 치지 않는다
        expect(await getEmotion([g], 0, { b: [['x', 'b1.png', 0]] }, 'plain', deps([a, b]))).toEqual(['normal', 'url(a.png|plain)'])
    })
    it('그룹의 viewScreen 이 모르는 값이면 멤버를 고르지 않는다', async () => {
        expect(await getEmotion([group(['a'], 'none')], 0, {}, 'plain', deps([ch('a')]))).toEqual(['normal'])
    })
})

describe('getCustomBackground', () => {
    it('2자 미만이면 빈 문자열', async () => {
        expect(await getCustomBackground('', async () => 'x')).toBe('')
        expect(await getCustomBackground('a', async () => 'x')).toBe('')
    })
    it('그림 주소로 배경 스타일을 만든다', async () => {
        const seen: string[][] = []
        const r = await getCustomBackground('bg.png', async (loc, type) => { seen.push([loc, type]); return '/img/bg' })
        expect(r).toBe('background: url("/img/bg"); background-size: cover;')
        expect(seen).toEqual([['bg.png', 'plain']])
    })
})

describe('getCharacterIndexObject', () => {
    it('id 마다 번호, 같은 id 는 뒤의 번호', () => {
        expect(getCharacterIndexObject({ characters: [ch('a'), ch('b'), ch('a')] })).toEqual({ a: 2, b: 1 })
        expect(getCharacterIndexObject({ characters: [] })).toEqual({})
    })
})

describe('createSimpleCharacter', () => {
    it('캐릭터에서 필요한 값만 뽑는다', () => {
        const c = ch('a', { additionalAssets: [['n', 'u', 'png']], virtualscript: 'v', emotionImages: [['neutral', 'n']], image: 'ignored' })
        expect(createSimpleCharacter(c)).toEqual({
            type: 'simple',
            customscript: c.customscript,
            chaId: 'a',
            additionalAssets: [['n', 'u', 'png']],
            virtualscript: 'v',
            emotionImages: [['neutral', 'n']],
            triggerscript: c.triggerscript,
        })
    })
    it('없거나 그룹이면 null', () => {
        expect(createSimpleCharacter(null)).toBeNull()
        expect(createSimpleCharacter(undefined)).toBeNull()
        expect(createSimpleCharacter(group([], 'none'))).toBeNull()
    })
})

describe('applyHypaV3AlwaysToggle', () => {
    function db(over: Record<string, unknown> = {}) {
        return {
            characters: [ch('a')],
            hypaV3: true,
            hypaV3PresetId: 0,
            hypaV3Presets: [{ name: 'p', settings: { alwaysToggleOn: true } }],
            ...over,
        } as unknown as Parameters<typeof applyHypaV3AlwaysToggle>[0] & { characters: character[] }
    }
    it('조건이 맞으면 supaMemory 를 참으로 한다', () => {
        const d = db()
        expect(applyHypaV3AlwaysToggle(d, 0)).toBe(true)
        expect(d.characters[0].supaMemory).toBe(true)
    })
    it('캐릭터가 없거나 HypaV3 가 꺼져 있거나 프리셋이 항상 켜기가 아니면 바꾸지 않는다', () => {
        expect(applyHypaV3AlwaysToggle(db(), 3)).toBe(false)
        expect(applyHypaV3AlwaysToggle(db(), -1)).toBe(false)
        const off = db({ hypaV3: false })
        expect(applyHypaV3AlwaysToggle(off, 0)).toBe(false)
        expect(off.characters[0].supaMemory).toBeUndefined()
        expect(applyHypaV3AlwaysToggle(db({ hypaV3Presets: [{ name: 'p', settings: { alwaysToggleOn: false } }] }), 0)).toBe(false)
        expect(applyHypaV3AlwaysToggle(db({ hypaV3PresetId: 5 }), 0)).toBe(false)
        expect(applyHypaV3AlwaysToggle(null, 0)).toBe(false)
    })
})
