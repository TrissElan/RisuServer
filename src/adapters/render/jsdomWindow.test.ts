import { describe, it, expect } from 'vitest'
import { createJsdomWindow } from './jsdomWindow'

describe('createJsdomWindow', () => {
    it('요소를 만들고 innerHTML 을 대입하면 textContent 와 querySelectorAll 이 된다', () => {
        const win = createJsdomWindow()
        const div = win.document.createElement('div')
        div.innerHTML = '<p>a</p><p>b<span>c</span></p>'
        expect(div.textContent).toBe('abc')
        expect(div.querySelectorAll('p').length).toBe(2)
        expect(div.querySelector('span')?.textContent).toBe('c')
    })

    it('표준 모드 문서다', () => {
        const win = createJsdomWindow()
        expect((win as any).document.compatMode).toBe('CSS1Compat')
    })

    it('호출마다 서로 다른 창을 만든다', () => {
        expect(createJsdomWindow() === createJsdomWindow()).toBe(false)
    })
})
