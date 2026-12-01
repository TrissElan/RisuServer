// 원본: reference/src/lib/ChatScreens/TransitionImage.svelte
import { TRANSITION_IMAGE, TRANSITION_IMAGE_ACTION as A, splitTransitionSource, transitionImageState } from '../../app/actions/ChatScreens/TransitionImageActions'
import type { TransitionSource } from '../../app/actions/ChatScreens/TransitionImageActions'
import { act, classAttr, each, EMPTY, html, scopeClass, styleAttr } from '../core'
import type { Component, Html } from '../core'

const SCOPE = scopeClass(TRANSITION_IMAGE)

export interface TransitionImageProps {
    src?: string[] | Promise<string[]>
    classType: 'waifu' | 'risu' | 'mobile'
    // 서버만 쓰는 지역 상태 식별자. 같은 그림 자리가 여럿이면 다르게 준다.
    instance?: string
}

function same(a: readonly string[], b: readonly string[]): boolean {
    return JSON.stringify(a) === JSON.stringify(b)
}

export const TransitionImage: Component<TransitionImageProps> = async (props, ctx) => {
    const instance = props.instance ?? props.classType
    const resolved = splitTransitionSource(await (props.src ?? []))
    const state = transitionImageState(ctx.local, instance, resolved)
    let currentSrc = state.currentSrc.get()
    let styleType = state.styleType.get()
    let oldSrc = state.oldSrc.get()
    let oldStyleType = state.oldStyleType.get()
    let showOldImage = state.showOldImage.get()

    // processSrc 가 아직 브라우저에서 확인되지 않았어도 새 props 의 모습을 그린다. elresize·animationstart 가 같은 계산을 상태에 반영한다.
    if (!same(resolved.src, currentSrc) || resolved.style !== styleType) {
        showOldImage = false
        if (currentSrc.length === 0) {
            currentSrc = [...resolved.src]
            styleType = resolved.style
        }
        else {
            oldSrc = [...currentSrc]
            oldStyleType = styleType
            currentSrc = [...resolved.src]
            styleType = resolved.style
            showOldImage = true
        }
    }
    if (currentSrc.length === 0) return EMPTY

    const process = (event: 'elresize' | 'animationstart') => act({
        name: A.processSrc,
        event,
        args: { instance, src: resolved.src, style: resolved.style },
    })
    const end = act({ name: A.handleTransitionEnd, event: 'animationend', args: { instance } })

    const images = (source: TransitionSource, old: boolean): Html => {
        if (source.style !== 'normal' && source.style !== 'emp') return EMPTY
        return each(source.src, (image, i) => {
            if (source.style === 'emp' && i > 1) return EMPTY
            const styles = source.style === 'normal'
                ? { width: `${100 / source.src.length}%`, left: `${100 / source.src.length * i}%` }
                : { width: `${80 - i * 10}%`, left: `${30 - i * 30}%`, 'z-index': 9 - i }
            const classes = old ? `old-image ${SCOPE}` : showOldImage ? `new-image ${SCOPE}` : SCOPE
            const events = old ? end : showOldImage ? process('animationstart') : EMPTY
            return html`<img src="${image}" alt="img"${classAttr(classes)}${events}${styleAttr('', styles)}/>`
        })
    }

    return html`<div${classAttr(`image-container ${SCOPE}`, {
        'img-waifu': props.classType === 'waifu',
        'img-risu': props.classType === 'risu',
        'img-mobile': props.classType === 'mobile',
    })}${process('elresize')}>${showOldImage
        ? html`${images({ src: oldSrc, style: oldStyleType }, true)}${images({ src: currentSrc, style: styleType }, false)}`
        : images({ src: currentSrc, style: styleType }, false)}</div>`
}
