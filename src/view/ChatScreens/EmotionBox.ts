// 원본: reference/src/lib/ChatScreens/EmotionBox.svelte
import { dep, each, html, scopeClass, styleAttr } from '../core'
import type { Component } from '../core'
import { currentEmotion } from './DefaultChat/services'

const SCOPE = scopeClass('lib/ChatScreens/EmotionBox.svelte')
const EMOTION_BOX = 'lib/ChatScreens/EmotionBox.svelte'

export const EmotionBox: Component = async (_props, ctx) => {
    return ctx.region(EMOTION_BOX, [dep.db, dep.session('selectedCharID'), dep.session('CharEmotion')], async (c) => {
        const images = await currentEmotion(c, 'contain')
        return each(images, (image, i) => html`<div${styleAttr(image + `width:${100 / images.length}%;bottom:0;left:${100 / images.length * i}%`)} class="h-full bg-center absolute ${SCOPE}"></div>`)
    })
}
