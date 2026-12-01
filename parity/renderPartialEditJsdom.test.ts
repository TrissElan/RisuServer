// @vitest-environment jsdom
// 부분 편집(findAllOriginalRangesFromHtml)의 jsdom 원본 교차 확인.
// 입력 HTML 은 손으로 짝지은 조각이 아니라 원본 ParseMarkdown(md, null, 'normal') 의 결과다(jsdom 에서 원본이 그대로 돈다).
// 원본 htmlToPlain 은 내보내지지 않는다(reference/src/ts/parser/partialEdit.ts:37-62). 그래서 findAllOriginalRangesFromHtml 의 결과로 비교한다(htmlToPlain 의 결과가 다르면 찾은 범위가 달라진다).
// 원본은 환경의 document 를, 이 프로젝트는 인자로 받은 win(환경의 window)을 쓴다. 요소를 넘기는 사례는 같은 요소를 양쪽에 넘긴다.
import fc from 'fast-check'
import { beforeAll, describe, expect, it } from 'vitest'
import { EDITABLE_BLOCK_SELECTORS as projSelectors, findAllOriginalRangesFromHtml as projHtml } from '../src/engine/render/partialEdit'
import { JOINERS, MD_FRAGMENTS } from './fixtures/renderInputs'
import { codeBlocks, htmlMixed, markdownBasics, quotes, thoughts } from './fixtures/renderMarkdownInputs'
import type { Case } from './fixtures/renderMarkdownInputs'
import { createRenderHarness } from './helpers/renderHarness'
import type { RenderHarness } from './helpers/renderHarness'

const orig = await import('src/ts/parser/partialEdit')
const win = (globalThis as any).window
const doc = (globalThis as any).document

const OPTS: [label: string, opts: Record<string, unknown> | undefined][] = [
  ['옵션 없음', undefined],
  ['maxResults 2', { maxResults: 2 }],
  ['minConfidence 0.9', { minConfidence: 0.9 }],
  ['extendToEOL', { extendToEOL: true }],
]

let h: RenderHarness
beforeAll(async () => {
  h = await createRenderHarness()
})

const renderOriginal = (md: string): Promise<string> => h.original.ParseMarkdown(md, null, 'normal')

// 결과 HTML 을 환경 document 에 넣고 EDITABLE_BLOCK_SELECTORS 로 고른 블록 요소들(너무 많으면 앞에서부터 max 개)
function blocksOf(html: string, max = 10): any[] {
  const div = doc.createElement('div')
  div.innerHTML = html
  const out: any[] = []
  for (const sel of projSelectors) {
    for (const el of Array.from(div.querySelectorAll(sel))) {
      if (out.length >= max) return out
      out.push(el)
    }
  }
  return out
}

function expectSameRanges(label: string, md: string, target: any, opts: Record<string, unknown> | undefined): any[] {
  const o = orig.findAllOriginalRangesFromHtml(md, target, opts as any)
  const p = projHtml(win, md, target, opts as any)
  expect(p, label).toEqual(o)
  return o
}

describe('준비', () => {
  it('EDITABLE_BLOCK_SELECTORS 가 원본과 같다', () => {
    expect([...projSelectors]).toEqual([...orig.EDITABLE_BLOCK_SELECTORS])
  })

  it('원본 결과가 비어 있지 않은 사례가 있다(빈 목록끼리 맞는 일을 막는다)', async () => {
    const md = '안녕하세요 **굵은 글** 입니다.\n\n둘째 문단 *기울임* 끝.'
    const html = await renderOriginal(md)
    expect(html).toContain('<strong>')
    const whole = expectSameRanges('전체', md, html, undefined)
    expect(whole.length, JSON.stringify({ html })).toBeGreaterThan(0)
    const blocks = blocksOf(html)
    expect(blocks.length, JSON.stringify({ html })).toBeGreaterThan(0)
    const some = blocks.map((b) => orig.findAllOriginalRangesFromHtml(md, b, undefined))
    expect(some.some((r) => r.length > 0)).toBe(true)
  })

  it('ruby 가 든 글은 평문 변환(base(rt))을 거쳐 찾는다', async () => {
    // 캐릭터 없는 ParseMarkdown 은 CBS 를 풀지 않으므로, ruby 태그를 직접 쓴 글을 렌더하고 평문으로 풀어 쓴 원문에서 찾는다.
    const html = await renderOriginal('앞 <ruby>漢字<rt>かんじ</rt></ruby> 뒤')
    expect(html).toContain('<ruby>')
    // 결과 HTML 전체는 끝에 줄바꿈이 붙어 정확히 맞지 않으므로(양쪽 모두 같은 결과), 블록 요소로 찾는다.
    expectSameRanges('ruby 전체', '앞 漢字(かんじ) 뒤', html, undefined)
    const block = blocksOf(html)[0]
    expect(block.outerHTML).toContain('<ruby>')
    const r = expectSameRanges('ruby 블록', '앞 漢字(かんじ) 뒤', block, undefined)
    expect(r.length, JSON.stringify({ html, block: block.outerHTML })).toBeGreaterThan(0)
  })
})

// 입력 마크다운: 부분 편집 조각, 마크다운 기본, HTML 혼합, 코드, 생각, 따옴표
const MD_INPUTS: Case[] = [
  ...MD_FRAGMENTS.map((f, i): Case => [`조각 #${i}`, f.md]),
  ...JOINERS.map((j, i): Case => [`조각 이어 붙이기(구분 #${i})`, MD_FRAGMENTS.slice(0, 5).map((f) => f.md).join(j)]),
  ...markdownBasics.filter(([n]) => n !== '빈 입력' && n !== '공백만'),
  ...htmlMixed.slice(0, 6),
  ...codeBlocks.slice(0, 3),
  ...thoughts.slice(0, 2),
  ...quotes.slice(0, 3),
  ['빈 입력', ''],
  ['공백만', '   \n\n  '],
]

describe('ParseMarkdown 결과 HTML 로 비교', () => {
  for (const [name, md] of MD_INPUTS) {
    it(name, async () => {
      const html = await renderOriginal(md)
      for (const [optLabel, opts] of OPTS) {
        // 결과 HTML 전체 문자열
        expectSameRanges(`${optLabel}: 전체 문자열`, md, html, opts)
        for (const [i, block] of blocksOf(html).entries()) {
          // 블록 요소 그대로, 그 outerHTML 문자열
          expectSameRanges(`${optLabel}: 블록 #${i} 요소`, md, block, opts)
          expectSameRanges(`${optLabel}: 블록 #${i} outerHTML`, md, block.outerHTML, opts)
        }
      }
    })
  }
})

describe('무작위 입력(fast-check, 고정 seed)', () => {
  const frag = fc.nat(MD_FRAGMENTS.length - 1)
  const join = fc.nat(JOINERS.length - 1)
  const parts = fc.array(fc.tuple(frag, join), { minLength: 1, maxLength: 6 })
  const joinMd = (list: [number, number][]) => list.map(([f, j], i) => MD_FRAGMENTS[f].md + (i < list.length - 1 ? JOINERS[j] : '')).join('')

  it('MD_FRAGMENTS 를 이어 붙인 글의 원본 렌더 결과로 200회', async () => {
    await fc.assert(
      fc.asyncProperty(parts, fc.nat(OPTS.length - 1), fc.nat(), async (list, optIndex, pick) => {
        const md = joinMd(list)
        const html = await renderOriginal(md)
        const opts = OPTS[optIndex][1]
        expectSameRanges('전체 문자열', md, html, opts)
        const blocks = blocksOf(html, 20)
        if (blocks.length > 0) {
          const block = blocks[pick % blocks.length]
          expectSameRanges('블록 요소', md, block, opts)
          expectSameRanges('블록 outerHTML', md, block.outerHTML, opts)
        }
      }),
      { seed: 20261201, numRuns: 200 },
    )
  })
})
