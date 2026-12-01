// 모듈, 캐릭터, 페르소나 사이의 변환.
import { safeStructuredClone } from '../shared/clone'
import type { character } from './character'
import { createBlankChar } from './characterLookup'
import type { RisuModule } from './module'
import type { RisuPersona } from './persona'

// 원본: reference/src/ts/interchangeability.ts:6-53
// 식별자는 newId 로 받는다(빈 캐릭터의 chaId 에 쓴다).
export function convertModuleToCharacter(m: RisuModule, newId: () => string): character {
    const char = createBlankChar(newId)

    if (m.mcp) {
        throw new Error('MCP modules are not supported for character conversion.')
    }

    char.name = m.name
    char.creatorNotes = m.description
    char.globalLore = safeStructuredClone(m.lorebook || [])
    char.customscript = m.regex || []
    char.triggerscript = m.trigger || []
    char.lowLevelAccess = m.lowLevelAccess || false
    char.hideChatIcon = m.hideIcon || false
    char.backgroundHTML = m.backgroundEmbedding || ''
    char.additionalAssets = m.assets || []
    char.moduleNamespace = m.namespace
    char.customModuleToggle = m.customModuleToggle || ''
    char.image = m.icon || ''

    for (let i = 0; i < char.globalLore.length; i++) {
        const lore = safeStructuredClone(char.globalLore[i])
        if (lore.content.startsWith('@@indicator replace_global_note') || lore.content.startsWith('@@indicator phi')) {
            // Backward compat: pre-rename modules stored global notes under the '@@indicator phi' marker
            char.replaceGlobalNote = lore.content.replace(/^@@indicator\s+(?:replace_global_note|phi)/, '').trim()
            char.globalLore.splice(i, 1)
            i--
        }
        if (lore.content.startsWith('@@indicator character_desc')) {
            char.desc = lore.content.replace('@@indicator character_desc', '').trim()
            char.globalLore.splice(i, 1)
            i--
        }
        if (lore.content.startsWith('@@indicator character_first_message')) {
            const firstMsgContent = lore.content.replace('@@indicator character_first_message', '').trim()
            const fmMatch = firstMsgContent.match(/<FM>([\s\S]*?)<\/FM>/)
            if (fmMatch) {
                char.firstMessage = fmMatch[1].trim()
            }
            const altFmMatches = [...firstMsgContent.matchAll(/<FM_alt>([\s\S]*?)<\/FM_alt>/g)]
            char.alternateGreetings = altFmMatches.map(m => m[1].trim())
            char.globalLore.splice(i, 1)
            i--
        }
    }

    return safeStructuredClone(char)
}

// 원본: reference/src/ts/interchangeability.ts:55-120
// 모듈 id 는 newId 로 받는다.
export function convertCharacterToModule(c: character, newId: () => string): RisuModule {
    const mod: RisuModule = {
        name: c.name,
        description: c.creatorNotes,
        lorebook: c.globalLore,
        regex: c.customscript,
        trigger: c.triggerscript,
        lowLevelAccess: c.lowLevelAccess,
        hideIcon: c.hideChatIcon,
        backgroundEmbedding: c.backgroundHTML,
        assets: c.additionalAssets,
        namespace: c.moduleNamespace,
        customModuleToggle: c.customModuleToggle,
        id: newId(),
        icon: c.image
    }
    mod.lorebook = safeStructuredClone(mod.lorebook || [])

    if (c.desc) {
        mod.lorebook.push({
            key: '',
            secondkey: '',
            insertorder: 0,
            comment: 'From Character Description',
            content: `@@indicator character_desc\n\n${c.desc}`,
            mode: 'constant',
            alwaysActive: true,
            selective: false
        })
    }

    if (c.firstMessage || (c.alternateGreetings && c.alternateGreetings.length > 0)) {
        let firstMessages = `<FM>\n${c.firstMessage}\n</FM>`
        c.alternateGreetings ??= []
        for (let i = 0; i < c.alternateGreetings.length; i++) {
            firstMessages += `\n<FM_alt>\n${c.alternateGreetings[i]}\n</FM_alt>`
        }

        mod.lorebook.push({
            key: '',
            secondkey: '',
            insertorder: 0,
            comment: 'From First Messages',
            content: `@@indicator character_first_message\n\n${firstMessages}`,
            mode: 'constant',
            alwaysActive: false,
            selective: false
        })
    }

    if (c.replaceGlobalNote) {
        mod.lorebook.push({
            key: '',
            secondkey: '',
            insertorder: 0,
            comment: 'From Global Note Replacement',
            content: `@@indicator replace_global_note\n\n${c.replaceGlobalNote}`,
            mode: 'constant',
            alwaysActive: true,
            selective: false
        })
    }

    return safeStructuredClone(mod)
}

// 원본: reference/src/ts/interchangeability.ts:122-134
export function convertPersonaToCharacter(p: RisuPersona, newId: () => string): character {
    let char = createBlankChar(newId)

    if (p.embeddedModule) {
        char = convertModuleToCharacter(p.embeddedModule, newId)
    }
    char.name = p.name
    char.image = p.icon
    char.largePortrait = p.largePortrait || false
    char.creatorNotes = p.note || ''
    char.desc = p.personaPrompt
    return safeStructuredClone(char)
}

// 원본: reference/src/ts/interchangeability.ts:136-145
export function convertCharacterToPersona(c: character, newId: () => string): RisuPersona {
    const p: RisuPersona = {
        name: c.name,
        icon: c.image as string,
        personaPrompt: c.desc,
        note: c.creatorNotes,
        embeddedModule: convertCharacterToModule(c, newId)
    }
    return safeStructuredClone(p)
}

// 원본: reference/src/ts/interchangeability.ts:147-172
export function convertPersonaToModule(p: RisuPersona, newId: () => string): RisuModule {
    let baseModule: RisuModule = {
        name: '',
        description: '',
        id: newId()
    }

    if (p.embeddedModule) {
        baseModule = safeStructuredClone(p.embeddedModule)
    }

    baseModule.name = p.name
    baseModule.description = p.note || ''
    baseModule.lorebook = [{
        key: '',
        secondkey: '',
        insertorder: 0,
        comment: 'From Persona Prompt',
        content: `@@indicator persona\n\n${p.personaPrompt}`,
        mode: 'constant',
        alwaysActive: true,
        selective: false
    }]

    return baseModule
}

// 원본: reference/src/ts/interchangeability.ts:174-193
export function convertModuleToPersona(m: RisuModule): RisuPersona {
    const basePersona: RisuPersona = {
        name: '',
        icon: '',
        personaPrompt: '',
        embeddedModule: safeStructuredClone(m)
    }

    basePersona.name = m.name
    const embedded = basePersona.embeddedModule as RisuModule
    embedded.lorebook ??= []
    embedded.lorebook = embedded.lorebook.filter((a) => {
        if (a.content.startsWith('@@indicator persona')) {
            basePersona.personaPrompt = a.content.replace('@@indicator persona', '').trim()
            return false
        }
        return true
    })
    embedded.id = '$embedded'
    return safeStructuredClone(basePersona)
}
