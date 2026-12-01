// 화면의 원본 교차 확인: 아이콘. 원본이 쓰는 @lucide/svelte 아이콘 컴포넌트를 mount 해 그린 SVG 와, src/view/core/icon.ts 의 icon() 이 만든 SVG 를 견준다.
import * as lucideSvelte from '@lucide/svelte'
import { afterEach, describe, expect, it } from 'vitest'
import { icon } from '../src/view/core'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'

const components = lucideSvelte as unknown as Record<string, unknown>

// 원본 화면 파일들이 실제로 쓰는 이름(App, AlertComp, Help 등)과 별칭, 일반 이름
const NAMES = [
  'XIcon', 'ChevronRightIcon', 'ChevronDownIcon', 'ChevronUpIcon', 'CopyIcon', 'CheckIcon', 'PlusIcon', 'GlobeIcon', 'ArrowUpIcon',
  'User', 'CircleQuestionMarkIcon', 'TriangleAlert', 'FlaskConicalIcon', 'Plus', 'ChevronRight', 'SettingsIcon', 'Trash2Icon', 'Home',
]

const VARIANTS: { label: string, props: Record<string, unknown> }[] = [
  { label: '기본', props: {} },
  { label: 'size, color, class', props: { size: 14, color: '#bbbbbb', class: 'inline ml-2' } },
  { label: 'strokeWidth', props: { strokeWidth: 3 } },
  { label: 'absoluteStrokeWidth', props: { size: 48, strokeWidth: 1, absoluteStrokeWidth: true } },
  { label: '그 밖의 svg 속성', props: { 'aria-label': 'a "b" <c>', 'data-x': '1', class: 'x y' } },
]

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

async function compareIcon(name: string, props: Record<string, unknown>) {
  const component = components[name]
  if (!component) {
    throw new Error(`@lucide/svelte 에 ${name} 이 없다`)
  }
  mounted = await mountOriginal(component, props)
  const mine = icon(name, props as never).html
  return diffMounted(mounted.host, mine)
}

describe('아이콘: 원본 @lucide/svelte 와 같다', () => {
  for (const name of NAMES) {
    it(`${name}`, async () => {
      for (const v of VARIANTS) {
        const result = await compareIcon(name, v.props)
        expect(formatDiffs(result), `${name} / ${v.label}`).toBe('')
        mounted?.destroy()
        mounted = null
      }
    })
  }

  it('원본 아이콘 이름 전체에서 고르게 뽑은 60개', async () => {
    const all = Object.keys(components).filter((k) => /Icon$/.test(k) && typeof components[k] === 'function').sort()
    expect(all.length).toBeGreaterThan(1000)
    const step = Math.floor(all.length / 60)
    const picked = all.filter((_, i) => i % step === 0).slice(0, 60)
    expect(picked.length).toBe(60)
    for (const name of picked) {
      const result = await compareIcon(name, { size: 20, class: 'k' })
      expect(formatDiffs(result), name).toBe('')
      mounted?.destroy()
      mounted = null
    }
  })

  it('비교가 다른 것을 잡는다: 크기와 class 가 다르면 차이로 나온다', async () => {
    mounted = await mountOriginal(components.XIcon, { size: 14 })
    const other = icon('XIcon', { size: 15, class: 'z' }).html
    const result = diffMounted(mounted.host, other)
    expect(result.same).toBe(false)
    expect(result.diffs.some((d) => d.path.endsWith('@width'))).toBe(true)
    expect(result.diffs.some((d) => d.path.endsWith('@class'))).toBe(true)
  })
})
