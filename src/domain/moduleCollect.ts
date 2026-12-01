// 켜진 모듈 목록에서 종류별로 내용을 모으는 함수들. 모듈 목록은 인자로 받는다(moduleSelection 의 getModules 결과).
import type { character, groupChat } from './character'
import type { loreBook } from './lorebook'
import type { RisuModule } from './module'
import type { customscript } from './script'
import { safeStructuredClone } from '../shared/clone'

type ModuleList = (RisuModule | null | undefined)[]

// 원본: reference/src/ts/process/modules.ts:435-447
export function collectModuleLorebooks(modules: ModuleList): loreBook[] {
    let lorebooks: loreBook[] = []
    for (const module of modules) {
        if (!module) {
            continue
        }
        if (module.lorebook) {
            lorebooks = lorebooks.concat(module.lorebook)
        }
    }
    return lorebooks
}

// 원본: reference/src/ts/process/modules.ts:449-462
export function collectModuleAssets(modules: ModuleList): [string, string, string][] {
    let assets: [string, string, string][] = []
    for (const module of modules) {
        if (!module) {
            continue
        }
        if (module.assets) {
            assets = assets.concat(module.assets)
        }
    }
    return assets
}

// 원본: reference/src/ts/process/modules.ts:481-493
export function collectModuleRegexScripts(modules: ModuleList): customscript[] {
    let customscripts: customscript[] = []
    for (const module of modules) {
        if (!module) {
            continue
        }
        if (module.regex) {
            customscripts = customscripts.concat(module.regex)
        }
    }
    return customscripts
}

// 원본: reference/src/ts/process/modules.ts:495-507
export function collectModuleToggles(modules: ModuleList): string {
    let costomModuleToggles = ''
    for (const module of modules) {
        if (!module) {
            continue
        }
        if (module.customModuleToggle) {
            costomModuleToggles += '\n' + module.customModuleToggle + '\n'
        }
    }
    return costomModuleToggles
}

// 원본: reference/src/ts/process/modules.ts:509-513
// 원본은 비어 있는 항목을 건너뛰지 않는다(비어 있으면 TypeError).
export function collectModuleMcps(modules: RisuModule[]): string[] {
    return modules.map((v) => v.mcp?.url).filter((v) => v) as string[]
}

// 원본: reference/src/ts/process/modules.ts:515-553 (applyModule 에서 고른 모듈을 캐릭터에 덧붙이는 부분)
// 고르기(alertModuleSelect)와 알림·저장(setCurrentCharacter, alertNormal)은 부르는 쪽이 한다.
// 모듈을 복제해 캐릭터에 덧붙였으면 참. 모듈이 없거나 캐릭터가 없거나 그룹이면 아무것도 하지 않고 거짓.
export function applyModuleToCharacter(
    selected: RisuModule | null,
    currentChar: character | groupChat | null | undefined
): boolean {
    const module = safeStructuredClone(selected)
    if (!module) {
        return false
    }

    if (!currentChar) {
        return false
    }
    if (currentChar.type === 'group') {
        return false
    }

    if (module.lorebook) {
        for (const lore of module.lorebook) {
            currentChar.globalLore.push(lore)
        }
    }
    if (module.regex) {
        for (const regex of module.regex) {
            currentChar.customscript.push(regex)
        }
    }
    if (module.trigger) {
        for (const trigger of module.trigger) {
            currentChar.triggerscript.push(trigger)
        }
    }
    return true
}

export interface ModuleDisplayState {
    // 원본이 HideIconStore 에 넣는 값
    hideIcon: boolean
    // 원본이 moduleBackgroundEmbedding 에 넣는 값. 빈 문자열이면 원본은 스토어를 건드리지 않는다.
    backgroundEmbedding: string
}

// 원본: reference/src/ts/process/modules.ts:557-588 (moduleUpdate 가 모듈에서 계산하는 부분. 스토어에 넣는 일은 부르는 쪽이 한다)
// characterHideChatIcon 은 원본의 getCurrentCharacter()?.hideChatIcon
export function computeModuleDisplayState(modules: ModuleList, characterHideChatIcon: boolean | undefined): ModuleDisplayState {
    let moduleHideIcon = false
    let backgroundEmbedding = ''
    modules.forEach((module) => {
        if (!module) {
            return
        }

        if (module.hideIcon) {
            moduleHideIcon = true
        }
        if (module.backgroundEmbedding) {
            backgroundEmbedding += '\n' + module.backgroundEmbedding + '\n'
        }
    })
    return {
        hideIcon: characterHideChatIcon || moduleHideIcon,
        backgroundEmbedding,
    }
}

// 원본: reference/src/ts/process/modules.ts:559-561,583-586 (켜진 모듈 id 를 '-' 로 이은 값. 직전 값과 다르면 원본은 화면 새로고침 표시를 올린다)
// 원본은 비어 있는 항목을 건너뛰지 않는다(비어 있으면 TypeError).
export function moduleListKey(modules: RisuModule[]): string {
    return modules.map((m) => m.id).join('-')
}
