// 데이터베이스가 쓰는 에셋의 이름 목록. 저장 폴더를 치울 때(cleanChunks) 이 목록에 없는 에셋만 지운다.
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { ColdStorageStore } from '../../engine/coldstorage/types'

// 원본: reference/src/ts/globalApi.svelte.ts:1060-1064 (getBasename)
function getBasename(data: string) {
    const splited = data.replace(/\\/g, '/').split('/')
    return splited[splited.length - 1]
}

// 원본: reference/src/ts/globalApi.svelte.ts:1066-1085 (getUncleanables). 채팅 보관된 캐릭터는 보관소에서 꺼내 본다.
export async function getUncleanables(coldStore: Pick<ColdStorageStore, 'get'>, db: Database, uptype: 'basename' | 'pure' = 'basename'): Promise<string[]> {
    const chars: (character | groupChat)[] = []
    if (db.characters) {
        for (let cha of db.characters) {
            if (cha?.coldstorage) {
                const coldData = await coldStore.get(cha.coldstorage!)
                if (coldData?.character && coldData.character.chaId === cha.chaId) {
                    cha = coldData.character
                }
            }
            chars.push(cha)
        }
    }

    return getUncleanablesSync(db, uptype, { chars })
}

// 원본: reference/src/ts/globalApi.svelte.ts:1087-1185 (getUncleanablesSync)
export function getUncleanablesSync(db: Database, uptype: 'basename' | 'pure' = 'basename', options?: { chars: (character | groupChat)[] }): string[] {
    const uncleanable = new Set<string>()

    function addUncleanable(data: string | undefined) {
        if (!data) {
            return
        }
        if (data === '') {
            return
        }
        const bn = uptype === 'basename' ? getBasename(data) : data
        uncleanable.add(bn)
    }

    addUncleanable(db.customBackground)
    addUncleanable(db.userIcon)
    const chars = options?.chars ?? db.characters

    for (const cha of chars) {
        if (cha.image) {
            addUncleanable(cha.image)
        }
        if (cha.emotionImages) {
            for (const em of cha.emotionImages) {
                addUncleanable(em[1])
            }
        }
        if (cha.type !== 'group') {
            if (cha.additionalAssets) {
                for (const em of cha.additionalAssets) {
                    addUncleanable(em[1])
                }
            }
            if (cha.vits) {
                const keys = Object.keys(cha.vits.files)
                for (const key of keys) {
                    const vit = cha.vits.files[key]
                    addUncleanable(vit)
                }
            }
            if (cha.ccAssets) {
                for (const asset of cha.ccAssets) {
                    addUncleanable(asset.uri)
                }
            }
        }
    }

    if (db.modules) {
        for (const module of db.modules) {
            const assets = module.assets
            if (assets) {
                for (const asset of assets) {
                    addUncleanable(asset[1])
                }
            }
            if (module.icon) {
                addUncleanable(module.icon)
            }
        }
    }

    if (db.personas) {
        db.personas.map((v) => {
            addUncleanable(v.icon)

            if (v.embeddedModule) {
                const assets = v.embeddedModule.assets
                if (assets) {
                    for (const asset of assets) {
                        addUncleanable(asset[1])
                    }
                }
                if (v.embeddedModule.icon) {
                    addUncleanable(v.embeddedModule.icon)
                }
            }
        })
    }

    if (db.characterOrder) {
        db.characterOrder.forEach((item) => {
            if (typeof item === 'object' && 'imgFile' in item) {
                // null(그림 기본값으로 되돌린 폴더)은 없는 것과 같다(addUncleanable 이 빈 값을 거른다)
                addUncleanable(item.imgFile ?? undefined)
            }
        })
    }
    return Array.from(uncleanable)
}
