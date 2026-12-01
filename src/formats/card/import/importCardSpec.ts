// 카드 데이터(V2, V3)를 캐릭터로 바꾼다. 에셋 저장, 진행 표시, 확인, 식별자, 대기는 인자로 받는다.
import { BrowserBuffer } from '../../../shared/browserBuffer'
import type { CharacterCardV3 } from '@risuai/ccardlib'
import type { character, OnnxModelFiles } from '../../../domain/character'
import type { customscript } from '../../../domain/script'
import type { loreBook, loreSettings } from '../../../domain/lorebook'
import { defaultSdDataFunc } from '../../../domain/image'
import { normalizeOnboarding } from '../../../domain/onboardingModel'
import { safeStructuredClone } from '../../../shared/clone'
import { convertCharbook } from '../common/convertCharbook'
import type { CharacterCardV2Risu } from '../common/types'
import type { CardImportWarning, CardSpecImportDeps, CardSpecImportOutput } from './types'

// 원본: reference/src/ts/characterCards.ts:774-1091 (importCharacterCardSpec, returnValue 경로)
// 원본이 데이터베이스에 넣고 성공 알림을 띄우던 자리(1087-1089)는 만들어진 캐릭터를 돌려주는 것으로 바꿨다.
// 사양이 아닌 데이터이면 false. lowLevelAccess 확인을 거부해도 false(원본 969-974).
export async function importCharacterCardSpec(
    card: CharacterCardV2Risu | CharacterCardV3,
    options: {
        img?: Uint8Array
        mode?: 'hub' | 'normal'
        assetDict?: { [key: string]: string }
        overrideLorebook?: loreBook[] | null
    },
    deps: CardSpecImportDeps,
): Promise<CardSpecImportOutput | false> {
    const img = options.img
    const mode = options.mode ?? 'normal'
    const assetDict = options.assetDict ?? {}
    const overrideLorebook = options.overrideLorebook ?? null

    if (!card || (card.spec !== 'chara_card_v2' && card.spec !== 'chara_card_v3')) {
        return false
    }

    const warnings: CardImportWarning[] = []
    const data = card.data
    let im = img ? await deps.assets.saveAsset(img) : undefined

    const getHubResources = async (id: string): Promise<Uint8Array> => {
        if (!deps.hub) {
            throw new Error('hub resource source is required in hub mode')
        }
        return await deps.hub.getHubResources(id)
    }

    const risuext: any = safeStructuredClone(data.extensions.risuai)
    let emotions: [string, string][] = []
    let bias: [string, number][] = []
    let viewScreen: "none" | "emotion" | "imggen" = 'none'
    let customScripts: customscript[] = []
    let utilityBot = false
    let sdData = defaultSdDataFunc()
    let extAssets: [string, string, string][] = []
    let ccAssets: {
        type: string
        uri: string
        name: string
        ext: string
    }[] = []

    let vits: null | OnnxModelFiles = null
    if (risuext && card.spec === 'chara_card_v2') {
        if (risuext.emotions) {
            for (let i = 0; i < risuext.emotions.length; i++) {
                deps.progress.set({
                    type: 'progress',
                    msg: `Loading... (Loading Emotions)`,
                    submsg: (i / risuext.emotions.length * 100).toFixed(2)
                })
                await deps.sleeper.sleep(10)
                if (risuext.emotions[i][1].startsWith('__asset:')) {
                    const key = risuext.emotions[i][1].replace('__asset:', '')
                    const imgp = assetDict[key]
                    if (!imgp) {
                        throw new Error('Error while importing, asset ' + key + ' not found')
                    }
                    emotions.push([risuext.emotions[i][0], imgp])
                    continue
                }
                const imgp = await deps.assets.saveAsset(mode === 'hub' ? (await getHubResources(risuext.emotions[i][1])) : BrowserBuffer.from(risuext.emotions[i][1], 'base64'))
                emotions.push([risuext.emotions[i][0], imgp])
            }
        }
        if (risuext.additionalAssets) {
            for (let i = 0; i < risuext.additionalAssets.length; i++) {
                deps.progress.set({
                    type: 'progress',
                    msg: `Loading... (Loading Assets)`,
                    submsg: (i / risuext.additionalAssets.length * 100).toFixed(2)
                })

                if (i % 100 === 0) {
                    await deps.sleeper.sleep(10)
                }
                let fileName = ''
                if (risuext.additionalAssets[i].length >= 3)
                    fileName = risuext.additionalAssets[i][2]
                if (risuext.additionalAssets[i][1].startsWith('__asset:')) {
                    const key = risuext.additionalAssets[i][1].replace('__asset:', '')
                    const imgp = assetDict[key]
                    if (!imgp) {
                        throw new Error('Error while importing, asset ' + key + ' not found')
                    }
                    extAssets.push([risuext.additionalAssets[i][0], imgp, fileName])
                    continue
                }
                const imgp = await deps.assets.saveAsset(mode === 'hub' ? (await getHubResources(risuext.additionalAssets[i][1])) : BrowserBuffer.from(risuext.additionalAssets[i][1], 'base64'), '', fileName)
                extAssets.push([risuext.additionalAssets[i][0], imgp, fileName])
            }
        }
        if (risuext.vits) {
            const keys = Object.keys(risuext.vits)
            for (let i = 0; i < keys.length; i++) {
                deps.progress.set({
                    type: 'progress',
                    msg: `Loading... (Loading VITS)`,
                    submsg: (i / keys.length * 100).toFixed(2)
                })
                await deps.sleeper.sleep(10)
                const key = keys[i]
                if (risuext.vits[key].startsWith('__asset:')) {
                    const rkey = risuext.vits[key].replace('__asset:', '')
                    const imgp = assetDict[rkey]
                    if (!imgp) {
                        throw new Error('Error while importing, asset ' + rkey + ' not found')
                    }
                    risuext.vits[key] = imgp
                    continue
                }
                const imgp = await deps.assets.saveAsset(mode === 'hub' ? (await getHubResources(risuext.vits[key])) : BrowserBuffer.from(risuext.vits[key], 'base64'))
                risuext.vits[key] = imgp
            }

            if (keys.length > 0) {
                vits = {
                    name: "Imported VITS",
                    files: risuext.vits,
                    id: deps.ids.newId().replace(/-/g, '')
                }
            }


        }

        if (risuext) {
            bias = risuext.bias ?? bias
            viewScreen = risuext.viewScreen ?? viewScreen
            customScripts = risuext.customScripts ?? customScripts
            utilityBot = risuext.utilityBot ?? utilityBot
            sdData = risuext.sdData ?? sdData
        }
    }
    if (card.spec === 'chara_card_v3') {
        const data = card.data //required for type checking
        if (data.assets) {
            for (let i = 0; i < data.assets.length; i++) {
                deps.progress.set({
                    type: 'progress',
                    msg: `Loading... (Assets)`,
                    submsg: (i / data.assets.length * 100).toFixed(2)
                })
                if (i % 100 === 0) {
                    await deps.sleeper.sleep(10)
                }
                let fileName = ''
                let imgp: any = ''
                if (data.assets[i].name) {
                    fileName = data.assets[i].name
                }
                if (data.assets[i].uri.startsWith('__asset:')) {
                    const key = data.assets[i].uri.replace('__asset:', '')
                    imgp = assetDict[key]
                    if (!imgp) {
                        throw new Error('Error while importing, asset ' + key + ' not found')
                    }
                }
                else if (data.assets[i].uri === 'ccdefault:') {
                    imgp = im
                }
                else if (data.assets[i].uri.startsWith('embeded://')) {
                    const key = data.assets[i].uri.replace('embeded://', '')
                    imgp = assetDict[key]
                    if (!imgp) {
                        throw new Error('Error while importing, asset ' + key + ' not found')
                    }
                }
                else if (data.assets[i].uri.startsWith('data:')) {
                    //data uri
                    const b64 = data.assets[i].uri.split(',')[1]
                    if (b64.length < 50 * 1024 * 1024) {
                        imgp = await deps.assets.saveAsset(BrowserBuffer.from(b64, 'base64'))
                    }
                    else {
                        warnings.push({ kind: 'dataUriTooLarge' })
                        continue
                    }
                }
                else {
                    continue
                }
                if (data.assets[i].type === 'emotion') {
                    emotions.push([fileName, imgp])
                }
                else if (data.assets[i].type === 'x-risu-asset') {
                    extAssets.push([fileName, imgp, data.assets[i].ext ?? 'unknown'])
                }
                else if (data.assets[i].type === 'icon' && data.assets[i].name === 'main') {
                    im = imgp
                }
                else {
                    ccAssets.push({
                        type: data.assets[i].type ?? 'asset',
                        uri: imgp,
                        name: fileName,
                        ext: data.assets[i].ext ?? 'unknown'
                    })
                }
            }
        }

        if (risuext) {
            bias = risuext.bias ?? bias
            viewScreen = risuext.viewScreen ?? viewScreen
            customScripts = risuext.customScripts ?? customScripts
            utilityBot = risuext.utilityBot ?? utilityBot
            sdData = risuext.sdData ?? sdData
        }
    }

    if (risuext && risuext?.lowLevelAccess) {
        const conf = await deps.prompts.confirmLowLevelAccess()
        if (!conf) {
            return false
        }
    }
    const charbook = data.character_book
    let lorebook: loreBook[] = overrideLorebook ?? []
    let loresettings: undefined | loreSettings = undefined
    let loreExt: undefined | any = undefined
    if (charbook) {
        const a = convertCharbook({
            lorebook: overrideLorebook ? [] : lorebook,
            charbook: charbook as any,
            loresettings: loresettings as any,
            loreExt
        })

        if (!overrideLorebook) {
            lorebook = a.lorebook
        }
        loresettings = a.loresettings
        loreExt = a.loreExt
    }

    let ext: any = safeStructuredClone(data?.extensions ?? {})

    for (const key in ext) {
        if (key === 'risuai') {
            delete ext[key]
        }
        if (key === 'depth_prompt') {
            delete ext[key]
        }
    }

    const newId = () => deps.ids.newId()

    let char: character = {
        name: data.name ?? '',
        firstMessage: data.first_mes ?? '',
        desc: data.description ?? '',
        notes: '',
        chats: [{
            message: [],
            note: '',
            name: 'Chat 1',
            localLore: []
        }],
        chatPage: 0,
        image: im,
        emotionImages: emotions,
        bias: bias,
        globalLore: lorebook, //lorebook
        viewScreen: viewScreen,
        chaId: newId(),
        sdData: sdData,
        utilityBot: utilityBot,
        customscript: customScripts,
        exampleMessage: data.mes_example ?? '',
        creatorNotes: data.creator_notes ?? '',
        systemPrompt: data.system_prompt ?? '',
        postHistoryInstructions: '',
        alternateGreetings: data.alternate_greetings ?? [],
        tags: data.tags ?? [],
        creator: data.creator ?? '',
        characterVersion: `${data.character_version}` || '',
        personality: data.personality ?? '',
        scenario: data.scenario ?? '',
        firstMsgIndex: -1,
        removedQuotes: false,
        loreSettings: loresettings,
        loreExt: loreExt,
        additionalData: {
            tag: data.tags ?? [],
            creator: data.creator,
            character_version: data.character_version
        },
        additionalAssets: extAssets,
        replaceGlobalNote: data.post_history_instructions ?? '',
        backgroundHTML: data?.extensions?.risuai?.backgroundHTML,
        license: data?.extensions?.risuai?.license,
        triggerscript: data?.extensions?.risuai?.triggerscript ?? [],
        private: data?.extensions?.risuai?.private ?? false,
        additionalText: data?.extensions?.risuai?.additionalText ?? '',
        virtualscript: '', //removed dude to security issue
        extentions: ext ?? {},
        largePortrait: data?.extensions?.risuai?.largePortrait ?? (!data?.extensions?.risuai),
        lorePlus: data?.extensions?.risuai?.lorePlus ?? false,
        inlayViewScreen: data?.extensions?.risuai?.inlayViewScreen ?? false,
        newGenData: data?.extensions?.risuai?.newGenData ?? undefined,
        vits: vits as OnnxModelFiles,
        ttsMode: vits ? 'vits' : 'normal',
        imported: true,
        source: card?.data?.extensions?.risuai?.source ?? [],
        ccAssets: ccAssets,
        lowLevelAccess: risuext?.lowLevelAccess ?? false,
        defaultVariables: data?.extensions?.risuai?.defaultVariables ?? '',
        chatFolders: [],
        prebuiltAssetCommand: data?.extensions?.risuai?.prebuiltAssetCommand ?? '',
        prebuiltAssetExclude: data?.extensions?.risuai?.prebuiltAssetExclude ?? [],
        prebuiltAssetStyle: data?.extensions?.risuai?.prebuiltAssetStyle ?? '',
        customModuleToggle: data?.extensions?.risuai?.toggles ?? {},
        moduleNamespace: data?.extensions?.risuai?.moduleNamespace,
        hideChatIcon: data?.extensions?.risuai?.hideChatIcon ?? false,
        onboarding: normalizeOnboarding(data?.extensions?.risuai?.onboarding, newId),
    } as character

    if (card.spec === 'chara_card_v3') {
        char.group_only_greetings = card.data.group_only_greetings ?? []
        char.nickname = card.data.nickname ?? ''
        char.source = card.data.source ?? card.data?.extensions?.risuai?.source ?? []
        char.creation_date = card.data.creation_date ?? 0
        char.modification_date = card.data.modification_date ?? 0
    }

    return { character: char, warnings }
}
