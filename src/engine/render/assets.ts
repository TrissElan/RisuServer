import type { character } from '../../domain/character'
import { createAssetRegex } from '../../domain/assetSyntax'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'
import { replaceAsync } from '../../shared/async'
import { localeLowerCase } from '../../shared/locale'
import { pickHashRand } from '../../shared/random'
import type { AssetPaths, RenderContext } from './types'

// 원본: reference/src/ts/parser/parser.svelte.ts:483
const imageCBS = ['img', 'image', 'emotion', 'asset', 'bg', 'raw', 'path']
// 원본: reference/src/ts/parser/parser.svelte.ts:484
const videoExtensions = ['mp4', 'webm', 'avi', 'm4p', 'm4v']

// 원본: reference/src/ts/parser/parser.svelte.ts:657-666
function trimmer(str:string){
    const ext = ['webp', 'png', 'jpg', 'jpeg', 'gif', 'mp4', 'webm', 'avi', 'm4p', 'm4v', 'mp3', 'wav', 'ogg']
    for(const e of ext){
        if(str.endsWith('.' + e)){
            str = str.substring(0, str.length - e.length - 1)
        }
    }

    return str.trim().replace(/[_ -.]/g, '')
}

// Levenshtein distance, new with 1d array
// 원본: reference/src/ts/parser/parser.svelte.ts:635-655
export function getDistance(a:string, b:string): number {
    const h = a.length + 1
    const w = b.length + 1
    let d = new Int16Array(h * w)
    for(let i=0;i<h;i++){
        d[i * w] = i
    }
    for(let i=0;i<w;i++){
        d[i] = i
    }
    for(let i=1; i<h; i++){
        for(let j=1;j<w;j++){
            d[i * w + j] = Math.min(
                d[(i-1) * w + j-1] + (a.charAt(i-1)===b.charAt(j-1) ? 0 : 1),
                d[(i-1) * w + j]+1, d[i * w + j-1]+1
            )
        }
    }
    return d[h * w - 1]
}

export interface AssetResolver {
    // 원본: reference/src/ts/parser/parser.svelte.ts:455-465 (language 는 키를 소문자로 만들 때 쓰는 브라우저 언어)
    resetAssetsCache(language: string, charAssets: string[][], emoAssets: string[][], moduleAssets: string[][]): void
    // 원본: reference/src/ts/parser/parser.svelte.ts:486-601
    parseAdditionalAssets(ctx: RenderContext, data: string, char: simpleCharacterArgument | character, mode: 'normal' | 'back', arg: { ch: number }): Promise<string>
}

// 원본: reference/src/ts/parser/parser.svelte.ts:414-665 (모듈 전역 fileSrcCache, assetsCache, emoAssetsCache 는 이 객체 안에 둔다)
export function createAssetResolver(): AssetResolver {
    const fileSrcCache = new Map<string, string>()
    let assetsCache: AssetPaths | null = null
    let emoAssetsCache: AssetPaths | null = null

    // 원본: reference/src/ts/parser/parser.svelte.ts:414-425
    function getAssetSrc(language: string, assetArr: string[][], assetPaths: AssetPaths) {
        for (const asset of assetArr) {
            const key = localeLowerCase(asset[0], language)
            assetPaths[key] ??= {
                srcPaths: [],
                ext: asset[2]
            }
            if(assetPaths[key].ext === asset[2]){
                assetPaths[key].srcPaths.push(asset[1])
            }
        }
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:427-433
    function getEmoSrc(language: string, emoArr: string[][], emoPaths: AssetPaths) {
        for (const emo of emoArr) {
            emoPaths[localeLowerCase(emo[0], language)] = {
                srcPaths: [emo[1]]
            }
        }
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:437-445
    async function getFileSrcCached(ctx: Pick<RenderContext, 'getFileSrc'>, path:string){
        let cached = fileSrcCache.get(path)
        if(cached){
            return cached
        }
        const src = await ctx.getFileSrc(path)
        fileSrcCache.set(path, src)
        return src
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:455-465
    function resetAssetsCache(language: string, charAssets: string[][], emoAssets: string[][], moduleAssets: string[][]) {
        const assetPaths: AssetPaths = {}
        const charEmoPaths: AssetPaths = {}

        getAssetSrc(language, charAssets, assetPaths)
        getAssetSrc(language, moduleAssets, assetPaths)
        getEmoSrc(language, emoAssets, charEmoPaths)

        assetsCache = assetPaths
        emoAssetsCache = charEmoPaths
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:603-633
    function getClosestMatch(ctx: Pick<RenderContext, 'settings' | 'clientInfo'>, char: simpleCharacterArgument|character, name:string, assetPaths:AssetPaths){
        if(!char.additionalAssets) return null

        let closest = ''
        let closestDist = 999999
        let targetPath = ''
        let targetExt = ''

        const trimmedName = trimmer(name)
        for(const asset of char.additionalAssets) {
            const key = localeLowerCase(asset[0], ctx.clientInfo.language)
            const dist = getDistance(trimmedName, trimmer(key))
            if(dist < closestDist){
                closest = key
                closestDist = dist
                targetPath = asset[1]
                targetExt = asset[2]
            }
        }

        if(closestDist > ctx.settings.assetMaxDifference){
            return null
        }

        assetPaths[closest] = {
            srcPaths: [targetPath],
            ext: targetExt
        }

        return assetPaths[closest]
    }

    // 원본: reference/src/ts/parser/parser.svelte.ts:486-601
    async function parseAdditionalAssets(ctx: RenderContext, data:string, char:simpleCharacterArgument|character, mode:'normal'|'back', arg:{ch:number}){
        const settings = ctx.settings
        const assetWidthString = (settings.assetWidth && settings.assetWidth !== -1 || settings.assetWidth === 0) ? `max-width:${settings.assetWidth}rem;` : ''

        if (char.type === 'character' && (!assetsCache || !emoAssetsCache)) {
            resetAssetsCache(ctx.clientInfo.language, char.additionalAssets ?? [], char.emotionImages, ctx.getModuleAssets())
        }

        const assetPaths = assetsCache ?? {}
        const emoPaths = emoAssetsCache ?? {}

        let needsSourceAccess = false
        let cx: number|null = null

        data = await replaceAsync(data, createAssetRegex(), async (full:string, type:string, name:string) => {
            name = localeLowerCase(name, ctx.clientInfo.language)

            // Skip image-related assets when hideAllImages is enabled
            // raw and path are also included as they're used in CSS background-image
            if(settings.hideAllImages && imageCBS.includes(type)){
                return ''  // Hide the image asset
            }

            if(type === 'emotion'){
                const srcPath = emoPaths?.[name]?.srcPaths?.[0]
                const path = srcPath ? await getFileSrcCached(ctx, srcPath) : null
                if(!path){
                    return ''
                }
                return `<img src="${path}" alt="${path}" style="${assetWidthString} "/>`
            }

            if(type === 'source'){
                needsSourceAccess = true
                switch(name){
                    case 'char':{
                        return '\u{E9b4}CHAR\u{E9b4}'
                    }
                    case 'user': {
                        return '\u{E9b4}USER\u{E9b4}'
                    }
                }
            }

            let match: AssetPaths[string] | null | undefined = assetPaths?.[name]

            if(!match){
                if(settings.legacyMediaFindings){
                    return ''
                }

                if(assetPaths){
                    match = getClosestMatch(ctx, char, name, assetPaths)
                }

                if(!match){
                    return ''
                }
            }

            let pSrc = match.srcPaths[0]

            if(match.srcPaths.length > 1){
                if(cx === null){
                    const chatID = arg.ch
                    cx = pickHashRand(chatID, (char.chaId || 'global') + chatID)
                }
                const selIndex = Math.floor(cx * match.srcPaths.length)
                pSrc = match.srcPaths[selIndex]
            }

            const p = await getFileSrcCached(ctx, pSrc)
            switch(type){
                case 'raw':
                case 'path':
                    return p
                case 'img':
                    return `<img src="${p}" alt="${p}" style="${assetWidthString} "/>`
                case 'image':
                    return `<div class="risu-inlay-image"><img src="${p}" alt="${p}" style="${assetWidthString}"/></div>\n`
                case 'video':
                    return `<video controls autoplay loop><source src="${p}" type="video/mp4"></video>\n`
                case 'video-img':
                    return `<video autoplay muted loop><source src="${p}" type="video/mp4"></video>\n`
                case 'audio':
                    return `<audio controls autoplay loop><source src="${p}" type="audio/mpeg"></audio>\n`
                case 'bg':
                    if(mode === 'back'){
                        return `<div style="width:100%;height:100%;background: linear-gradient(rgba(0, 0, 0, 0.8), rgba(0, 0, 0, 0.8)),url(${p}); background-size: cover;"></div>`
                    }
                    break
                case 'asset':{
                    if(match.ext && videoExtensions.includes(match.ext)){
                        return `<video autoplay muted loop><source src="${p}" type="video/mp4"></video>\n`
                    }
                    return `<img src="${p}" alt="${p}" style="${assetWidthString} "/>\n`
                }
                case 'bgm':
                    return `<div risu-ctrl="bgm___auto___${p}" style="display:none;"></div>\n`
            }
            return ''
        })

        if(needsSourceAccess){
            const chara = ctx.currentCharacter
            data = data.replace(/\u{E9b4}CHAR\u{E9b4}/gu,
                chara.image ? (await ctx.getFileSrc(chara.image)) : ''
            )

            data = data.replace(/\u{E9b4}USER\u{E9b4}/gu,
                ctx.getUserIcon() ? (await ctx.getFileSrc(ctx.getUserIcon())) : ''
            )
        }

        return data
    }

    return { resetAssetsCache, parseAdditionalAssets }
}
