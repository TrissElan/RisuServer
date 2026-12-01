// 아이콘. 원본 @lucide/svelte 0.562.0 의 Icon 컴포넌트(node_modules/@lucide/svelte/dist/Icon.svelte)가 그리는 SVG 와 같은 글자를 만든다.
// 아이콘 데이터는 같은 판(0.562.0)의 lucide 패키지에서 온다.
//
// 쓰는 법: icon('ChevronRight', { size: 14, class: 'inline ml-2' })
//   - 첫 인자는 원본이 @lucide/svelte 에서 가져온 이름 그대로이다(ChevronRightIcon, ChevronRight, XIcon, User, CircleQuestionMarkIcon, TriangleAlert ...).
//     'Icon' 접미사가 붙은 이름도, 별칭도 받는다. 모르는 이름이면 던진다.
//   - 둘째 인자는 원본의 <XIcon size={18} color="#bbbbbb" class="..." /> 의 속성이다.
//     size(기본 24), color(기본 'currentColor'), strokeWidth(기본 2), absoluteStrokeWidth(기본 false), class, 그 밖의 svg 속성(원본의 {...props}).
//   - 속성 순서와 class 이름(lucide-icon lucide lucide-<이름> <class>)은 원본 Icon.svelte 와 같다.
import * as lucide from 'lucide'
import { LUCIDE_ALIASES } from './iconAliases'
import { Html } from './html'
import { attrString, clsx, toClass } from './svelteAttrs'

type IconNode = readonly (readonly [string, Record<string, string | number>])[]

const iconMap = lucide.icons as unknown as Record<string, IconNode>

// 원본 @lucide/svelte 의 canonical 이름(파일 이름)으로 바꿀 때 규칙에 맞지 않는 이름들(Pascal → kebab).
const KEBAB_EXCEPTIONS: Record<string, string> = {
    AArrowDown: 'a-arrow-down', AArrowUp: 'a-arrow-up', ALargeSmall: 'a-large-small',
    ArrowDown01: 'arrow-down-0-1', ArrowDown10: 'arrow-down-1-0', ArrowDownAZ: 'arrow-down-a-z', ArrowDownZA: 'arrow-down-z-a',
    ArrowUp01: 'arrow-up-0-1', ArrowUp10: 'arrow-up-1-0', ArrowUpAZ: 'arrow-up-a-z', ArrowUpZA: 'arrow-up-z-a',
    Axis3d: 'axis-3d', FileAxis3d: 'file-axis-3d', FileXCorner: 'file-x-corner',
    Grid2x2Check: 'grid-2x2-check', Grid2x2Plus: 'grid-2x2-plus', Grid2x2X: 'grid-2x2-x', Grid2x2: 'grid-2x2',
    Grid3x2: 'grid-3x2', Grid3x3: 'grid-3x3', MapPinXInside: 'map-pin-x-inside',
    Move3d: 'move-3d', Rotate3d: 'rotate-3d', Scale3d: 'scale-3d',
}

// 원본: node_modules/@lucide/svelte 의 아이콘 파일 이름 규칙(Pascal 이름 → kebab 이름). class 의 lucide-<이름> 에 쓰인다.
export function lucideKebabName(pascal: string): string {
    const exception = KEBAB_EXCEPTIONS[pascal]
    if (exception) {
        return exception
    }
    return pascal
        .replace(/([a-z])([A-Z])/g, '$1-$2')
        .replace(/([a-zA-Z])(\d)/g, '$1-$2')
        .replace(/(\d)([a-zA-Z])/g, '$1-$2')
        .toLowerCase()
}

interface ResolvedIcon {
    name: string
    node: IconNode
}

const resolved = new Map<string, ResolvedIcon>()

// 원본 컴포넌트가 가져온 이름(XIcon, LucideX, X, 별칭)에서 원래 이름을 찾는다.
function resolveIcon(identifier: string): ResolvedIcon {
    const cached = resolved.get(identifier)
    if (cached) {
        return cached
    }
    const candidates = [identifier]
    if (identifier.endsWith('Icon')) {
        candidates.push(identifier.slice(0, -4))
    }
    if (identifier.startsWith('Lucide')) {
        candidates.push(identifier.slice(6))
    }
    for (const candidate of candidates) {
        const canonical = LUCIDE_ALIASES[candidate] ?? candidate
        const node = iconMap[canonical]
        if (node) {
            const out = { name: lucideKebabName(canonical), node }
            resolved.set(identifier, out)
            return out
        }
    }
    throw new Error(`아이콘을 찾을 수 없다: ${identifier}`)
}

export interface IconProps {
    size?: number | string
    color?: string
    strokeWidth?: number | string
    absoluteStrokeWidth?: boolean
    class?: unknown
    // 그 밖의 svg 속성(원본의 {...props}). 키 순서가 출력 순서에 들어간다.
    [attribute: string]: unknown
}

// 원본: node_modules/@lucide/svelte/dist/defaultAttributes.js
const defaultAttributes: Record<string, unknown> = {
    xmlns: 'http://www.w3.org/2000/svg',
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
}

// 원본: node_modules/@lucide/svelte/dist/Icon.svelte
export function icon(identifier: string, props: IconProps = {}): Html {
    const { name, node } = resolveIcon(identifier)
    const { size = 24, color = 'currentColor', strokeWidth = 2, absoluteStrokeWidth = false, class: extraClass, ...rest } = props
    // <svg {...defaultAttributes} {...props} width={size} height={size} stroke={color} stroke-width=... class=[...]>
    // 객체 스프레드 뒤에 같은 이름을 쓰면 값만 바뀌고 처음 자리에 남는다(자바스크립트 객체 규칙). svelte 의 attributes() 도 같은 순서로 낸다.
    const attrs: Record<string, unknown> = { ...defaultAttributes, ...rest }
    attrs.width = size
    attrs.height = size
    attrs.stroke = color
    attrs['stroke-width'] = absoluteStrokeWidth ? (Number(strokeWidth) * 24) / Number(size) : strokeWidth
    attrs.class = toClass(clsx(['lucide-icon lucide', name && `lucide-${name}`, extraClass]), null)

    let out = '<svg'
    for (const key of Object.keys(attrs)) {
        const value = attrs[key]
        if (typeof value === 'function') {
            continue
        }
        if (key.length > 2 && key.toLowerCase().startsWith('on')) {
            continue
        }
        // svg 요소는 속성 이름의 대소문자를 지킨다(viewBox)
        out += attrString(key, value)
    }
    out += '>'
    for (const [tag, a] of node) {
        out += `<${tag}`
        for (const key of Object.keys(a)) {
            out += attrString(key, a[key])
        }
        out += '></' + tag + '>'
    }
    out += '</svg>'
    return new Html(out)
}

