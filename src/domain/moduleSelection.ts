// 지금 켜져 있는 모듈을 고르는 규칙. 어떤 캐릭터·채팅·페르소나가 "지금" 것인지는 부르는 쪽이 인자로 준다.
import type { Database } from './database'
import type { RisuModule } from './module'
import type { RisuPersona } from './persona'

// 원본이 getCurrentChat(), getCurrentCharacter(), checkPersonaBinded() 로 읽던 것
export interface ModuleSelectionSource {
    db: Pick<Database, 'modules' | 'enabledModules' | 'moduleIntergration'>
    // 원본: getCurrentChat() 의 modules
    currentChat?: { modules?: string[] } | null
    // 원본: getCurrentCharacter() 의 modules
    character?: { modules?: string[] } | null
    // 원본: checkPersonaBinded() 의 결과
    persona?: Pick<RisuPersona, 'embeddedModule'> | null
}

// 원본: reference/src/ts/process/modules.ts:388-399
export function deduplicateModuleById(modules: RisuModule[]): RisuModule[] {
    const ids: string[] = []
    const newModules: RisuModule[] = []
    for (let i = 0; i < modules.length; i++) {
        if (ids.includes(modules[i].id)) {
            continue
        }
        ids.push(modules[i].id)
        newModules.push(modules[i])
    }
    return newModules
}

// 원본: reference/src/ts/process/modules.ts:379-386
export function getModuleByIds(db: Pick<Database, 'modules'>, ids: string[]): RisuModule[] {
    const idSet = new Set(ids)
    const modules = db.modules.filter(m =>
        idSet.has(m.id) || (m.namespace && idSet.has(m.namespace))
    )
    return deduplicateModuleById(modules)
}

// 원본: reference/src/ts/process/modules.ts:362-377
export function getModuleById(
    db: Pick<Database, 'modules'>,
    persona: Pick<RisuPersona, 'embeddedModule'> | null | undefined,
    id: string
): RisuModule | null {
    for (let i = 0; i < db.modules.length; i++) {
        if (db.modules[i].id === id) {
            return db.modules[i]
        }
    }

    if (id === '$embedded') {
        if (persona && persona.embeddedModule) {
            return persona.embeddedModule
        }
    }
    return null
}

// 원본: reference/src/ts/process/modules.ts:403-433 (getModules 의 켜진 모듈 id 모으기)
export function collectEnabledModuleIds(source: ModuleSelectionSource): string[] {
    const { db, currentChat, character, persona } = source
    let ids = db.enabledModules ?? []
    if (currentChat) {
        ids = ids.concat(currentChat.modules ?? [])
    }
    if (character && character.modules) {
        ids = ids.concat(character.modules)
    }
    if (persona && persona.embeddedModule) {
        ids = ids.concat([persona.embeddedModule?.id])
    }
    if (db.moduleIntergration) {
        const intList = db.moduleIntergration.split(',').map((s) => s.trim())
        ids = ids.concat(intList)
    }
    return ids
}

export interface ModuleSelector {
    // 원본: reference/src/ts/process/modules.ts:403-433 (getModules)
    // 직전과 같은 id 목록이면 직전에 고른 배열을 그대로 돌려준다(그 사이 db.modules 가 바뀌어도 refresh 를 부르기 전에는 그대로다).
    getModules(source: ModuleSelectionSource): RisuModule[]
    // 원본: reference/src/ts/process/modules.ts:590-593 (refreshModules)
    refresh(): void
}

// 원본: reference/src/ts/process/modules.ts:401-402 (모듈 전역 lastModules, lastModuleData 를 만드는 함수가 돌려주는 객체 안에 둔다)
export function createModuleSelector(): ModuleSelector {
    let lastModules = ''
    let lastModuleData: RisuModule[] = []
    return {
        getModules(source) {
            const ids = collectEnabledModuleIds(source)
            const idsJoined = ids.join('-')
            if (lastModules === idsJoined) {
                return lastModuleData
            }

            const modules: RisuModule[] = getModuleByIds(source.db, ids)
            lastModules = idsJoined
            lastModuleData = modules
            return modules
        },
        refresh() {
            lastModules = ''
            lastModuleData = []
        },
    }
}
