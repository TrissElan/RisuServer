// 화면 비교 도구(helpers/viewCompare.ts)의 규칙 시험. 같다고 보는 차이는 같게, 그 밖의 차이는 차이로 나오는지 확인한다.
import { describe, expect, it } from 'vitest'
import { diffHtml, formatDiffs } from './helpers/viewCompare'

const same = (a: string, b: string) => expect(formatDiffs(diffHtml(a, b))).toBe('')
const differs = (a: string, b: string) => diffHtml(a, b)

describe('viewCompare: 같다고 보는 차이', () => {
  it('주석(svelte 빈 주석, 영역 표시)', () => {
    same('<!----><div>a</div><!---->', '<!--r:x--><div>a</div><!--/r:x-->')
  })
  it('중첩 요소(risu-el data-tag)는 그 태그의 요소로 본다', () => {
    same(
      '<div><button class="o"><button class="i" id="x">t</button></button></div>',
      '<div><button class="o"><risu-el data-tag="button" id="x" class="i">t</risu-el></button></div>',
    )
    expect(differs('<div><button><button>t</button></button></div>', '<div><button><risu-el data-tag="a">t</risu-el></button></div>').same).toBe(false)
  })
  it('속성 순서', () => {
    same('<a href="x" class="b" id="i">t</a>', '<a id="i" class="b" href="x">t</a>')
  })
  it('이 프로젝트만 다는 동작 표시 속성', () => {
    same('<button class="b">x</button>', '<button data-act="a#b" data-args="{}" data-val="self" data-key="Enter" data-prevent data-stop data-fields="key" data-client="focus" data-client-arg="x" data-act-input="a#c" class="b">x</button>')
  })
  it('svelte 해시 class, 빈 class·style, class 안의 연속 공백', () => {
    same('<div class="a  b svelte-abc123" style=""></div>', '<div class="a b"></div>')
    same('<div class="" style=""></div>', '<div></div>')
  })
  it('style 은 선언 단위로(공백, 끝 세미콜론, 줄바꿈 무시)', () => {
    same('<div style="width:1px;height : 2px"></div>', '<div style="width: 1px; height: 2px;"></div>')
    same('<div style="background: linear-gradient(0deg,\n   red 0%,\n  blue)"></div>', '<div style="background: linear-gradient(0deg, red 0%, blue);"></div>')
  })
  it('입력 요소는 속성이 아니라 현재 값으로(value, checked, selected)', () => {
    same('<input type="text" value="a"><textarea>b</textarea><input type="checkbox" checked><select><option value="1" selected>x</option></select>', '<input value="a" type="text"><textarea>b</textarea><input checked type="checkbox"><select><option selected value="1">x</option></select>')
  })
  it('select: 고른 option 이 없으면 첫 option 이 골라진 것과 같다', () => {
    same('<select><option value="a">A</option><option value="b">B</option></select>', '<select><option value="a" selected>A</option><option value="b">B</option></select>')
  })
  it('글의 공백: 연속 공백, 요소 사이 공백, 요소 안 맨 앞·맨 뒤', () => {
    same('<p> a   b </p> <p>c</p>', '<p>a b</p><p>c</p>')
  })
  it('글의 공백: 블록 요소 사이, 플렉스 안, svg 안, br 뒤, 블록 요소 한쪽, 표 안', () => {
    same('<div><p>a</p> <p>b</p></div>', '<div><p>a</p><p>b</p></div>')
    same('<div class="flex"><span>a</span> <span>b</span></div>', '<div class="flex"><span>a</span><span>b</span></div>')
    same('<svg><path d="x"></path> <path d="y"></path></svg>', '<svg><path d="x"></path><path d="y"></path></svg>')
    same('<p>a<br> b</p>', '<p>a<br>b</p>')
    same('<div><div>x</div> y</div>', '<div><div>x</div>y</div>')
    same('<div><span>a</span> <div>b</div></div>', '<div><span>a</span><div>b</div></div>')
    same('<table><tr> <td>a</td> </tr></table>', '<table><tr><td>a</td></tr></table>')
    same('<h1><span>a</span> <button class="float-right">x</button></h1>', '<h1><span>a</span><button class="float-right">x</button></h1>')
  })
})

describe('viewCompare: 화면에 보이는 글 규칙(공백)', () => {
  it('보이는 글이 같으면 같다', () => {
    same('<div><p>a</p>\n  <p>b</p></div>', '<div><p>a</p><p>b</p></div>')
    same('<p>a <b> b</b></p>', '<p>a <b>b</b></p>')
    same('<p><span>a </span></p>', '<p><span>a</span></p>')
    same('<p> <span> a</span></p>', '<p><span>a</span></p>')
    same('<div class="flex"><span> a </span></div>', '<div class="flex"><span>a</span></div>')
    same('<div class="whitespace-pre"><span class="whitespace-normal">a   b</span></div>', '<div class="whitespace-pre"><span class="whitespace-normal">a b</span></div>')
    same('<p><span>a</span> <img src="x"> <span>b</span></p>', '<p><span>a</span><img src="x"><span>b</span></p>')
    same('<ul><li>a</li>\n<li>b</li></ul>', '<ul><li>a</li><li>b</li></ul>')
    same('<p>a <span class="hidden">h</span> b</p>', '<p>a <span class="hidden">h</span>b</p>')
  })
  it('보이는 글이 다르면 다르다(인라인 경계를 넘는 공백, 안쪽과 바깥쪽)', () => {
    expect(differs('<p><b>a </b><i>b</i></p>', '<p><b>a</b><i>b</i></p>').same).toBe(false)
    expect(differs('<p>x<span> a</span></p>', '<p>x<span>a</span></p>').same).toBe(false)
    expect(differs('<p><b>a </b>b</p>', '<p><b>a</b> b</p>').same).toBe(false)
  })
  it('select 는 인라인 단추처럼 글자 취급', () => {
    expect(differs('<div><select><option>a</option></select> <span>b</span></div>', '<div><select><option>a</option></select><span>b</span></div>').same).toBe(false)
  })
  it('공백을 보존하는 곳은 한 글자도 바꾸지 않는다', () => {
    expect(differs('<pre>a  b</pre>', '<pre>a b</pre>').same).toBe(false)
    expect(differs('<pre>a\nb</pre>', '<pre>a b</pre>').same).toBe(false)
    expect(differs('<div class="whitespace-pre-wrap">a  b</div>', '<div class="whitespace-pre-wrap">a b</div>').same).toBe(false)
    expect(differs('<p>x<span class="whitespace-pre">a </span></p>', '<p>x<span class="whitespace-pre">a</span></p>').same).toBe(false)
    expect(differs('<div class="whitespace-pre-line">a  b</div>', '<div class="whitespace-pre-line">a b</div>').same).toBe(false)
    expect(differs('<div class="whitespace-break-spaces">a  b</div>', '<div class="whitespace-break-spaces">a b</div>').same).toBe(false)
  })
  it('&nbsp; 는 글자다', () => {
    expect(differs('<p>a&nbsp;b</p>', '<p>a b</p>').same).toBe(false)
    expect(differs('<p>a&nbsp; b</p>', '<p>a&nbsp;b</p>').same).toBe(false)
  })
  it('textarea 는 value 를 날것으로 견준다', () => {
    expect(differs('<textarea>a  b</textarea>', '<textarea>a b</textarea>').same).toBe(false)
  })
  it('ul 은 블록이지 공백을 그리지 않는 부모가 아니다', () => {
    expect(differs('<ul><span>a</span> <span>b</span></ul>', '<ul><span>a</span><span>b</span></ul>').same).toBe(false)
  })
})

describe('viewCompare: 그 밖의 차이는 차이다', () => {
  it('요소가 다르다', () => {
    expect(differs('<div></div>', '<span></span>').same).toBe(false)
    expect(differs('<div></div>', '<div></div><div></div>').same).toBe(false)
  })
  it('class 가 다르다(순서 포함)', () => {
    expect(differs('<div class="a b"></div>', '<div class="b a"></div>').same).toBe(false)
    expect(differs('<div class="a"></div>', '<div class="a c"></div>').same).toBe(false)
  })
  it('글이 다르다(글자, 인라인 요소 사이의 공백)', () => {
    expect(differs('<p>a</p>', '<p>b</p>').diffs[0].kind).toBe('text')
    expect(differs('<p>a <b>x</b> b</p>', '<p>a<b>x</b>b</p>').same).toBe(false)
  })
  it('글이 다르다(인라인 요소 사이의 공백만 있는 글, 접두사가 붙은 class 는 플렉스가 아니다, 단추는 인라인)', () => {
    expect(differs('<p><b>a</b> <i>b</i></p>', '<p><b>a</b><i>b</i></p>').same).toBe(false)
    expect(differs('<span>a</span> <span>b</span>', '<span>a</span><span>b</span>').same).toBe(false)
    expect(differs('<div class="md:flex"><span>a</span> <span>b</span></div>', '<div class="md:flex"><span>a</span><span>b</span></div>').same).toBe(false)
    expect(differs('<div><button>a</button> <button>b</button></div>', '<div><button>a</button><button>b</button></div>').same).toBe(false)
    expect(differs('<div><span>a</span> <i class="float-right">x</i> <span>b</span></div>', '<div><span>a</span><i class="float-right">x</i><span>b</span></div>').same).toBe(false)
  })
  it('style 값과 순서가 다르다', () => {
    expect(differs('<div style="a: 1; b: 2"></div>', '<div style="b: 2; a: 1"></div>').same).toBe(false)
    expect(differs('<div style="width: 1px"></div>', '<div style="width: 2px"></div>').same).toBe(false)
  })
  it('속성 값이 다르거나 한쪽에만 있다', () => {
    expect(differs('<a href="x"></a>', '<a href="y"></a>').diffs[0].path).toContain('@href')
    expect(differs('<a href="x"></a>', '<a></a>').diffs[0].original).toBe('"x"')
    expect(differs('<a></a>', '<a title="t"></a>').diffs[0].mine).toBe('"t"')
  })
  it('입력 값이 다르다', () => {
    expect(differs('<input value="a">', '<input value="b">').diffs[0].kind).toBe('property')
    expect(differs('<input type="checkbox" checked>', '<input type="checkbox">').same).toBe(false)
  })
  it('select: 고른 option 이 다르다', () => {
    expect(differs('<select><option value="a" selected>A</option><option value="b">B</option></select>', '<select><option value="a">A</option><option value="b" selected>B</option></select>').same).toBe(false)
  })
  it('data-act 말고 다른 data- 속성은 차이다', () => {
    expect(differs('<div></div>', '<div data-foo="1"></div>').same).toBe(false)
  })
  it('차이는 경로와 양쪽 값으로 알려 준다', () => {
    const r = differs('<div><p class="a">x</p></div>', '<div><p class="b">x</p></div>')
    expect(r.diffs).toEqual([{ path: 'root > div[0] > p[0]@class', kind: 'attribute', original: '"a"', mine: '"b"' }])
  })
})
