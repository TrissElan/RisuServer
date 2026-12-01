// 원본: reference/src/lib/Others/WelcomeBackground.svelte (206줄: 스크립트 2-90행, 마크업 92-150행, CSS 152-206행)
// 절차적으로 그린 밤의 숲(SVG). 시드 난수(seeded 1013)로 만들어 어느 때 그려도 같다. 원본은 컴포넌트가 만들어질 때마다 난수를 새로 시작한다(const rand = seeded(1013)),
// 그래서 여기서도 그릴 때마다 같은 순서로 난수를 뽑는다.
// 애니메이션(별 반짝임, 오로라, 반딧불)은 CSS 키프레임이다. 그 규칙은 client/components.css 에 있고, 여기서는 요소의 범위 class 만 단다.
// 범위 class: 원본 svelte 컴파일 결과(node tools/gen-component-css.mjs --show lib/Others/WelcomeBackground.svelte)가 이 컴포넌트 템플릿의 모든 요소에
// svelte-1nodt5x 를 단다(svg, defs, 그라디언트, stop, rect, g, 원, 길, 필터까지). 그래서 아래 요소마다 같은 범위 class 를 단다.
// 브라우저에서만 되는 일은 없다. 상호작용 동작도 없다.
import { html, scopeClass, styleAttr } from '../core'
import type { Component, Html } from '../core'

const SCOPE_FILE = 'lib/Others/WelcomeBackground.svelte'
const W = 1600
const H = 900

// 원본 seeded (4-14행). 비트 연산 순서를 그대로 둔다.
function seeded(seed0: number) {
    let seed = seed0
    return () => {
        seed |= 0
        seed = seed + 0x6D2B79F5 | 0
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}

type Layer = {
    base: number
    waves: [number, number, number][]
    fill: string
    treeHeight: [number, number]
    treeGap: number
}

// 원본 layers (25-30행)
const LAYERS: Layer[] = [
    { base: 560, waves: [[40, 0.0021, 0.4], [18, 0.006, 1.7]], fill: '#1d3f63', treeHeight: [60, 110], treeGap: 26 },
    { base: 640, waves: [[34, 0.0028, 2.1], [14, 0.008, 0.3]], fill: '#15304f', treeHeight: [90, 160], treeGap: 38 },
    { base: 730, waves: [[30, 0.0024, 4.2], [12, 0.009, 2.6]], fill: '#0f223c', treeHeight: [130, 230], treeGap: 58 },
    { base: 830, waves: [[26, 0.0032, 1.1], [10, 0.011, 5.0]], fill: '#09162a', treeHeight: [200, 340], treeGap: 96 },
]

// 원본 hillY (32-34행)
function hillY(layer: Layer, x: number): number {
    return layer.waves.reduce((y, [amp, freq, phase]) => y + Math.sin(x * freq + phase) * amp, layer.base)
}

// 원본 hillPath (36-42행)
function hillPath(layer: Layer): string {
    let d = `M 0 ${H} L 0 ${hillY(layer, 0).toFixed(1)}`
    for (let x = 20; x <= W; x += 20) {
        d += ` L ${x} ${hillY(layer, x).toFixed(1)}`
    }
    return d + ` L ${W} ${H} Z`
}

// 원본 pine (44-54행)
function pine(x: number, y: number, h: number): string {
    const w = h * 0.42
    let d = ''
    for (let t = 0; t < 3; t++) {
        const apex = y - h + t * h * 0.24
        const bottom = apex + h * 0.46
        const half = w * (0.28 + t * 0.12)
        d += ` M ${x} ${apex} Q ${x + half * 0.4} ${bottom - h * 0.2} ${x + half} ${bottom} Q ${x} ${bottom - h * 0.05} ${x - half} ${bottom} Q ${x - half * 0.4} ${bottom - h * 0.2} ${x} ${apex} Z`
    }
    return d
}

interface Scene {
    layers: { fill: string, hill: string, trees: string }[]
    stars: { x: number, y: number, r: number, delay: number }[]
    fireflies: { x: number, y: number, r: number, color: string, delay: number, duration: number }[]
    flowers: { x: number, y: number, r: number, color: string }[]
}

// 원본 스크립트 본문(56-89행)을 같은 순서로 실행한다. 난수 호출 순서가 결과를 정한다.
function buildScene(): Scene {
    const rand = seeded(1013)
    const layers = LAYERS.map((layer) => {
        let trees = ''
        for (let x = -20; x < W + 40; x += layer.treeGap * (0.6 + rand() * 0.9)) {
            if (rand() < 0.18) {
                continue
            }
            const [min, max] = layer.treeHeight
            trees += pine(x, hillY(layer, x) + 6, min + rand() * (max - min)) + ' '
        }
        return { fill: layer.fill, hill: hillPath(layer), trees }
    })

    const stars = Array.from({ length: 90 }, () => ({
        x: rand() * W,
        y: rand() * 420,
        r: 0.6 + rand() * 1.4,
        delay: rand() * 6,
    }))

    const fireflies = Array.from({ length: 34 }, () => ({
        x: rand() * W,
        y: 420 + rand() * 440,
        r: 1.6 + rand() * 2.6,
        color: rand() < 0.3 ? '#f9a8d4' : rand() < 0.5 ? '#99f6e4' : '#fde68a',
        delay: rand() * 8,
        duration: 6 + rand() * 6,
    }))

    const flowers = Array.from({ length: 60 }, () => ({
        x: rand() * W,
        y: 850 + rand() * 50,
        r: 2 + rand() * 3.5,
        color: rand() < 0.6 ? '#f472b6' : '#5eead4',
    }))

    return { layers, stars, fireflies, flowers }
}

// 원본 마크업(92-150행). 모든 요소에 범위 class 를 붙인다(위 주석).
export function renderWelcomeBackground(): Html {
    const S = scopeClass(SCOPE_FILE)
    // 요소의 class 글: 원래 class 가 있으면 그 뒤에 범위 class 를 붙인다(원본 svelte 의 순서).
    const C = (classes: string): string => (classes === '' ? S : `${classes} ${S}`)
    const scene = buildScene()
    return html`<svg class="${C('absolute inset-0 h-full w-full')}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs class="${C('')}"><linearGradient id="welcome-sky" x1="0" y1="0" x2="0" y2="1" class="${C('')}"><stop offset="0" stop-color="#070b1f" class="${C('')}" /><stop offset="0.45" stop-color="#16285a" class="${C('')}" /><stop offset="0.75" stop-color="#1f5c6e" class="${C('')}" /><stop offset="1" stop-color="#2b8a8a" class="${C('')}" /></linearGradient><radialGradient id="welcome-moon-glow" class="${C('')}"><stop offset="0" stop-color="#fef9e7" stop-opacity="0.55" class="${C('')}" /><stop offset="1" stop-color="#fef9e7" stop-opacity="0" class="${C('')}" /></radialGradient><radialGradient id="welcome-path-glow" cx="0.5" cy="1" r="0.6" class="${C('')}"><stop offset="0" stop-color="#99f6e4" stop-opacity="0.35" class="${C('')}" /><stop offset="1" stop-color="#99f6e4" stop-opacity="0" class="${C('')}" /></radialGradient><mask id="welcome-crescent" class="${C('')}"><circle cx="1240" cy="190" r="62" fill="white" class="${C('')}" /><circle cx="1268" cy="172" r="54" fill="black" class="${C('')}" /></mask><filter id="welcome-blur-lg" x="-50%" y="-50%" width="200%" height="200%" class="${C('')}"><feGaussianBlur stdDeviation="60" class="${C('')}" /></filter><filter id="welcome-glow" x="-200%" y="-200%" width="500%" height="500%" class="${C('')}"><feGaussianBlur stdDeviation="3" class="${C('')}" /></filter></defs><rect width="${W}" height="${H}" fill="url(#welcome-sky)" class="${C('')}" /><g filter="url(#welcome-blur-lg)" opacity="0.5" class="${C('')}"><ellipse class="${C('aurora')}" cx="520" cy="230" rx="420" ry="90" fill="#5eead4" /><ellipse class="${C('aurora aurora-delay')}" cx="1050" cy="170" rx="380" ry="70" fill="#a78bfa" /></g>${scene.stars.map((star) => html`<circle class="${C('star')}" cx="${star.x}" cy="${star.y}" r="${star.r}" fill="#e0f2fe"${styleAttr(`animation-delay: ${star.delay}s;`)} />`)}<circle cx="1240" cy="190" r="170" fill="url(#welcome-moon-glow)" class="${C('')}" /><circle cx="1240" cy="190" r="62" fill="#fef9e7" mask="url(#welcome-crescent)" class="${C('')}" /><ellipse cx="800" cy="900" rx="700" ry="420" fill="url(#welcome-path-glow)" class="${C('')}" />${scene.layers.map((layer) => html`<path d="${layer.hill}" fill="${layer.fill}" class="${C('')}" /><path d="${layer.trees}" fill="${layer.fill}" class="${C('')}" />`)}${scene.flowers.map((flower) => html`<circle cx="${flower.x}" cy="${flower.y}" r="${flower.r}" fill="${flower.color}" opacity="0.75" class="${C('')}" />`)}<g filter="url(#welcome-glow)" class="${C('')}">${scene.fireflies.map((fly) => html`<circle class="${C('firefly')}" cx="${fly.x}" cy="${fly.y}" r="${fly.r}" fill="${fly.color}"${styleAttr(`animation-delay: ${fly.delay}s; animation-duration: ${fly.duration}s;`)} />`)}</g></svg>`
}

// 원본 WelcomeBackground 컴포넌트. 처음 그리는 자리는 WelcomeRisu 가 부른다.
export const WelcomeBackground: Component = async () => renderWelcomeBackground()
