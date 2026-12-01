import { describe, expect, it, vi } from 'vitest'
import type { character } from './character'
import { createBlankChar } from './characterLookup'
import {
    convertCharacterToModule,
    convertCharacterToPersona,
    convertModuleToCharacter,
    convertModuleToPersona,
    convertPersonaToCharacter,
    convertPersonaToModule,
} from './interchange'
import type { loreBook } from './lorebook'
import type { RisuModule } from './module'
import type { RisuPersona } from './persona'

// 기대값은 reference/src/ts/interchangeability.ts 를 읽고 손으로 적었다.
function counter(prefix = 'id') {
    let n = 0
    return () => `${prefix}${++n}`
}

function lore(content: string, comment = ''): loreBook {
    return { key: '', secondkey: '', insertorder: 0, comment, content, mode: 'constant', alwaysActive: true, selective: false }
}

describe('convertModuleToCharacter', () => {
    it('기본 필드 옮기기와 빈 값 기본값', () => {
        const m: RisuModule = { id: 'm1', name: 'Mod', description: 'Notes' }
        const c = convertModuleToCharacter(m, () => 'cid')
        expect(c.name).toBe('Mod')
        expect(c.creatorNotes).toBe('Notes')
        expect(c.chaId).toBe('cid')
        expect(c.globalLore).toEqual([])
        expect(c.customscript).toEqual([])
        // 빈 캐릭터의 기본 트리거 두 개가 아니라 모듈의 trigger || [] 로 덮어쓴다
        expect(c.triggerscript).toEqual([])
        expect(c.lowLevelAccess).toBe(false)
        expect(c.hideChatIcon).toBe(false)
        expect(c.backgroundHTML).toBe('')
        expect(c.additionalAssets).toEqual([])
        expect(c.moduleNamespace).toBeUndefined()
        expect(c.customModuleToggle).toBe('')
        expect(c.image).toBe('')
    })

    it('값이 있으면 그대로 옮긴다', () => {
        const m: RisuModule = {
            id: 'm1', name: 'Mod', description: 'D',
            lorebook: [lore('plain', 'a')],
            regex: [{ comment: 'r', in: 'a', out: 'b', type: 'editinput' }],
            trigger: [{ comment: 't', type: 'manual', conditions: [], effect: [] }],
            lowLevelAccess: true, hideIcon: true, backgroundEmbedding: '<b>', assets: [['n', 'u', 'e']],
            namespace: 'ns', customModuleToggle: 'tog', icon: 'img',
        }
        const c = convertModuleToCharacter(m, () => 'cid')
        expect(c.globalLore).toEqual([lore('plain', 'a')])
        expect(c.customscript).toEqual(m.regex)
        expect(c.triggerscript).toEqual(m.trigger)
        expect(c.lowLevelAccess).toBe(true)
        expect(c.hideChatIcon).toBe(true)
        expect(c.backgroundHTML).toBe('<b>')
        expect(c.additionalAssets).toEqual([['n', 'u', 'e']])
        expect(c.moduleNamespace).toBe('ns')
        expect(c.customModuleToggle).toBe('tog')
        expect(c.image).toBe('img')
        // 결과는 복제본이다
        expect(c.globalLore).not.toBe(m.lorebook)
        expect(c.globalLore[0]).not.toBe(m.lorebook![0])
    })

    it('character_desc 표지는 desc 로 옮기고 항목에서 뺀다', () => {
        const m: RisuModule = {
            id: 'm', name: 'n', description: '',
            lorebook: [lore('@@indicator character_desc\n\n  Hello world  '), lore('keep')],
        }
        const c = convertModuleToCharacter(m, () => 'x')
        expect(c.desc).toBe('Hello world')
        expect(c.globalLore.map((l) => l.content)).toEqual(['keep'])
    })

    it('replace_global_note 와 옛 표지 phi', () => {
        const a = convertModuleToCharacter({
            id: 'm', name: 'n', description: '',
            lorebook: [lore('@@indicator replace_global_note\n\nG note ')],
        }, () => 'x')
        expect(a.replaceGlobalNote).toBe('G note')
        expect(a.globalLore).toEqual([])

        const b = convertModuleToCharacter({
            id: 'm', name: 'n', description: '',
            lorebook: [lore('@@indicator phi   old note')],
        }, () => 'x')
        expect(b.replaceGlobalNote).toBe('old note')
        expect(b.globalLore).toEqual([])

        // startsWith 는 'phi' 로 시작하는 모든 글자에 걸리고, 정규식은 'phi' 까지만 지운다
        const c = convertModuleToCharacter({
            id: 'm', name: 'n', description: '',
            lorebook: [lore('@@indicator phiX')],
        }, () => 'x')
        expect(c.replaceGlobalNote).toBe('X')
    })

    it('character_first_message 표지: FM 과 FM_alt', () => {
        const m: RisuModule = {
            id: 'm', name: 'n', description: '',
            lorebook: [
                lore('@@indicator character_first_message\n\n<FM>\n Hi \n</FM>\n<FM_alt>\nA\n</FM_alt>\n<FM_alt>\n B \n</FM_alt>'),
            ],
        }
        const c = convertModuleToCharacter(m, () => 'x')
        expect(c.firstMessage).toBe('Hi')
        expect(c.alternateGreetings).toEqual(['A', 'B'])
        expect(c.globalLore).toEqual([])
    })

    it('FM 이 없어도 alternateGreetings 는 빈 배열로 덮어쓰고 firstMessage 는 그대로 둔다', () => {
        const m: RisuModule = {
            id: 'm', name: 'n', description: '',
            lorebook: [lore('@@indicator character_first_message\n\nnothing')],
        }
        const c = convertModuleToCharacter(m, () => 'x')
        expect(c.firstMessage).toBe('')
        expect(c.alternateGreetings).toEqual([])
        expect(c.globalLore).toEqual([])
    })

    it('표지가 연달아 있어도 다음 항목을 건너뛰지 않는다', () => {
        const m: RisuModule = {
            id: 'm', name: 'n', description: '',
            lorebook: [
                lore('@@indicator character_desc\n\nD'),
                lore('@@indicator replace_global_note\n\nN'),
                lore('after'),
            ],
        }
        const c = convertModuleToCharacter(m, () => 'x')
        expect(c.desc).toBe('D')
        expect(c.replaceGlobalNote).toBe('N')
        expect(c.globalLore.map((l) => l.content)).toEqual(['after'])
    })

    it('MCP 모듈은 오류, 식별자는 빈 캐릭터를 만들며 한 번 쓰인다', () => {
        const newId = vi.fn(() => 'x')
        expect(() => convertModuleToCharacter({ id: 'm', name: 'n', description: '', mcp: { url: 'http://a' } }, newId))
            .toThrow('MCP modules are not supported for character conversion.')
        expect(newId).toHaveBeenCalledTimes(1)
    })
})

describe('convertCharacterToModule', () => {
    it('표지 항목이 없는 캐릭터', () => {
        const c = createBlankChar(() => 'cid')
        c.name = 'Ch'
        c.creatorNotes = 'cn'
        c.image = 'pic'
        c.moduleNamespace = 'ns'
        c.customModuleToggle = 'tg'
        c.backgroundHTML = 'bg'
        c.lowLevelAccess = true
        c.hideChatIcon = true
        c.additionalAssets = [['a', 'b', 'c']]
        const m = convertCharacterToModule(c, () => 'mid')
        expect(m).toEqual({
            name: 'Ch', description: 'cn', lorebook: [], regex: [], trigger: c.triggerscript,
            lowLevelAccess: true, hideIcon: true, backgroundEmbedding: 'bg', assets: [['a', 'b', 'c']],
            namespace: 'ns', customModuleToggle: 'tg', id: 'mid', icon: 'pic',
        })
    })

    it('desc, 첫 메시지, 글로벌 노트 항목의 내용과 순서', () => {
        const c = createBlankChar(() => 'cid')
        c.globalLore = [lore('existing', 'e')]
        c.desc = 'DESC'
        c.firstMessage = 'FIRST'
        c.alternateGreetings = ['A1', 'A2']
        c.replaceGlobalNote = 'NOTE'
        const m = convertCharacterToModule(c, () => 'mid')
        expect(m.lorebook).toEqual([
            lore('existing', 'e'),
            { key: '', secondkey: '', insertorder: 0, comment: 'From Character Description', content: '@@indicator character_desc\n\nDESC', mode: 'constant', alwaysActive: true, selective: false },
            { key: '', secondkey: '', insertorder: 0, comment: 'From First Messages', content: '@@indicator character_first_message\n\n<FM>\nFIRST\n</FM>\n<FM_alt>\nA1\n</FM_alt>\n<FM_alt>\nA2\n</FM_alt>', mode: 'constant', alwaysActive: false, selective: false },
            { key: '', secondkey: '', insertorder: 0, comment: 'From Global Note Replacement', content: '@@indicator replace_global_note\n\nNOTE', mode: 'constant', alwaysActive: true, selective: false },
        ])
        // 원본 캐릭터의 로어북은 건드리지 않는다
        expect(c.globalLore).toHaveLength(1)
    })

    it('firstMessage 는 비고 대체 인사만 있어도 첫 메시지 항목을 만든다', () => {
        const c = createBlankChar(() => 'cid')
        c.alternateGreetings = ['Z']
        const m = convertCharacterToModule(c, () => 'mid')
        expect(m.lorebook).toHaveLength(1)
        expect(m.lorebook![0].content).toBe('@@indicator character_first_message\n\n<FM>\n\n</FM>\n<FM_alt>\nZ\n</FM_alt>')
    })

    it('alternateGreetings 가 없으면 빈 배열로 채운다(원본이 인자를 바꾼다)', () => {
        const c = createBlankChar(() => 'cid')
        c.firstMessage = 'F'
        delete (c as Partial<character>).alternateGreetings
        const m = convertCharacterToModule(c, () => 'mid')
        expect(c.alternateGreetings).toEqual([])
        expect(m.lorebook![0].content).toBe('@@indicator character_first_message\n\n<FM>\nF\n</FM>')
    })

    it('globalLore 가 없으면 빈 로어북', () => {
        const c = createBlankChar(() => 'cid')
        delete (c as Partial<character>).globalLore
        const m = convertCharacterToModule(c, () => 'mid')
        expect(m.lorebook).toEqual([])
    })
})

describe('캐릭터 - 모듈 왕복', () => {
    it('desc, 첫 메시지, 대체 인사, 글로벌 노트, 일반 로어가 돌아온다', () => {
        const c = createBlankChar(() => 'cid')
        c.name = 'Round'
        c.creatorNotes = 'notes'
        c.desc = 'Description'
        c.firstMessage = 'Hello'
        c.alternateGreetings = ['g1', 'g2']
        c.replaceGlobalNote = 'GN'
        c.globalLore = [lore('lore1', 'l1')]
        const back = convertModuleToCharacter(convertCharacterToModule(c, () => 'mid'), () => 'cid2')
        expect(back.name).toBe('Round')
        expect(back.creatorNotes).toBe('notes')
        expect(back.desc).toBe('Description')
        expect(back.firstMessage).toBe('Hello')
        expect(back.alternateGreetings).toEqual(['g1', 'g2'])
        expect(back.replaceGlobalNote).toBe('GN')
        expect(back.globalLore).toEqual([lore('lore1', 'l1')])
        expect(back.chaId).toBe('cid2')
    })

    it('모든 값이 비어 있으면 표지 항목이 생기지 않는다', () => {
        const c = createBlankChar(() => 'cid')
        const m = convertCharacterToModule(c, () => 'mid')
        expect(m.lorebook).toEqual([])
    })
})

describe('convertPersonaToCharacter', () => {
    it('모듈이 없는 페르소나', () => {
        const newId = counter('c')
        const p: RisuPersona = { name: 'P', icon: 'ic', personaPrompt: 'prompt' }
        const c = convertPersonaToCharacter(p, newId)
        expect(c.name).toBe('P')
        expect(c.image).toBe('ic')
        expect(c.largePortrait).toBe(false)
        expect(c.creatorNotes).toBe('')
        expect(c.desc).toBe('prompt')
        expect(c.chaId).toBe('c1')
    })

    it('note 와 largePortrait 를 옮긴다', () => {
        const c = convertPersonaToCharacter({ name: 'P', icon: 'ic', personaPrompt: 'x', note: 'nt', largePortrait: true }, () => 'i')
        expect(c.creatorNotes).toBe('nt')
        expect(c.largePortrait).toBe(true)
    })

    it('내장 모듈이 있으면 모듈 변환 결과 위에 덮어쓴다(식별자는 두 번 쓰인다)', () => {
        const newId = counter('c')
        const embedded: RisuModule = {
            id: '$embedded', name: 'EmbName', description: 'emb desc',
            lorebook: [lore('@@indicator character_desc\n\nEmbDesc'), lore('keep')],
            namespace: 'ns',
        }
        const p: RisuPersona = { name: 'P', icon: 'ic', personaPrompt: 'persona prompt', embeddedModule: embedded }
        const c = convertPersonaToCharacter(p, newId)
        expect(c.name).toBe('P')
        expect(c.desc).toBe('persona prompt')
        expect(c.creatorNotes).toBe('')
        expect(c.moduleNamespace).toBe('ns')
        expect(c.globalLore.map((l) => l.content)).toEqual(['keep'])
        expect(c.chaId).toBe('c2')
    })
})

describe('convertCharacterToPersona', () => {
    it('필드와 내장 모듈', () => {
        const c = createBlankChar(() => 'cid')
        c.name = 'N'
        c.image = 'im'
        c.desc = 'dd'
        c.creatorNotes = 'cn'
        const p = convertCharacterToPersona(c, () => 'mid')
        expect(p.name).toBe('N')
        expect(p.icon).toBe('im')
        expect(p.personaPrompt).toBe('dd')
        expect(p.note).toBe('cn')
        expect(p.embeddedModule!.id).toBe('mid')
        expect(p.embeddedModule!.name).toBe('N')
        // desc 가 있으므로 모듈에 표지 항목이 생긴다
        expect(p.embeddedModule!.lorebook!.map((l) => l.comment)).toEqual(['From Character Description'])
    })

    it('image 가 없으면 icon 도 undefined', () => {
        const c = createBlankChar(() => 'cid')
        expect(convertCharacterToPersona(c, () => 'mid').icon).toBeUndefined()
    })
})

describe('convertPersonaToModule', () => {
    it('내장 모듈이 없으면 새 모듈', () => {
        const newId = vi.fn(() => 'mid')
        const m = convertPersonaToModule({ name: 'P', icon: '', personaPrompt: 'PP', note: 'nn' }, newId)
        expect(m).toEqual({
            name: 'P', description: 'nn', id: 'mid',
            lorebook: [{ key: '', secondkey: '', insertorder: 0, comment: 'From Persona Prompt', content: '@@indicator persona\n\nPP', mode: 'constant', alwaysActive: true, selective: false }],
        })
        expect(newId).toHaveBeenCalledTimes(1)
    })

    it('note 가 없으면 description 은 빈 문자열', () => {
        expect(convertPersonaToModule({ name: 'P', icon: '', personaPrompt: 'PP' }, () => 'i').description).toBe('')
    })

    it('내장 모듈이 있으면 그 복제본을 쓰고 로어북은 표지 항목 하나로 바뀐다', () => {
        const newId = vi.fn(() => 'unused')
        const embedded: RisuModule = { id: 'keepid', name: 'old', description: 'old', lorebook: [lore('other')], namespace: 'ns' }
        const m = convertPersonaToModule({ name: 'P', icon: '', personaPrompt: 'PP', note: 'N', embeddedModule: embedded }, newId)
        expect(m.id).toBe('keepid')
        expect(m.namespace).toBe('ns')
        expect(m.name).toBe('P')
        expect(m.description).toBe('N')
        expect(m.lorebook).toHaveLength(1)
        expect(m.lorebook![0].content).toBe('@@indicator persona\n\nPP')
        // 식별자 함수는 내장 모듈이 있어도 한 번 불린다(원본은 id: v4() 를 먼저 계산한다)
        expect(newId).toHaveBeenCalledTimes(1)
        // 원본 내장 모듈은 바뀌지 않는다
        expect(embedded.name).toBe('old')
        expect(embedded.lorebook).toHaveLength(1)
        expect(embedded.lorebook![0].content).toBe('other')
    })
})

describe('convertModuleToPersona', () => {
    it('persona 표지를 personaPrompt 로 옮기고 내장 모듈에서 뺀다', () => {
        const m: RisuModule = {
            id: 'real', name: 'ModName', description: 'desc',
            lorebook: [lore('a'), lore('@@indicator persona\n\n  The prompt \n'), lore('b')],
        }
        const p = convertModuleToPersona(m)
        expect(p.name).toBe('ModName')
        expect(p.icon).toBe('')
        expect(p.personaPrompt).toBe('The prompt')
        expect(p.note).toBeUndefined()
        expect(p.embeddedModule!.id).toBe('$embedded')
        expect(p.embeddedModule!.lorebook!.map((l) => l.content)).toEqual(['a', 'b'])
        // 원본 모듈은 건드리지 않는다
        expect(m.id).toBe('real')
        expect(m.lorebook).toHaveLength(3)
    })

    it('lorebook 이 없으면 빈 배열이 되고 personaPrompt 는 빈 문자열', () => {
        const p = convertModuleToPersona({ id: 'x', name: 'N', description: '' })
        expect(p.embeddedModule!.lorebook).toEqual([])
        expect(p.personaPrompt).toBe('')
    })

    it('persona 표지가 여러 개면 뒤의 것이 이긴다', () => {
        const p = convertModuleToPersona({
            id: 'x', name: 'N', description: '',
            lorebook: [lore('@@indicator persona\n\nfirst'), lore('@@indicator persona\n\nsecond')],
        })
        expect(p.personaPrompt).toBe('second')
        expect(p.embeddedModule!.lorebook).toEqual([])
    })
})

describe('페르소나 - 모듈 왕복', () => {
    it('이름과 프롬프트가 돌아오고 note 는 description 에만 남는다', () => {
        const p: RisuPersona = { name: 'P', icon: 'ic', personaPrompt: 'PP', note: 'NN' }
        const m = convertPersonaToModule(p, () => 'mid')
        const back = convertModuleToPersona(m)
        expect(back.name).toBe('P')
        expect(back.personaPrompt).toBe('PP')
        expect(back.icon).toBe('')
        expect(back.note).toBeUndefined()
        expect(back.embeddedModule!.description).toBe('NN')
        expect(back.embeddedModule!.id).toBe('$embedded')
    })
})
