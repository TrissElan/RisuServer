// 원본: reference/src/lib/SideBars/CharConfig.svelte 365-687행 (SubMenu 1, 캐릭터 표시)
//
// 옮긴 방식
// - 원본의 viewSubMenu·iconRemoveMode(40, 39행)는 지역 상태(charConfigLocalState)이다.
// - 원본의 emos(41, 81-83행)는 DB 의 emotionImages 를 비추는 값이다. 서버판은 DB 의 emotionImages 를 그대로 읽는다(효과가 돈 뒤의 값과 같다).
// - 원본의 assetFileExtensions·assetFilePath(77-78, 96-110행)는 DB 의 additionalAssets 와 getFileSrc 로 만드는 표시값이다.
//   서버판은 그릴 때 getFileSrc 로 같은 값을 만든다(서비스 호출이라 바깥 요청이 아니다).
// - 원본의 {#await getCharImage(...)} 는 서버가 기다렸다가 then 쪽을 그린다.
// - 원본의 <style> 은 .tabler·.char-grid 뿐이다. 이 서브메뉴에서 범위 class(svelte-e3uo6t)가 붙는 요소는
//   .tabler 표와 그 안의 td 이다(tools/gen-component-css.mjs --show 로 확인).
// - 원본의 <Help key=... /> 는 이미 옮겨진 Help 를 부른다.
import { CHAR_CONFIG_DISPLAY_ACTION as A, } from '../../../app/actions/SideBars/CharConfig/characterDisplayActions'
import { charConfigLocalState } from '../../../app/actions/SideBars/CharConfig/charConfigState'
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import { act, attr, classAttr, EMPTY, html, icon, scopeClass, styleAttr } from '../../core'
import { spaced } from './spaced'
import type { Html, ViewContext } from '../../core'
import { Help } from '../../Others/Help'
import { Button } from '../../UI/GUI/Button'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { OptionInput } from '../../UI/GUI/OptionInput'
import { SelectInput } from '../../UI/GUI/SelectInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'

const SCOPE = scopeClass('lib/SideBars/CharConfig.svelte')

// 원본 640-647행의 미리보기
function assetPreview(ext: string, src: string, alt: string): Html {
    if (ext === 'mp4') {
        return html`<video controls class="mt-2 px-2 w-full m-1 rounded-md"><source${attr('src', src)} type="video/mp4"></video>`
    }
    if (ext === 'mp3') {
        return html`<audio controls class="mt-2 px-2 w-full h-16 m-1 rounded-md" loop><source${attr('src', src)} type="audio/mpeg"></audio>`
    }
    if (['png', 'webp', 'jpeg', 'jpg', 'gif'].includes(ext)) {
        return html`<img${attr('src', src)} class="w-16 h-16 m-1 rounded-md"${attr('alt', alt)}>`
    }
    return EMPTY
}

export async function characterDisplay(ctx: ViewContext, db: Database, char: character | groupChat): Promise<Html> {
    const language = ctx.language
    const selectedCharID = ctx.stores.selectedCharID.get()
    const state = charConfigLocalState(ctx.local, db, selectedCharID)
    const viewSubMenu = state.viewSubMenu.get()
    const iconRemoveMode = state.iconRemoveMode.get()
    const mobile = ctx.stores.MobileGUI.get()
    const getCharImage = (loc: string, type: 'plain' | 'css' | 'contain' | 'lgcss') => ctx.services.getCharImage(loc, type)

    // 원본 366-368행
    const heading = mobile ? EMPTY : html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.characterDisplay}</h2>`

    // 원본 370-386행
    const tab = (index: number, cls: string, label: string) =>
        html`<button${act({ name: A.setViewSubMenu, args: { index } })}${classAttr(cls, { 'bg-selected': viewSubMenu === index })}><span>${label}</span></button>`
    const tabs = html`<div class="flex w-full rounded-md border border-selected mb-4">${tab(0, 'p-2 flex-1', char.type !== 'group' ? language.charIcon : language.groupIcon)}${tab(1, 'p2 flex-1 border-r border-l border-selected', language.viewScreen)}${tab(2, 'p-2 flex-1', language.additionalAssets)}</div>`

    let body: Html
    if (viewSubMenu === 0) {
        body = await iconSection(ctx, db, char, iconRemoveMode, getCharImage)
    } else if (viewSubMenu === 1) {
        body = await viewScreenSection(ctx, db, char, getCharImage)
    } else {
        body = await additionalAssetsSection(ctx, db, char)
    }
    return spaced([heading, tabs, body])
}

// 원본 388-482행
async function iconSection(
    ctx: ViewContext,
    db: Database,
    char: character | groupChat,
    iconRemoveMode: boolean,
    getCharImage: (loc: string, type: 'plain' | 'css' | 'contain' | 'lgcss') => Promise<string | null>,
): Promise<Html> {
    const language = ctx.language
    const parts: Html[] = []
    if (char.type === 'group') {
        // 원본 390-396행
        const im = await getCharImage(char.image ?? '', 'css')
        parts.push(html`<button${act({ name: A.selectGroupImage })}><div class="rounded-md h-24 w-24 shadow-lg bg-textcolor2 cursor-pointer ring-3"${styleAttr(im ?? '')}></div></button>`)
    } else {
        const c = char as character
        const large = c.largePortrait ? 'lgcss' : 'css'
        const cells: Html[] = []
        // 원본 399-427행
        if (c.image !== '' && c.image) {
            const im = await getCharImage(c.image, large)
            cells.push(html`<button${act({ name: A.removeCharacterImage })}><div${classAttr('rounded-md h-24 w-24 shadow-lg bg-textcolor2 cursor-pointer ring-3 transition-shadow', { 'ring-red-500': iconRemoveMode })}${styleAttr(im ?? '')}></div></button>`)
        }
        // 원본 428-452행
        if (c.ccAssets) {
            for (let i = 0; i < c.ccAssets.length; i++) {
                const im = await getCharImage(c.ccAssets[i].uri, large)
                cells.push(html`<button${act({ name: A.selectCcAsset, args: { index: i } })}><div${classAttr('rounded-md h-24 w-24 shadow-lg bg-textcolor2 cursor-pointer hover:ring-3 transition-shadow', { 'ring-red-500': iconRemoveMode, 'ring-3': iconRemoveMode })}${styleAttr(im ?? '')}></div></button>`)
            }
        }
        // 원본 453-460행
        cells.push(html`<button${act({ name: A.addCharacterImage })}><div class="rounded-md h-24 w-24 cursor-pointer border-darkborderc border border-dashed flex justify-center items-center hover:border-blue-500"${styleAttr(c.largePortrait ? 'height: 10.66rem;' : '')}>${icon('PlusIcon')}</div></button>`)
        parts.push(html`<div class="p-2 border-darkborderc border rounded-md flex flex-wrap gap-2">${cells}</div>`)
        // 원본 462-468행
        parts.push(html`<div class="flex w-full items-end justify-end mt-2"><button${classAttr(iconRemoveMode ? 'text-red-500' : 'text-textcolor2 hover:text-textcolor')}${act({ name: A.toggleIconRemoveMode })}>${icon('TrashIcon', { size: 18 })}</button></div>`)
    }
    // 원본 471-475행
    if (char.type === 'character' && char.image !== '') {
        parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: (char as character).largePortrait, bind: { name: A.setField, args: { path: ['largePortrait'] } }, name: language.largePortrait }, ctx)}</div>`)
    }
    // 원본 477-481행
    if (char.type === 'group') {
        parts.push(await Button({ onclick: { name: A.makeGroupImage }, children: html`${language.createGroupImg}` }, ctx))
    }
    return spaced(parts)
}

// 원본 484-592행
async function viewScreenSection(
    ctx: ViewContext,
    db: Database,
    char: character | groupChat,
    getCharImage: (loc: string, type: 'plain' | 'css' | 'contain' | 'lgcss') => Promise<string | null>,
): Promise<Html> {
    const language = ctx.language
    const parts: Html[] = []
    const viewScreen = char.viewScreen
    // 원본 487-505행
    if (char.type !== 'group') {
        const options = html`${await OptionInput({ value: 'none', bound: viewScreen === 'none', children: html`${language.none}` }, ctx)}${await OptionInput({ value: 'emotion', bound: viewScreen === 'emotion', children: html`${language.emotionImage}` }, ctx)}${await OptionInput({ value: 'imggen', bound: viewScreen === 'imggen', children: html`${language.imageGeneration}` }, ctx)}`
        parts.push(await SelectInput({ className: 'mb-2', value: viewScreen, bind: { name: A.setViewScreen }, children: options }, ctx))
    } else {
        const options = html`${await OptionInput({ value: 'none', bound: viewScreen === 'none', children: html`${language.none}` }, ctx)}${await OptionInput({ value: 'single', bound: viewScreen === 'single', children: html`${language.singleView}` }, ctx)}${await OptionInput({ value: 'multiple', bound: viewScreen === 'multiple', children: html`${language.SpacedView}` }, ctx)}${await OptionInput({ value: 'emp', bound: viewScreen === 'emp', children: html`${language.emphasizedView}` }, ctx)}`
        parts.push(await SelectInput({ className: 'mb-2', value: viewScreen, bind: { name: A.setViewScreen }, children: options }, ctx))
    }

    // 원본 507-575행
    if (viewScreen === 'emotion') {
        const c = char as character
        const emotionImages = char.emotionImages
        const rows: Html[] = []
        if (emotionImages.length === 0) {
            rows.push(html`<tr><td colspan="3" class="${SCOPE}">${language.noImages}</td></tr>`)
        } else {
            for (let i = 0; i < emotionImages.length; i++) {
                const im = await getCharImage(emotionImages[i][1], 'plain')
                rows.push(html`<tr><td class="font-medium truncate w-1/3 ${SCOPE}"><img${attr('src', im ?? '')} alt="img" class="w-full"></td><td class="font-medium truncate w-1/2 ${SCOPE}">${await TextInput({ marginBottom: true, size: 'lg', value: emotionImages[i][0], bind: { name: A.setField, args: { path: ['emotionImages', i, 0] } } }, ctx)}</td><td class="${SCOPE}"><button class="font-medium cursor-pointer hover:text-green-500"${act({ name: A.removeEmotion, args: { index: i } })}>${icon('TrashIcon')}</button></td></tr>`)
            }
        }
        const table = html`<div class="w-full max-w-full border border-selected p-2 rounded-md"><table${classAttr('w-full max-w-full tabler ' + SCOPE)}><tbody><tr><th class="font-medium w-1/3">${language.image}</th><th class="font-medium w-1/2">${language.emotion}</th><th class="font-medium"></th></tr>${rows}</tbody></table></div>`
        const adding = ctx.stores.addingEmotion.get()
        const addButton = html`<div class="text-textcolor2 hover:text-textcolor mt-2 flex">${adding ? html`<span>Loading...</span>` : html`<button class="cursor-pointer hover:text-green-500"${act({ name: A.addEmotion })}>${icon('PlusIcon')}</button>`}</div>`
        const instructions = c.inlayViewScreen
            ? html`<span class="text-textcolor mt-2">${language.imgGenInstructions}</span>${await TextAreaInput({ highlight: true, value: c.newGenData?.emotionInstructions, bind: { name: A.setField, args: { path: ['newGenData', 'emotionInstructions'] } }, instance: 'CharConfig/emotionInstructions' }, ctx)}`
            : EMPTY
        const inlayCheck = await CheckInput({
            check: c.inlayViewScreen,
            bind: { name: A.setField, args: { path: ['inlayViewScreen'] } },
            name: language.inlayViewScreen,
            onChange: { name: A.afterInlayViewScreenChange, args: { mode: 'emotion' } },
        }, ctx)
        parts.push(html`<span class="text-textcolor mt-6">${language.emotionImage} ${await Help({ key: 'emotion' }, ctx)}</span> <span class="text-textcolor2 text-xs">${language.emotionWarn}</span> ${table} ${addButton} ${instructions} ${inlayCheck}`)
    }

    // 원본 576-592행
    if (viewScreen === 'imggen') {
        const c = char as character
        const inlayCheck = await CheckInput({
            check: c.inlayViewScreen,
            bind: { name: A.setField, args: { path: ['inlayViewScreen'] } },
            name: language.inlayViewScreen,
            onChange: { name: A.afterInlayViewScreenChange, args: { mode: 'imggen' } },
        }, ctx)
        parts.push(html`<span class="text-textcolor mt-6">${language.imageGeneration} ${await Help({ key: 'imggen' }, ctx)}</span> <span class="text-textcolor2 text-xs">${language.emotionWarn}</span> <span class="text-textcolor mt-2">${language.imgGenPrompt}</span>${await TextAreaInput({ highlight: true, value: c.newGenData?.prompt, bind: { name: A.setField, args: { path: ['newGenData', 'prompt'] } }, instance: 'CharConfig/genPrompt' }, ctx)} <span class="text-textcolor mt-2">${language.imgGenNegatives}</span>${await TextAreaInput({ highlight: true, value: c.newGenData?.negative, bind: { name: A.setField, args: { path: ['newGenData', 'negative'] } }, instance: 'CharConfig/genNegative' }, ctx)} <span class="text-textcolor mt-2">${language.imgGenInstructions}</span>${await TextAreaInput({ highlight: true, value: c.newGenData?.instructions, bind: { name: A.setField, args: { path: ['newGenData', 'instructions'] } }, instance: 'CharConfig/genInstructions' }, ctx)} ${inlayCheck}`)
    }
    return spaced(parts)
}

// 원본 593-687행
async function additionalAssetsSection(ctx: ViewContext, db: Database, char: character | groupChat): Promise<Html> {
    const language = ctx.language
    const c = char as character
    const parts: Html[] = []
    // 원본 595-603행
    if (db.newImageHandlingBeta) {
        parts.push(await CheckInput({ check: c.prebuiltAssetCommand, bind: { name: A.setField, args: { path: ['prebuiltAssetCommand'] } }, name: language.insertAssetPrompt }, ctx))
        const styleOptions = html`${await OptionInput({ value: '', bound: !c.prebuiltAssetStyle, children: html`${language.static}` }, ctx)}${await OptionInput({ value: 'dynamic', bound: c.prebuiltAssetStyle === 'dynamic', children: html`${language.dynamic}` }, ctx)}`
        parts.push(html`<span class="text-textcolor mt-2">${language.assetStyle}</span> ${await SelectInput({ className: 'mb-2', value: c.prebuiltAssetStyle ?? '', bind: { name: A.setField, args: { path: ['prebuiltAssetStyle'] } }, children: styleOptions }, ctx)}`)
    }

    // 원본 604-686행
    const assets = c.additionalAssets
    const assetFileExtensions: string[] = []
    const assetFilePath: string[] = []
    if (db.useAdditionalAssetsPreview && assets) {
        for (let i = 0; i < assets.length; i++) {
            if (assets[i].length > 2 && assets[i][2]) {
                assetFileExtensions[i] = assets[i][2]
            } else {
                assetFileExtensions[i] = assets[i][1].split('.').pop() as string
            }
            assetFilePath[i] = await ctx.services.getFileSrc(assets[i][1])
        }
    }
    const rows: Html[] = []
    if (!assets || assets.length === 0) {
        rows.push(html`<tr><td class="text-textcolor2 ${SCOPE}">No Assets</td></tr>`)
    } else {
        for (let i = 0; i < assets.length; i++) {
            const preview = assetFilePath[i] && db.useAdditionalAssetsPreview ? assetPreview(assetFileExtensions[i], assetFilePath[i], assets[i][0]) : EMPTY
            const excluded = c.prebuiltAssetExclude?.includes?.(assets[i][1])
            const exclude = db.useAdditionalAssetsPreview
                ? html`<button${classAttr('hover:text-blue-500', { 'text-textcolor2': excluded })}${act({ name: A.togglePrebuiltAssetExclude, args: { index: i } })}>${excluded ? icon('ImageOffIcon') : icon('ImageIcon')}</button>`
                : EMPTY
            rows.push(html`<tr><td class="font-medium truncate ${SCOPE}">${preview}${await TextInput({ size: 'sm', marginBottom: true, value: assets[i][0], bind: { name: A.setField, args: { path: ['additionalAssets', i, 0] } }, placeholder: '...' }, ctx)}</td><th class="font-medium cursor-pointer w-10"><button class="hover:text-blue-500"${act({ name: A.removeAdditionalAsset, args: { index: i } })}>${icon('TrashIcon')}</button>${exclude}</th></tr>`)
        }
    }
    const table = html`<div class="w-full max-w-full border border-selected rounded-md p-2 mt-2"><table${classAttr('contain w-full max-w-full tabler mt-2 ' + SCOPE)}><tbody><tr><th class="font-medium">${language.value}</th><th class="font-medium cursor-pointer w-10"><button class="hover:text-green-500"${act({ name: A.addAdditionalAssets })}>${icon('PlusIcon')}</button></th></tr>${rows}</tbody></table></div>`
    parts.push(table)
    return spaced(parts)
}
