// @vitest-environment jsdom
// 화면의 원본 교차 확인: AlertComp 를 jsdom 에서. happy-dom 은 option 의 :checked 를 지원하지 않아(확인함) svelte 의 select 바인딩(svelte/src/internal/client/dom/elements/bindings/select.js:221)이
// 바뀐 값을 읽지 못하므로 형식 목록(select)을 바꾸는 조작은 이 파일이 본다. 틀은 helpers/viewAlertCase.ts 를 happy-dom 파일과 함께 쓴다.
// viewOriginal.ts 의 style.cssText 가로채기(viewCompare.ts 규칙 9)는 happy-dom 의 결함 때문이므로 jsdom 에서는 건너뛴다.
// 복사됨 표시와 스택 번역은 happy-dom 파일에서 한다. jsdom 에는 navigator.clipboard 와 document.execCommand 가 없어(확인함) 원본이 복사됨 표시를 그리지 못하므로 이 파일에서 견주지 않는다.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanupAlert, currentMounted, prepareAlertCase, sameAlert as same } from './helpers/viewAlertCase'

beforeAll(prepareAlertCase)
afterEach(cleanupAlert)

describe('AlertComp(jsdom): 형식 목록(select)', () => {
  it('cardexport: 단추로 종류를 고른 뒤(Character Card V2, V3, RisuRealm)', async () => {
    const alert = { type: 'cardexport', msg: '', submsg: '' }
    await same({ alert, click: ['Character Card V2'] })
    await same({ alert, click: ['Character Card V3'] })
    await same({ alert, click: ['RisuRealm'] })
    await same({ alert: { ...alert, submsg: 'preset' }, click: ['Risupreset'] })
    await same({ alert: { ...alert, submsg: 'module' }, click: ['RisuM'] })
  })

  it('cardexport: 형식 select 를 charx, json, PNG 로 바꾼다', async () => {
    const alert = { type: 'cardexport', msg: '', submsg: '' }
    for (const value of ['charx', 'json', '']) {
      const r = await same({ alert, click: ['Character Card V3'], press: [{ target: (el) => el.tagName === 'SELECT', event: 'change', value }] })
      // 처음 값(charxJpeg)에서 실제로 바뀌었는지: 원본은 살아 있는 select 의 값, 이쪽은 그려진 HTML 의 selected option
      expect((currentMounted().host.querySelector('select') as HTMLSelectElement).value).toBe(value)
      const host = document.createElement('div')
      host.innerHTML = r.mine
      const chosen = host.querySelector('select option[selected]') as HTMLOptionElement | null
      expect(chosen?.getAttribute('value')).toBe(value)
    }
  })
})
