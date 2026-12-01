// 원본: reference/src/lib/ChatScreens/AssetInput.svelte
// '+' 의 파일 고르기·저장은 addAsset, 에셋 단추의 onSelect 는 select 로 옮긴다.
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { ChatScreensActionDeps } from './deps'

export const ASSET_INPUT = 'lib/ChatScreens/AssetInput.svelte'
export const ASSET_INPUT_ACTION = {
    addAsset: `${ASSET_INPUT}#addAsset`,
    select: `${ASSET_INPUT}#select`,
} as const

function parseAsset(raw: unknown): string[] {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 3 || raw.some((v) => typeof v !== 'string')) {
        throw new ActionInputError('에셋 인자가 틀렸다')
    }
    return [...raw]
}

export function registerAssetInputActions(registry: ActionRegistry, deps: ChatScreensActionDeps): void {
    registry.register<null, null>({
        name: ASSET_INPUT_ACTION.addAsset,
        parseArgs: () => null,
        parseInput: () => null,
        async run({ session, notifyDatabaseChanged }) {
            const selected = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (selected?.type !== 'character') return
            const files = await deps.pickFiles(session, ['png', 'webp', 'mp4', 'mp3', 'gif'])
            if (files.length === 0) return
            selected.additionalAssets ??= []
            for (const file of files) {
                const extension = file.name.split('.').pop()!.toLowerCase()
                const path = await deps.saveAsset(file.data, '', extension)
                selected.additionalAssets.push([file.name, path, extension])
            }
            notifyDatabaseChanged('characters')
        },
    })
    registry.register<string[], null>({
        name: ASSET_INPUT_ACTION.select,
        touchesDatabase: false,
        parseArgs: parseAsset,
        parseInput: () => null,
        run({ session, args }) {
            deps.chat(session).addStickerToInput(args)
        },
    })
}
