import type { RenderContext } from './types'

export interface InlayRenderer {
    // 원본: reference/src/ts/parser/parser.svelte.ts:670-705
    parseInlayAssets(ctx: Pick<RenderContext, 'inlays' | 'settings'>, data: string): Promise<string>
}

// 원본: reference/src/ts/parser/parser.svelte.ts:668-705 (모듈 전역 blobUrlCache 는 이 객체 안에 둔다)
export function createInlayRenderer(): InlayRenderer {
    const blobUrlCache = new Map<string, string>()

    // 원본: reference/src/ts/parser/parser.svelte.ts:670-705
    async function parseInlayAssets(ctx: Pick<RenderContext, 'inlays' | 'settings'>, data: string): Promise<string> {
        const inlayMatch = data.match(/{{(inlay|inlayed|inlayeddata)::(.+?)}}/g)
        if(inlayMatch){
            for(const inlay of inlayMatch){
                const inlayType = inlay.startsWith('{{inlayed') ? 'inlayed' : 'inlay'
                const id = inlay.substring(inlay.indexOf('::') + 2, inlay.length - 2)
                let prefix = inlayType !== 'inlay' ? `<div class="risu-inlay-image">` : ''
                let postfix = inlayType !== 'inlay' ? `</div>\n\n` : ''

                const asset = await ctx.inlays.get(id)
                let url = blobUrlCache.get(id)
                if(!url && asset?.data){
                    url = ctx.inlays.createUrl(id, asset)
                    blobUrlCache.set(id, url)
                }
                switch(asset?.type){
                    case 'image':
                        // Hide inlay images when hideAllImages is enabled
                        if(ctx.settings.hideAllImages){
                            data = data.replace(inlay, '')
                            break
                        }
                        data = data.replace(inlay, `${prefix}<img src="${url}"/>${postfix}`)
                        break
                    case 'video':
                        data = data.replace(inlay, `${prefix}<video controls><source src="${url}" type="video/mp4"></video>${postfix}`)
                        break
                    case 'audio':
                        data = data.replace(inlay, `${prefix}<audio controls><source src="${url}" type="audio/mpeg"></audio>${postfix}`)
                        break
                }

            }
        }
        return data
    }

    return { parseInlayAssets }
}
