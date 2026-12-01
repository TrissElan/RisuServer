// 부분 편집의 원본 교차 확인.
// 이 파일은 기본 happy-dom 환경에서 양쪽 다 globalThis.window 로 돌린다.
// jsdom 환경에서 원본 ParseMarkdown 의 결과 HTML 로 비교하는 것은 parity/renderPartialEditJsdom.test.ts 가 한다.
// partialEdit 는 DOMPurify 를 쓰지 않으므로 happy-dom 으로 충분하다.
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  findAllOriginalRangesFromText as projText,
  findAllOriginalRangesFromHtml as projHtml,
  replaceRange as projReplace,
  EDITABLE_BLOCK_SELECTORS as projSelectors,
} from '../src/engine/render/partialEdit'
import { HTML_CASES, JOINERS, MD_FRAGMENTS, TEXT_CASES } from './fixtures/renderInputs'

const orig = await import('src/ts/parser/partialEdit')
const win = (globalThis as any).window

describe('partialEdit: 원본과 비교', () => {
  it('EDITABLE_BLOCK_SELECTORS', () => {
    expect([...projSelectors]).toEqual([...orig.EDITABLE_BLOCK_SELECTORS])
  })

  describe('findAllOriginalRangesFromText: 고정 사례', () => {
    for (const c of TEXT_CASES) {
      it(c.name, () => {
        expect(projText(c.md, c.plain, c.opts as any)).toEqual(orig.findAllOriginalRangesFromText(c.md, c.plain, c.opts as any))
      })
    }
  })

  describe('findAllOriginalRangesFromHtml: 고정 사례', () => {
    for (const c of HTML_CASES) {
      it(c.name, () => {
        const h: any = c.html
        expect(projHtml(win, c.md, h, c.opts as any)).toEqual(orig.findAllOriginalRangesFromHtml(c.md, h, c.opts as any))
      })
    }
  })

  describe('replaceRange', () => {
    const rs = [
      { start: 6, end: 11, method: 'exact', confidence: 1 },
      { start: 1, end: 1, method: 'exact', confidence: 1 },
      { start: 0, end: 0, method: 'exact', confidence: 1 },
      { start: 2, end: 99, method: 'exact', confidence: 1 },
    ]
    for (const r of rs) {
      it(`[${r.start}, ${r.end})`, () => {
        expect(projReplace('hello world', r, 'X')).toBe(orig.replaceRange('hello world', r, 'X'))
      })
    }
  })

  describe('무작위 입력 (fast-check, 고정 seed)', () => {
    const frag = fc.nat(MD_FRAGMENTS.length - 1)
    const join = fc.nat(JOINERS.length - 1)
    const doc = fc.array(fc.tuple(frag, join), { minLength: 1, maxLength: 6 })
    const optsArb = fc.record(
      {
        maxResults: fc.integer({ min: 1, max: 5 }),
        minConfidence: fc.double({ min: 0, max: 1, noNaN: true }),
        contextLines: fc.integer({ min: 0, max: 3 }),
        contextMaxChars: fc.integer({ min: 1, max: 60 }),
        extendToEOL: fc.boolean(),
        snapStartToPrevEOL: fc.boolean(),
        snapTrimSpaces: fc.boolean(),
        anchor: fc.integer({ min: 4, max: 16 }),
      },
      { requiredKeys: [] },
    )
    const joinMd = (parts: [number, number][]) =>
      parts.map(([f, j], i) => MD_FRAGMENTS[f].md + (i < parts.length - 1 ? JOINERS[j] : '')).join('')

    it('Text: 조각을 이어 만든 원문에서 일부(오타 포함)를 찾기', () => {
      fc.assert(
        fc.property(doc, fc.nat(), fc.nat(), fc.boolean(), optsArb, (parts, a, b, typo, opts) => {
          const md = joinMd(parts)
          const s = a % (md.length + 1)
          const e = s + (b % (md.length - s + 1))
          let plain = md.slice(s, e)
          if (typo && plain.length > 3) plain = plain.slice(0, 2) + 'Z' + plain.slice(3)
          expect(projText(md, plain, opts as any)).toEqual(orig.findAllOriginalRangesFromText(md, plain, opts as any))
        }),
        { seed: 20261127, numRuns: 400 },
      )
    })

    it('Html: 조각의 HTML 블록을 원문에서 찾기', () => {
      fc.assert(
        fc.property(doc, fc.nat(), optsArb, (parts, pick, opts) => {
          const md = joinMd(parts)
          const blocks = parts.map(([f]) => `<p>${MD_FRAGMENTS[f].html}</p>`)
          const html = pick % 3 === 0 ? blocks.join('') : blocks[pick % blocks.length]
          expect(projHtml(win, md, html, opts as any)).toEqual(orig.findAllOriginalRangesFromHtml(md, html, opts as any))
        }),
        { seed: 20261128, numRuns: 400 },
      )
    })

    it('replaceRange', () => {
      fc.assert(
        fc.property(fc.string(), fc.nat(40), fc.nat(40), fc.string(), (s, a, b, t) => {
          const r = { start: a, end: b, method: 'exact', confidence: 1 }
          expect(projReplace(s, r, t)).toBe(orig.replaceRange(s, r, t))
        }),
        { seed: 20261129, numRuns: 200 },
      )
    })
  })
})
