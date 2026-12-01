import { describe, expect, it } from 'vitest'
import { isCharacterHasAssets } from './isCharacterHasAssets'
import type { character, groupChat } from '../../../domain/character'

const chara = (over: Record<string, unknown> = {}) => ({ type: 'character', name: 'n', emotionImages: [], ...over }) as unknown as character

describe('isCharacterHasAssets', () => {
    it('그룹 채팅은 필드가 있어도 false', () => {
        const g = { type: 'group', emotionImages: [['a', 'b']], additionalAssets: [['a', 'b', 'c']] } as unknown as groupChat
        expect(isCharacterHasAssets(g)).toBe(false)
    })

    it('에셋 필드가 모두 없거나 비어 있으면 false', () => {
        expect(isCharacterHasAssets(chara())).toBe(false)
        expect(isCharacterHasAssets(chara({ additionalAssets: [], ccAssets: [] }))).toBe(false)
        expect(isCharacterHasAssets(chara({ emotionImages: undefined }))).toBe(false)
    })

    it('additionalAssets 가 있으면 true', () => {
        expect(isCharacterHasAssets(chara({ additionalAssets: [['a', 'b', 'c']] }))).toBe(true)
    })

    it('emotionImages 가 있으면 true', () => {
        expect(isCharacterHasAssets(chara({ emotionImages: [['happy', 'assets/x.png']] }))).toBe(true)
    })

    it('ccAssets 가 있으면 true', () => {
        expect(isCharacterHasAssets(chara({ ccAssets: [{ type: 'icon', uri: 'u', name: 'n', ext: 'png' }] }))).toBe(true)
    })

    it('type 이 없는(옛) 캐릭터도 그룹이 아니면 필드로 판단한다', () => {
        expect(isCharacterHasAssets(chara({ type: undefined, additionalAssets: [['a', 'b', 'c']] }))).toBe(true)
        expect(isCharacterHasAssets(chara({ type: undefined }))).toBe(false)
    })
})
