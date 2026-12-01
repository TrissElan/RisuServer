import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { gridCells, inlayTargetSize, letterboxRect, lossyTargetSize } from './imageSizes'

describe('lossyTargetSize', () => {
    test.each([
        [4000, 2000, 3000, 1500],
        [2000, 4000, 1500, 3000],
        [3500, 3500, 3000, 3000],
        [3000, 3000, 3000, 3000],
        [3001, 1, 3000, 1],
        [10000, 1, 3000, 0],
        [100, 50, 100, 50],
    ])('(%i,%i) -> (%i,%i)', (w, h, ew, eh) => {
        expect(lossyTargetSize(w, h)).toEqual({ width: ew, height: eh })
    })
})

describe('inlayTargetSize', () => {
    test.each([
        [200, 100, 200, 100],
        [1024, 1024, 1024, 1024],
        [2048, 2048, 1024, 1024],
        [3000, 1000, 1773, 591],
    ])('(%i,%i) -> (%i,%i)', (w, h, ew, eh) => {
        expect(inlayTargetSize(w, h)).toEqual({ width: ew, height: eh })
    })

    // 원본: reference/src/ts/process/files/tests/inlays.test.ts:392-441
    test('결과 넓이가 1024*1024 이하이고 가로·세로가 0보다 크다', () => {
        fc.assert(
            fc.property(fc.integer({ min: 1, max: 10000 }), fc.integer({ min: 1, max: 10000 }), (w, h) => {
                const r = inlayTargetSize(w, h)
                expect(r.width * r.height).toBeLessThanOrEqual(1024 * 1024)
                expect(r.width).toBeGreaterThan(0)
                expect(r.height).toBeGreaterThan(0)
            }),
        )
    })

    test('줄일 때 비율 오차가 1% 미만', () => {
        fc.assert(
            fc.property(fc.integer({ min: 1025, max: 10000 }), fc.integer({ min: 1025, max: 10000 }), (w, h) => {
                const r = inlayTargetSize(w, h)
                const original = w / h
                expect(Math.abs(original - r.width / r.height) / original).toBeLessThan(0.01)
            }),
        )
    })

    test('1024 이하이면 그대로', () => {
        fc.assert(
            fc.property(fc.integer({ min: 1, max: 1024 }), fc.integer({ min: 1, max: 1024 }), (w, h) => {
                expect(inlayTargetSize(w, h)).toEqual({ width: w, height: h })
            }),
        )
    })
})

describe('letterboxRect', () => {
    test('가로로 긴 그림', () => {
        expect(letterboxRect(200, 100, 1472)).toEqual({ left: 0, top: 368, width: 1472, height: 736 })
    })
    test('세로로 긴 그림', () => {
        expect(letterboxRect(100, 200, 1472)).toEqual({ left: 368, top: 0, width: 736, height: 1472 })
    })
    test('정사각형', () => {
        expect(letterboxRect(1472, 1472, 1472)).toEqual({ left: 0, top: 0, width: 1472, height: 1472 })
    })
})

describe('gridCells', () => {
    test('0개', () => {
        expect(gridCells(0, 256)).toEqual([])
    })
    test('1개', () => {
        expect(gridCells(1, 256)).toEqual([{ left: 0, top: 0, width: 256, height: 256 }])
    })
    test('2개', () => {
        expect(gridCells(2, 256)).toEqual([
            { left: 0, top: 0, width: 128, height: 256 },
            { left: 128, top: 0, width: 128, height: 256 },
        ])
    })
    test('3개', () => {
        expect(gridCells(3, 256)).toEqual([
            { left: 0, top: 0, width: 128, height: 128 },
            { left: 128, top: 0, width: 128, height: 128 },
            { left: 0, top: 128, width: 128, height: 128 },
        ])
    })
    test('5개', () => {
        const c = gridCells(5, 256)
        expect(c.slice(0, 3).map((x) => x.left)).toEqual([0, 85, 171])
        expect(c.slice(0, 3).map((x) => x.width)).toEqual([85, 86, 85])
        expect(c.slice(0, 3).map((x) => x.top)).toEqual([0, 0, 0])
        expect(c.slice(0, 3).map((x) => x.height)).toEqual([128, 128, 128])
        expect(c[3]).toMatchObject({ left: 0, top: 128 })
        expect(c[4]).toMatchObject({ left: 85, top: 128 })
    })
})
