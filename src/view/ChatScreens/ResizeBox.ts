// 원본: reference/src/lib/ChatScreens/ResizeBox.svelte
import { RESIZE_BOX, RESIZE_BOX_ACTION as A, resizeBoxState } from '../../app/actions/ChatScreens/ResizeBoxActions'
import { acts, classAttr, dep, html, scopeClass, styleAttr } from '../core'
import type { Component } from '../core'
import { currentEmotion } from './DefaultChat/services'
import { TransitionImage } from './TransitionImage'

const SCOPE = scopeClass(RESIZE_BOX)
const POINTER_FIELDS = ['clientX', 'clientY', 'touchX', 'touchY'] as const

export const ResizeBox: Component = async (_props, ctx) => {
    return ctx.region(RESIZE_BOX, [dep.local(RESIZE_BOX), dep.session('ViewBoxsize'), dep.session('CharEmotion'), dep.session('selectedCharID'), dep.db], async (c) => {
        const size = c.stores.ViewBoxsize.get()
        const resizing = resizeBoxState(c.local).isResizing.get()
        const events = acts(
            { name: A.handleStart, event: 'mousedown', fields: [...POINTER_FIELDS] },
            { name: A.handleStart, event: 'touchstart', fields: [...POINTER_FIELDS] },
            { name: A.handleMove, event: 'docmousemove', fields: [...POINTER_FIELDS], measure: ['window'], prevent: resizing },
            { name: A.handleMove, event: 'doctouchmove', fields: [...POINTER_FIELDS], measure: ['window'], prevent: resizing },
            { name: A.handleEnd, event: 'docmouseup' },
            { name: A.handleEnd, event: 'doctouchend' },
        )
        const image = await TransitionImage({ classType: 'risu', src: await currentEmotion(c, 'plain'), instance: 'resize-box' }, c)
        return html`<div class="box bg-darkbg/70 ${SCOPE}"${styleAttr(`width: ${size.width}px; height: ${size.height}px;`)}>${image}<div role="button" tabindex="0" class="resize-handle ${SCOPE}"${events}></div></div>`
    })
}
