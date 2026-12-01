import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { getNodetextToSentence } from './nodeText'

describe('getNodetextToSentence', () => {
    // 기대값은 원본 분기(reference/src/ts/util.ts:595-627)에서 구했다.
    it('br 은 줄바꿈, del 은 ~, strong/b 는 **, em/i 는 * 로 바꾼다', () => {
        const div = createJsdomWindow().document.createElement('div')
        div.innerHTML = 'Hello<br>World<del>Deleted</del><strong>S</strong><b>B</b><em>E</em><i>I</i>'
        expect(getNodetextToSentence(div)).toBe('Hello\nWorld~Deleted~**S****B***E**I*')
    })

    it('style 이 있는 요소는 마크다운 기호 없이 안의 글만 쓴다', () => {
        const div = createJsdomWindow().document.createElement('div')
        div.innerHTML = '<b style="color:red">x</b>'
        expect(getNodetextToSentence(div)).toBe('x')
    })
})
