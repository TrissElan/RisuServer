import { describe, it, expect } from 'vitest'
import type { HtmlDomWindow } from '../../ports/htmlDom'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import {
    findAllOriginalRangesFromText as findText,
    findAllOriginalRangesFromHtml,
    replaceRange,
    EDITABLE_BLOCK_SELECTORS,
} from './partialEdit'

// 원본에는 테스트가 없다. 기대값은 원본 reference/src/ts/parser/partialEdit.ts 를 손으로 따라가 구했다(사례마다 근거 줄을 적었다).
// 퍼지·bigram 사례의 "다른 위치 후보가 없다"는 판단은 '평문에 없는 글자(Z, 줄바꿈)가 창 안에 5개 이상이면 편집 거리가 5 이상'이라는 하한으로 손으로 따졌다.
// 확신이 낮은 곳은 R3 의 원본 교차 확인이 같은 입력으로 다시 확인한다.

const win: HtmlDomWindow = createJsdomWindow()

function brief(r: { start: number; end: number; method: string }[]) {
    return r.map((x) => [x.start, x.end, x.method])
}

describe('findAllOriginalRangesFromText: 빈 입력과 exact (346, 383-402)', () => {
    it('빈 plainText 는 [] (346)', () => {
        expect(findText('abc', '')).toEqual([])
    })

    it('exact 가 줄마다 하나씩 나오고 문맥이 붙는다 (383-390, 651-722)', () => {
        // mdN 은 그대로. idx 0 -> [0,3), searchPos 3, idx 4 -> [4,7). 줄 번호 1, 2.
        // 첫째: before '' / after: 3 의 '\n' 은 빈 줄, 7(끝)에서 'abc' 한 줄 -> 'abc'.
        // 둘째: before: i=3 빈 줄, i=0 에서 'abc' -> 'abc'. after: 끝에서 빈 줄 -> ''.
        expect(findText('abc\nabc', 'abc')).toEqual([
            { start: 0, end: 3, method: 'exact', confidence: 1, lineNumber: 1, contextBefore: '', contextAfter: 'abc' },
            { start: 4, end: 7, method: 'exact', confidence: 1, lineNumber: 2, contextBefore: 'abc', contextAfter: '' },
        ])
    })

    it('같은 줄의 중복은 앞의 것 하나만 남는다 (368-378, 394-401)', () => {
        const r = findText('ab ab', 'ab')
        expect(brief(r)).toEqual([[0, 2, 'exact']])
    })

    it('maxResults 로 개수를 자른다 (384, 401)', () => {
        const md = 'ab\nab\nab'
        expect(findText(md, 'ab').map((x) => x.start)).toEqual([0, 3, 6])
        expect(findText(md, 'ab', { maxResults: 2 }).map((x) => x.start)).toEqual([0, 3])
    })
})

describe('ruby 위치 대응 (73-118, 원본 69-71 주석)', () => {
    it('{{ruby::漢字::かんじ}} 를 A(B) 로 보고 원래 위치로 되돌린다', () => {
        // md 'Hello {{ruby::漢字::かんじ}} world': matchStart 6, baseStart 14, matchEnd 23.
        // 위치표: 漢->6, 字->15, '('->16, か ん じ->18 19 20, ')'->22. mdN 의 7..: '漢字(かんじ)' idx 6-12.
        // start=mdMap[6]=6, end=mdMap[12]+1=23.
        const md = 'Hello {{ruby::漢字::かんじ}} world'
        const r = findText(md, '漢字(かんじ)')
        expect(r).toEqual([
            { start: 6, end: 23, method: 'exact', confidence: 1, lineNumber: 1, contextBefore: 'Hello', contextAfter: 'world' },
        ])
        expect(md.slice(6, 23)).toBe('{{ruby::漢字::かんじ}}')
    })

    it('평문 쪽에 CBS 가 있어도 같은 식으로 풀린다 (349)', () => {
        expect(brief(findText('x {{ruby::漢字::かんじ}}', '{{ruby::漢字::かんじ}}'))).toEqual([[2, 19, 'exact']])
    })
})

describe('정규화 (124-205)', () => {
    it('CRLF 는 \\n 하나, 위치는 \\r 의 것 (143-149)', () => {
        // mdN 'a\nb', map [0,1,3]. 끝 = 3+1.
        expect(brief(findText('a\r\nb', 'a\nb'))).toEqual([[0, 4, 'exact']])
    })

    it('단독 \\r 도 \\n 하나 (147)', () => {
        // map [0,1,2]
        expect(brief(findText('a\rb', 'a\nb'))).toEqual([[0, 3, 'exact']])
    })

    it('평문의 CRLF 도 같은 식으로 줄여 비교한다 (349)', () => {
        expect(brief(findText('a\nb', 'a\r\nb'))).toEqual([[0, 3, 'exact']])
    })

    it('\\u200B-\\u200D 와 \\uFEFF 는 지운다 (151-154)', () => {
        // 'a<U+200B>b' mdN 'ab' map [0,2] -> 끝 2+1.
        expect(brief(findText('a\u{200B}b', 'ab'))).toEqual([[0, 3, 'exact']])
        expect(brief(findText('a\u{200C}b\u{200D}', 'ab'))).toEqual([[0, 3, 'exact']])
        // '<U+FEFF>ab' map [1,2] -> 시작 1, 끝 3
        expect(brief(findText('\u{FEFF}ab', 'ab'))).toEqual([[1, 3, 'exact']])
    })

    it('NBSP 는 공백 (156-161)', () => {
        expect(brief(findText('a\u{00A0}b', 'a b'))).toEqual([[0, 3, 'exact']])
    })

    it('‘ ’ “ ” – — \\u3000 을 바꾼다 (130-138, 163-168)', () => {
        // md 15 글자, 바꾼 뒤 글자 수가 같다(1:1).
        const md = '‘x’ “y” a–b—c\u{3000}d'
        const plain = `'x' "y" a-b-c d`
        expect(md.length).toBe(15)
        expect(brief(findText(md, plain))).toEqual([[0, 15, 'exact']])
    })

    it('… 는 점 세 개, 위치는 basePos, basePos, basePos+1 (170-176)', () => {
        // 'a…b' mdN 'a...b' map [0,1,1,2,2]. 'a...b' -> 끝 mdMap[4]+1=3.
        expect(brief(findText('a…b', 'a...b'))).toEqual([[0, 3, 'exact']])
        // '...' 만: idx 1, start=mdMap[1]=1, end=mdMap[3]+1=3
        expect(brief(findText('a…b', '…'))).toEqual([[1, 3, 'exact']])
    })

    it('공백과 탭의 연속은 공백 하나로 (178-188)', () => {
        // 'a  \t b' 의 공백들(1,2,3,4) 중 첫 번째(1)만 남고 b 는 5. map [0,1,5] -> 끝 6.
        expect(brief(findText('a  \t b', 'a b'))).toEqual([[0, 6, 'exact']])
    })

    it('앞뒤 공백은 지운다 (195-202)', () => {
        // '  a b  ' mdN 'a b' map [2,3,4] -> [2,5)
        expect(brief(findText('  a b  ', 'a b'))).toEqual([[2, 5, 'exact']])
        expect(brief(findText('a b', '  a b  '))).toEqual([[0, 3, 'exact']])
    })
})

describe('anchor (405-437)', () => {
    const x = 'x'.repeat(24)
    const y = 'y'.repeat(24)
    const head = 'HEADHEADHEAD'
    const tail = 'TAILTAILTAIL'

    it('앞뒤 12 글자가 맞으면 신뢰도 0.7+(2N/길이)*0.25 (405-417)', () => {
        // 평문 50 글자, N=max(8,min(12,16))=12, 50>=24. 앞 12 은 0, 뒤 12 는 38. matchedLen 24 -> 0.7+24/50*0.25=0.82.
        // mapBack(0, 38+12=50): 시작 0, 끝 mdMap[49]+1=50.
        const md = `${head}-${x}-${tail}`
        const plain = `${head}-${y}-${tail}`
        expect(md.length).toBe(50)
        const r = findText(md, plain)
        expect(r).toHaveLength(1)
        expect(r[0].start).toBe(0)
        expect(r[0].end).toBe(50)
        expect(r[0].method).toBe('anchor')
        expect(r[0].confidence).toBeCloseTo(0.82, 10)
        expect(r[0].lineNumber).toBe(1)
    })

    it('신뢰도 상한은 0.95 (415)', () => {
        // 평문 16 글자: N=max(8,min(12,5))=8, 16>=16. 앞 8 은 0, 뒤 8 은 10. 0.7+16/16*0.25=0.95. 끝 10+8=18.
        const r = findText('ABCDEFGH__ijklmnop', 'ABCDEFGHijklmnop')
        expect(brief(r)).toEqual([[0, 18, 'anchor']])
        expect(r[0].confidence).toBeCloseTo(0.95, 10)
    })

    it('minConfidence 보다 낮은 anchor 는 버리고, 퍼지·bigram 도 못 찾으면 [] (416)', () => {
        // anchor 0.82 < 0.9 로 버림. 퍼지: 평문 50, 창 하나뿐, 편집거리 25 > threshold 7. bigram: 점수 약 0.5019 < 0.9.
        const md = `${head}-${x}-${tail}`
        const plain = `${head}-${y}-${tail}`
        expect(findText(md, plain, { minConfidence: 0.9 })).toEqual([])
    })
})

describe('fuzzy (439-532)', () => {
    // 'ZZZZZZZ\n ' (9) + 'quick brown fox' (15) + 'ZZZ\nZZZZ' (8) = 32 글자. 대상은 9..24.
    // 평문 'quick brown fax' 15 글자: anchor 는 N=8 이고 15<16 이라 건너뜀. step=max(1,min(8,0))=1, threshold=max(5,2)=5.
    // 대상 위치 9 의 거리 1 -> 신뢰도 0.8. 위치 9 에서 4.5 미만인 다른 후보는 겹침으로 빠지고, 그 밖은 거리가 4 이상이라 신뢰도 0.3 미만으로 빠진다.
    const md = 'ZZZZZZZ\n quick brown foxZZZ\nZZZZ'
    const plain = 'quick brown fax'

    it('기본: 위치 9, 끝 24, 신뢰도 0.8, 문맥 (440-520)', () => {
        // 줄 번호: 9 앞의 \\n 이 7 에 하나 -> 2. before: i=7 에서 'ZZZZZZZ' -> 'ZZZZZZZ'. after: i=27 에서 'ZZZ'.
        const r = findText(md, plain)
        expect(r).toHaveLength(1)
        expect(r[0]).toMatchObject({ start: 9, end: 24, method: 'fuzzy', lineNumber: 2, contextBefore: 'ZZZZZZZ', contextAfter: 'ZZZ' })
        expect(r[0].confidence).toBeCloseTo(0.8, 10)
    })

    it('extendToEOL: 줄 끝(27)까지 (492-495, 511)', () => {
        expect(brief(findText(md, plain, { extendToEOL: true }))).toEqual([[9, 27, 'fuzzy+eol']])
    })

    it('extendMax 가 줄 끝보다 가까우면 그 값까지 (494-495)', () => {
        // hardCapEnd=min(32, 24+2)=26, nl=27 -> 26
        expect(brief(findText(md, plain, { extendToEOL: true, extendMax: 2 }))).toEqual([[9, 26, 'fuzzy+eol']])
    })

    it('snapStartToPrevEOL: 앞 줄바꿈 뒤로 시작을 당기고 공백은 건너뜀 (497-509)', () => {
        // scanStart=5, local='ZZ\n ' lastIndexOf('\n')=2, s=8, 공백 하나 건너뛰어 9. 9<27 이라 nStart=9.
        expect(brief(findText(md, plain, { extendToEOL: true, snapStartToPrevEOL: true }))).toEqual([[9, 27, 'fuzzy+eol+snap']])
    })

    it('snapTrimSpaces=false 면 공백을 건너뛰지 않는다 (503-505)', () => {
        expect(
            brief(findText(md, plain, { extendToEOL: true, snapStartToPrevEOL: true, snapTrimSpaces: false }))
        ).toEqual([[8, 27, 'fuzzy+eol+snap']])
    })

    it('extendToEOL 없이 snapStartToPrevEOL 만 주면 무시된다 (492, 497)', () => {
        expect(brief(findText(md, plain, { snapStartToPrevEOL: true }))).toEqual([[9, 24, 'fuzzy']])
    })
})

describe('bigram (535-609)', () => {
    // md 와 평문은 같은 길이 50. 앞 부분의 D 가 md 에서는 E. 앞 12 글자가 md 에 없어 anchor 못 찾음. 퍼지는 편집거리 25 > 7.
    // bigram: prefix 11, suffix 13 -> 24/50=0.48. 겹친 bigram: HE3 EA3 AD2 DH2 + (-T)1 + 꼬리 11 = 22, 합 49+49 -> dice=44/98.
    // 점수 0.4*0.48+0.6*44/98=0.4613877...
    const x = 'x'.repeat(24)
    const y = 'y'.repeat(24)
    const md = `HEADHEADHEAE-${x}-TAILTAILTAIL`
    const plain = `HEADHEADHEAD-${y}-TAILTAILTAIL`

    it('퍼지가 실패하면 bigram 으로 찾는다 (535-609)', () => {
        expect(md.length).toBe(50)
        const r = findText(md, plain)
        expect(brief(r)).toEqual([[0, 50, 'bigram']])
        expect(r[0].confidence).toBeCloseTo(0.4613877, 5)
    })

    it('조건 plN.length > FUZZY_MAX || plN.length <= BIGRAM_MAX 의 원본 그대로: FUZZY_MAX 보다 길면 BIGRAM_MAX 와 상관없이 실행 (535)', () => {
        const r = findText(md, plain, { fuzzyMaxLen: 20, bigramMaxLen: 10 })
        expect(brief(r)).toEqual([[0, 50, 'bigram']])
    })

    it('FUZZY_MAX 이하이고 BIGRAM_MAX 보다 길면 bigram 은 건너뛴다 (535)', () => {
        expect(findText(md, plain, { fuzzyMaxLen: 500, bigramMaxLen: 10 })).toEqual([])
    })

    it('bigramThreshold 를 올리면 점수 0.46 이 걸러진다 (542)', () => {
        expect(findText(md, plain, { bigramThreshold: 0.5 })).toEqual([])
    })

    it('minConfidence 로 걸러진다 (573)', () => {
        expect(findText(md, plain, { minConfidence: 0.5 })).toEqual([])
    })
})

describe('문맥 (651-722)', () => {
    it('contextMaxChars 를 넘으면 앞은 ...뒤쪽, 뒤는 앞쪽...으로 자른다 (687-690, 716-719)', () => {
        const md = '0123456789\nXYZ\nabcdefghij'
        const r = findText(md, 'XYZ', { contextMaxChars: 4 })
        expect(r[0].contextBefore).toBe('...6789')
        expect(r[0].contextAfter).toBe('abcd...')
    })

    it('contextLines 2: 빈 줄은 세지 않고 지나간다 (659-714)', () => {
        // md 20 글자, TARGET 은 [7,13). 앞: l2 가 1번째 내용 줄, l1 이 2번째 -> slice(0,7).trim()='l1\n\nl2'.
        // 뒤: m1 이 1번째, m2 가 2번째 -> slice(13,20).trim()='m1\n\nm2'. 줄 번호는 \n 이 2,3,6 에 있어 4.
        const md = 'l1\n\nl2\nTARGET\nm1\n\nm2'
        const r = findText(md, 'TARGET', { contextLines: 2 })
        expect(r).toHaveLength(1)
        expect(r[0]).toMatchObject({ start: 7, end: 13, lineNumber: 4, contextBefore: 'l1\n\nl2', contextAfter: 'm1\n\nm2' })
    })

    it('contextLines 기본 1 이면 가장 가까운 내용 줄 하나 (333)', () => {
        const md = 'l1\n\nl2\nTARGET\nm1\n\nm2'
        const r = findText(md, 'TARGET')
        expect(r[0]).toMatchObject({ lineNumber: 4, contextBefore: 'l2', contextAfter: 'm1' })
    })
})

describe('replaceRange (635-637)', () => {
    it('범위를 새 글로 바꾼다', () => {
        expect(replaceRange('hello world', { start: 6, end: 11, method: 'exact', confidence: 1 }, 'there')).toBe('hello there')
    })

    it('빈 범위는 끼워 넣기', () => {
        expect(replaceRange('ab', { start: 1, end: 1, method: 'exact', confidence: 1 }, 'X')).toBe('aXb')
    })
})

describe('findAllOriginalRangesFromHtml (625-633, 37-62)', () => {
    it('ruby 를 base(rt) 로 바꿔 찾는다 (53-59)', () => {
        // 평문 'a漢字(かんじ)b' 9 글자. md 도 같아서 [0,9).
        const r = findAllOriginalRangesFromHtml(win, 'a漢字(かんじ)b', '<p>a<ruby>漢字<rt>かんじ</rt></ruby>b</p>')
        expect(brief(r)).toEqual([[0, 9, 'exact']])
    })

    it('rp 는 지우고 rt 만 괄호로 (55-57)', () => {
        const r = findAllOriginalRangesFromHtml(win, '漢字(かんじ)', '<ruby>漢字<rp>(</rp><rt>かんじ</rt><rp>)</rp></ruby>')
        expect(brief(r)).toEqual([[0, 7, 'exact']])
    })

    it('md 의 CBS ruby 와 HTML 의 ruby 가 같은 평문이 된다', () => {
        // md '{{ruby::漢字::かんじ}}' 위치표 [0,9,10,12,13,14,16], 평문 7 글자 -> [0, 16+1)
        const r = findAllOriginalRangesFromHtml(win, '{{ruby::漢字::かんじ}}', '<ruby>漢字<rt>かんじ</rt></ruby>')
        expect(brief(r)).toEqual([[0, 17, 'exact']])
    })

    it('빈 HTML 과 글이 없는 HTML 은 [] (630-631)', () => {
        expect(findAllOriginalRangesFromHtml(win, 'abc', '')).toEqual([])
        expect(findAllOriginalRangesFromHtml(win, 'abc', '<p></p>')).toEqual([])
    })

    it('요소 모양의 값은 outerHTML 을 먼저, 없으면 innerHTML 을 본다 (41-47)', () => {
        expect(brief(findAllOriginalRangesFromHtml(win, 'ax', { outerHTML: '<b>x</b>' }))).toEqual([[1, 2, 'exact']])
        expect(brief(findAllOriginalRangesFromHtml(win, 'ax', { innerHTML: '<i>x</i>' }))).toEqual([[1, 2, 'exact']])
        expect(brief(findAllOriginalRangesFromHtml(win, 'q zzz', { outerHTML: '<b>q</b>', innerHTML: 'zzz' }))).toEqual([[0, 1, 'exact']])
        expect(findAllOriginalRangesFromHtml(win, 'abc', {})).toEqual([])
    })

    it('opts 를 findAllOriginalRangesFromText 로 넘긴다 (632)', () => {
        const r = findAllOriginalRangesFromHtml(win, 'ab\nab\nab', 'ab', { maxResults: 2 })
        expect(r.map((x) => x.start)).toEqual([0, 3])
    })
})

describe('EDITABLE_BLOCK_SELECTORS (724-732)', () => {
    it('값과 순서가 원본과 같다', () => {
        expect([...EDITABLE_BLOCK_SELECTORS]).toEqual([
            'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
            'p',
            'span',
            'ul', 'ol',
            'blockquote',
            'pre',
            'div',
        ])
    })
})
