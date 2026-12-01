// 본문 렌더 교차 확인의 입력 집합. 글 내용은 직접 지은 것만 쓴다.
// 원본 근거: reference/src/ts/parser/partialEdit.ts (사례 입력은 src/engine/render/partialEdit.test.ts 의 입력과 같은 모양)

export type TextCase = { name: string; md: string; plain: string; opts?: Record<string, unknown> }
export type HtmlCase = { name: string; md: string; html: string | { outerHTML?: string; innerHTML?: string }; opts?: Record<string, unknown> }

const x = 'x'.repeat(24)
const y = 'y'.repeat(24)
const fuzzyMd = 'ZZZZZZZ\n quick brown foxZZZ\nZZZZ'
const fuzzyPlain = 'quick brown fax'
const anchorMd = `HEADHEADHEAD-${x}-TAILTAILTAIL`
const anchorPlain = `HEADHEADHEAD-${y}-TAILTAILTAIL`
const bigramMd = `HEADHEADHEAE-${x}-TAILTAILTAIL`
const bigramPlain = `HEADHEADHEAD-${y}-TAILTAILTAIL`
const ctxMd = 'l1\n\nl2\nTARGET\nm1\n\nm2'

export const TEXT_CASES: TextCase[] = [
  { name: '빈 평문', md: 'abc', plain: '' },
  { name: 'exact 두 줄', md: 'abc\nabc', plain: 'abc' },
  { name: '같은 줄 중복', md: 'ab ab', plain: 'ab' },
  { name: 'maxResults 없음', md: 'ab\nab\nab', plain: 'ab' },
  { name: 'maxResults 2', md: 'ab\nab\nab', plain: 'ab', opts: { maxResults: 2 } },
  { name: 'ruby CBS', md: 'Hello {{ruby::漢字::かんじ}} world', plain: '漢字(かんじ)' },
  { name: 'ruby CBS 원문 그대로', md: 'x {{ruby::漢字::かんじ}}', plain: '{{ruby::漢字::かんじ}}' },
  { name: 'CRLF 원문', md: 'a\r\nb', plain: 'a\nb' },
  { name: 'CR 원문', md: 'a\rb', plain: 'a\nb' },
  { name: 'CRLF 평문', md: 'a\nb', plain: 'a\r\nb' },
  { name: '0폭 공백', md: 'a​b', plain: 'ab' },
  { name: '0폭 비접합/접합', md: 'a‌b‍', plain: 'ab' },
  { name: 'BOM', md: '﻿ab', plain: 'ab' },
  { name: 'nbsp', md: 'a b', plain: 'a b' },
  { name: '굽은 따옴표와 대시', md: '‘x’ “y” a–b—c　d', plain: `'x' "y" a-b-c d` },
  { name: '말줄임표', md: 'a…b', plain: 'a...b' },
  { name: '말줄임표 단독', md: 'a…b', plain: '…' },
  { name: '공백 여러 개', md: 'a  \t b', plain: 'a b' },
  { name: '앞뒤 공백 원문', md: '  a b  ', plain: 'a b' },
  { name: '앞뒤 공백 평문', md: 'a b', plain: '  a b  ' },
  { name: 'anchor', md: anchorMd, plain: anchorPlain },
  { name: 'anchor 상한', md: 'ABCDEFGH__ijklmnop', plain: 'ABCDEFGHijklmnop' },
  { name: 'anchor minConfidence 0.9', md: anchorMd, plain: anchorPlain, opts: { minConfidence: 0.9 } },
  { name: 'fuzzy', md: fuzzyMd, plain: fuzzyPlain },
  { name: 'fuzzy extendToEOL', md: fuzzyMd, plain: fuzzyPlain, opts: { extendToEOL: true } },
  { name: 'fuzzy extendMax', md: fuzzyMd, plain: fuzzyPlain, opts: { extendToEOL: true, extendMax: 2 } },
  { name: 'fuzzy snap', md: fuzzyMd, plain: fuzzyPlain, opts: { extendToEOL: true, snapStartToPrevEOL: true } },
  { name: 'fuzzy snap 공백 유지', md: fuzzyMd, plain: fuzzyPlain, opts: { extendToEOL: true, snapStartToPrevEOL: true, snapTrimSpaces: false } },
  { name: 'fuzzy snap 만', md: fuzzyMd, plain: fuzzyPlain, opts: { snapStartToPrevEOL: true } },
  { name: 'bigram', md: bigramMd, plain: bigramPlain },
  { name: 'bigram fuzzyMaxLen 20', md: bigramMd, plain: bigramPlain, opts: { fuzzyMaxLen: 20, bigramMaxLen: 10 } },
  { name: 'bigram bigramMaxLen 10', md: bigramMd, plain: bigramPlain, opts: { fuzzyMaxLen: 500, bigramMaxLen: 10 } },
  { name: 'bigram threshold 0.5', md: bigramMd, plain: bigramPlain, opts: { bigramThreshold: 0.5 } },
  { name: 'bigram minConfidence 0.5', md: bigramMd, plain: bigramPlain, opts: { minConfidence: 0.5 } },
  { name: '문맥 글자 제한', md: '0123456789\nXYZ\nabcdefghij', plain: 'XYZ', opts: { contextMaxChars: 4 } },
  { name: '문맥 2줄', md: ctxMd, plain: 'TARGET', opts: { contextLines: 2 } },
  { name: '문맥 기본', md: ctxMd, plain: 'TARGET' },
  { name: '문맥 0줄', md: ctxMd, plain: 'TARGET', opts: { contextLines: 0 } },
  { name: '못 찾음', md: 'hello world', plain: 'completely different text here' },
]

export const HTML_CASES: HtmlCase[] = [
  { name: 'ruby 가 든 p', md: 'a漢字(かんじ)b', html: '<p>a<ruby>漢字<rt>かんじ</rt></ruby>b</p>' },
  { name: 'ruby rp', md: '漢字(かんじ)', html: '<ruby>漢字<rp>(</rp><rt>かんじ</rt><rp>)</rp></ruby>' },
  { name: 'ruby CBS 원문', md: '{{ruby::漢字::かんじ}}', html: '<ruby>漢字<rt>かんじ</rt></ruby>' },
  { name: '빈 문자열', md: 'abc', html: '' },
  { name: '빈 p', md: 'abc', html: '<p></p>' },
  { name: 'outerHTML 객체', md: 'ax', html: { outerHTML: '<b>x</b>' } },
  { name: 'innerHTML 객체', md: 'ax', html: { innerHTML: '<i>x</i>' } },
  { name: '둘 다 있는 객체', md: 'q zzz', html: { outerHTML: '<b>q</b>', innerHTML: 'zzz' } },
  { name: '빈 객체', md: 'abc', html: {} },
  { name: 'maxResults', md: 'ab\nab\nab', html: 'ab', opts: { maxResults: 2 } },
  { name: '제목', md: '# 제목\n\n본문', html: '<h1>제목</h1>' },
  { name: '목록', md: '- 하나\n- 둘', html: '<ul><li>하나</li><li>둘</li></ul>' },
  { name: '강조', md: 'a **굵게** b', html: '<p>a <strong>굵게</strong> b</p>' },
  { name: '줄바꿈', md: 'a\nb', html: '<p>a<br>b</p>' },
]

// 무작위 입력 조각(원본 마크다운 조각과 그것에 대응하는 HTML 조각).
export const MD_FRAGMENTS: { md: string; html: string }[] = [
  { md: 'plain text', html: 'plain text' },
  { md: '**bold**', html: '<strong>bold</strong>' },
  { md: '*em*', html: '<em>em</em>' },
  { md: '`code`', html: '<code>code</code>' },
  { md: '{{ruby::漢字::かんじ}}', html: '<ruby>漢字<rt>かんじ</rt></ruby>' },
  { md: '“quoted”', html: '“quoted”' },
  { md: "it's", html: 'it’s' },
  { md: 'a -- b', html: 'a – b' },
  { md: 'wait...', html: 'wait…' },
  { md: '가나다 라마바', html: '가나다 라마바' },
  { md: '​zero', html: 'zero' },
  { md: 'a b', html: 'a b' },
  { md: '‘x’ “y”', html: `'x' "y"` },
]
export const JOINERS = ['\n', '\n\n', ' ', '  ', '\r\n', '\t']
