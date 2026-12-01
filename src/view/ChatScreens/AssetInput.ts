// 원본: reference/src/lib/ChatScreens/AssetInput.svelte
import { ASSET_INPUT_ACTION as A } from '../../app/actions/ChatScreens/AssetInputActions'
import type { character, groupChat } from '../../domain/character'
import { act, each, EMPTY, html, icon } from '../core'
import type { ActRef, Component } from '../core'

export interface AssetInputProps {
    currentCharacter: character | groupChat
    onSelect: ActRef
}

export const AssetInput: Component<AssetInputProps> = async (props, ctx) => {
    const currentCharacter = props.currentCharacter
    if (currentCharacter.type !== 'character') return EMPTY
    const assets = currentCharacter.additionalAssets ?? []
    const paths = await Promise.all(assets.map((asset) => ctx.services.getFileSrc(asset[1])))
    const extensions = assets.map((asset) => asset.length > 2 && asset[2] ? asset[2] : asset[1].split('.').pop())
    return html`<button class="hover:text-green-500 bg-textcolor2 flex justify-center items-center w-16 h-16 m-1 rounded-md"${act({ name: A.addAsset })}>${icon('PlusIcon')}</button>${currentCharacter.additionalAssets ? each(assets, (additionalAsset, i) => html`<button${act({ ...props.onSelect, args: additionalAsset })}>${paths[i] ? (extensions[i] === 'mp4'
        ? html`<video class="w-16 h-16 m-1 rounded-md"><source src="${paths[i]}" type="video/mp4"></video>`
        : extensions[i] === 'mp3'
            ? html`<div class="w-16 h-16 m-1 rounded-md bg-slate-500 flex flex-col justify-center items-center">${icon('FileMusicIcon')}<div class="w-16 px-1 text-ellipsis whitespace-nowrap overflow-hidden">${additionalAsset[0]}</div></div>`
            : html`<img src="${paths[i]}" class="w-16 h-16 m-1 rounded-md" alt="${additionalAsset[0]}"/>`) : ''}</button>`) : ''}`
}
