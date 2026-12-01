import fs from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { icon, lucideKebabName } from './icon'
import { cleanupSvelte, normalizeHtml, renderSvelteSource } from './svelte.testkit'

const lucideDir = 'D:/project999/node_modules/@lucide/svelte/dist/icons'

async function original(file: string, attrs: string): Promise<string> {
    return renderSvelteSource(`<script>import I from '${lucideDir}/${file}.svelte'</script><I ${attrs} />`)
}

afterAll(() => cleanupSvelte())

describe('icon: 원본 @lucide/svelte 와 같은 SVG', () => {
    it('기본 속성', async () => {
        expect(normalizeHtml(icon('ChevronRight').html)).toBe(normalizeHtml(await original('chevron-right', '')))
    })

    it('size·color·class', async () => {
        const got = icon('XIcon', { size: 18, color: '#bbbbbb', class: 'inline ml-2' }).html
        expect(normalizeHtml(got)).toBe(normalizeHtml(await original('x', 'size={18} color="#bbbbbb" class="inline ml-2"')))
    })

    it('strokeWidth 와 absoluteStrokeWidth', async () => {
        const got = icon('CopyIcon', { size: 14, strokeWidth: 3, absoluteStrokeWidth: true }).html
        expect(normalizeHtml(got)).toBe(normalizeHtml(await original('copy', 'size={14} strokeWidth={3} absoluteStrokeWidth={true}')))
    })

    it('별칭 이름(CircleQuestionMarkIcon, TriangleAlert, FlaskConicalIcon, User)', async () => {
        for (const [id, file] of [
            ['CircleQuestionMarkIcon', 'circle-question-mark'],
            ['TriangleAlert', 'triangle-alert'],
            ['FlaskConicalIcon', 'flask-conical'],
            ['User', 'user'],
            ['ArrowUpIcon', 'arrow-up'],
            ['GlobeIcon', 'globe'],
            ['PlusIcon', 'plus'],
            ['ChevronUpIcon', 'chevron-up'],
            ['ChevronDownIcon', 'chevron-down'],
            ['CheckIcon', 'check'],
        ] as const) {
            expect(normalizeHtml(icon(id, { size: 16 }).html)).toBe(normalizeHtml(await original(file, 'size={16}')))
        }
    })

    it('그 밖의 svg 속성은 기본 속성 뒤에 따라온다', async () => {
        const got = icon('Plus', { 'aria-hidden': 'true', size: 20 }).html
        expect(normalizeHtml(got)).toBe(normalizeHtml(await original('plus', 'aria-hidden="true" size={20}')))
    })

    it('모르는 이름은 던진다', () => {
        expect(() => icon('NoSuchThing')).toThrow('아이콘을 찾을 수 없다')
    })
})

describe('lucideKebabName', () => {
    it('원본 아이콘 파일 이름 전부와 맞는다', () => {
        const toPascal = (s: string) => s.replace(/(\w)(\w*)(_|-|\s*)/g, (_g0, g1: string, g2: string) => g1.toUpperCase() + g2.toLowerCase())
        const names = fs.readdirSync(lucideDir).filter((f) => f.endsWith('.svelte')).map((f) => f.slice(0, -7))
        expect(names.length).toBeGreaterThan(1000)
        const bad = names.filter((n) => lucideKebabName(toPascal(n)) !== n)
        expect(bad).toEqual([])
    })
})

describe('LUCIDE_ALIASES', () => {
  it('원본 @lucide/svelte 의 파일 이름에서 다시 뽑은 것과 같다', async () => {
    const lucide = await import('lucide')
    const toPascal = (s: string) => s.replace(/(\w)(\w*)(_|-|\s*)/g, (_g0, g1: string, g2: string) => g1.toUpperCase() + g2.toLowerCase())
    const canon = new Set(fs.readdirSync(lucideDir).filter((f) => f.endsWith('.svelte')).map((f) => toPascal(f.slice(0, -7))))
    const icons = lucide.icons as unknown as Record<string, unknown>
    const byNode = new Map<unknown, string[]>()
    for (const key of Object.keys(icons)) {
      const list = byNode.get(icons[key]) ?? []
      list.push(key)
      byNode.set(icons[key], list)
    }
    const expected: Record<string, string> = {}
    for (const keys of byNode.values()) {
      const c = keys.filter((k) => canon.has(k))
      expect(c.length).toBe(1)
      for (const k of keys) {
        if (k !== c[0]) expected[k] = c[0]
      }
    }
    const { LUCIDE_ALIASES } = await import('./iconAliases')
    expect(LUCIDE_ALIASES).toEqual(expected)
  })
})
