// 원본: reference/src/lib/UI/3DLoader.svelte
//
// 원본은 '쓰이지 않는 옛 파일'(첫 줄 주석)이고 reference/src 어디서도 가져다 쓰지 않는다. 그래도 서버가 그릴 수 있는 껍데기(div 와 canvas)는 옮긴다.
// 나머지(onMount 의 three.js·MMDLoader·MMDAnimationHelper 로 장면 만들기, WebGLRenderer 로 canvas 에 그리기, requestAnimationFrame 반복, onDestroy 의 반복 끊기)는
// 브라우저의 WebGL 일이라 서버가 할 수 없고, 원본도 모델 경로(path/to/model.pmd)가 자리표시라 실제로 불러지지 않는다. 옮기지 않았다(보고의 미해결).
import { attr, html } from '../core'
import type { Component } from '../core'

export interface ThreeDLoaderProps {
    width?: number
    height?: number
}

export const ThreeDLoader: Component<ThreeDLoaderProps> = async ({ width = 800, height = 600 }) => {
    return html`<div><canvas${attr('style', `width: ${width}px; height: ${height}px;`)}></canvas></div>`
}
