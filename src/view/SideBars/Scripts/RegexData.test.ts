import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../app/session/actions'
import type { ActionRegistry } from '../../../app/session/actions'
import { createRunner, registerParentActions } from '../../../app/actions/core/parentActions.testkit'
import { createTestSession } from '../../../app/session/session.testkit'
import {
    REGEX_DATA, REGEX_DATA_ACTION as A, regexDataLocalState, registerRegexDataActions,
} from '../../../app/actions/SideBars/Scripts/RegexDataActions'
import type { RegexListSource } from '../../../app/actions/SideBars/Scripts/RegexListActions'
import type { Database } from '../../../domain/database'
import type { customscript } from '../../../domain/script'
import { languageFor } from '../../../shared/lang'
import { accordionLocalState } from '../../../app/actions/UI/AccordionActions'
import { createTestView } from '../../core/view.testkit'
import { safeInstance } from '../../UI/Accordion'
import { RegexData } from './RegexData'

// 기대값은 원본 reference/src/lib/SideBars/Scripts/RegexData.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarRegexData.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

const SOURCE: RegexListSource = { kind: 'global' }

function script(over: Partial<customscript> = {}): customscript {
    return { comment: 'My Script', in: 'a', out: 'b', type: 'editinput', ...over }
}

function dbWith(value: customscript): Database {
    return {
        language: 'en', hotkeys: [], characters: [], modules: [],
        globalscript: [value], presetRegex: [],
    } as unknown as Database
}

async function render(value: customscript, extra: { open?: boolean, accordionOpen?: boolean } = {}) {
    const t = createTestView({ db: dbWith(value) as never })
    if (extra.open) {
        regexDataLocalState(t.session.local, SOURCE, 0).open.set(true)
    }
    if (extra.accordionOpen) {
        accordionLocalState(t.session.local, safeInstance(`regex-flags-${JSON.stringify([SOURCE, 0])}`)).open.set(true)
    }
    const got = body((await RegexData({ value, idx: 0, source: SOURCE, dragDisabled: true }, t.ctx)).html)
    return { t, got }
}

function setup(value: customscript) {
    const t = createTestSession({ db: dbWith(value) })
    const registry: ActionRegistry = createActionRegistry({ logger: t.logger })
    registerRegexDataActions(registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
    const parent = registerParentActions(registry, ['onOpen', 'onClose', 'onRemove'])
    const run = createRunner(registry, t.session)
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const dbScript = () => (t.db.globalscript as customscript[])[0]
    return { ...t, registry, parent, run, changed, dbScript }
}

describe('RegexData 화면', () => {
    it('닫힘: 머리 줄만, 이름이 비면 Unnamed Script', async () => {
        const { got } = await render(script({ comment: '' }))
        expect(got).toContain('data-risu-idx="0"')
        expect(got).toContain('<span>Unnamed Script</span>')
        expect(got).not.toContain('seperator')
    })

    it('머리 줄: 이름과 지우기 단추, 범위 class 는 원본이 단 요소에만', async () => {
        const { got } = await render(script())
        expect(got).toContain('<span>My Script</span>')
        expect(got).toContain('class="endflex valuer border-borderc svelte-16lerlb"')
        expect(got).toContain('class="valuer svelte-16lerlb"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/RegexData.svelte#toggleOpen"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/RegexData.svelte#remove"')
    })

    it('열림: 이름·종류·IN·OUT·Custom Flag 칸, ableFlag 가 거짓이면 FLAGS 가 없다', async () => {
        const { got } = await render(script(), { open: true })
        expect(got).toContain('class="seperator p-2 svelte-16lerlb"')
        expect(got).toContain('>Name</span>')
        expect(got).toContain('>Modification Type</span>')
        expect(got).toContain('>IN:</span>')
        expect(got).toContain('>OUT:</span>')
        expect(got).toContain('>Custom Flag</span>')
        expect(got).not.toContain('>FLAGS</span>')
        expect(got).toContain('data-act-input="lib/SideBars/Scripts/RegexData.svelte#setField"')
        expect(got).toContain('data-act-change="lib/SideBars/Scripts/RegexData.svelte#reloadGuiOnCommentChange"')
    })

    it('종류 칸: 여섯 선택지와 지금 값이 골라진다', async () => {
        const { got } = await render(script({ type: 'editoutput' }), { open: true })
        expect(got).toContain('>Modify Input</option>')
        expect(got).toContain('>Modify Output</option>')
        expect(got).toContain('>Modify Request Data</option>')
        expect(got).toContain('>Modify Display</option>')
        expect(got).toContain('>Edit Translation Display</option>')
        expect(got).toContain('>Disabled</option>')
        expect(got).toMatch(/<option value="editoutput" class="bg-darkbg appearance-none" selected="">/)
    })

    it('ableFlag 가 참이면 FLAGS 접이식 칸과 플래그 단추·순서 칸', async () => {
        const { got } = await render(script({ ableFlag: true, flag: 'g' }), { open: true, accordionOpen: true })
        expect(got).toContain('>FLAGS</span>')
        expect(got).toContain('>Normal Flag</span>')
        expect(got).toContain('>Order Flag</span>')
        expect(got).toContain('>Global (g)</span>')
        expect(got).toContain('>Case Insensitive (i)</span>')
        expect(got).toContain('>Move Top</span>')
        expect(got).toContain('>No Newline Subfix</span>')
        expect(got).toContain('type="number"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/RegexData.svelte#toggleFlag"')
        expect(got).toContain('data-act-change="lib/UI/GUI/NumberInput.svelte#change"')
        expect(got).toContain('&quot;name&quot;:&quot;lib/SideBars/Scripts/RegexData.svelte#changeOrder&quot;')
    })

    it('플래그 체크 표시: 켜진 플래그만 text-textcolor, 나머지는 text-textcolor2', async () => {
        const { got } = await render(script({ ableFlag: true, flag: 'g<move_top>' }), { open: true, accordionOpen: true })
        expect(got).toMatch(/<button class="w-full bg-darkbg border-darkborderc text-sm py-1 border-r-1 border-b-1 text-textcolor"[\s\S]*?<span>Global \(g\)<\/span>/)
        expect(got).toMatch(/<button class="w-full bg-darkbg border-darkborderc text-sm py-1 border-b-1 text-textcolor"[\s\S]*?<span>Move Top<\/span>/)
        expect(got).toMatch(/<button class="w-full bg-darkbg border-darkborderc text-sm py-1 border-b-1 text-textcolor2"[\s\S]*?<span>Case Insensitive \(i\)<\/span>/)
    })

    it('순서 칸의 지금 값은 <order N> 의 N 이다', async () => {
        const { got } = await render(script({ ableFlag: true, flag: '<order 3>' }), { open: true, accordionOpen: true })
        expect(got).toMatch(/type="number"[^>]*value="3"/)
    })

    it('플래그 단추에는 범위 class 를 달지 않는다(원본 svelte 와 같다)', async () => {
        const { got } = await render(script({ ableFlag: true, flag: 'g' }), { open: true, accordionOpen: true })
        const flagButton = got.match(/<button class="w-full bg-darkbg[^"]*"[^>]*><span>Global \(g\)<\/span>/)?.[0] ?? ''
        expect(flagButton).not.toBe('')
        expect(flagButton).not.toContain('svelte-16lerlb')
    })
})

describe('RegexData 동작', () => {
    it('toggleOpen: 열고 닫으며 onOpen·onClose 를 부른다(86-96행)', async () => {
        const s = setup(script())
        await s.run(A.toggleOpen, { source: SOURCE, idx: 0, onOpen: s.parent.ref('onOpen'), onClose: s.parent.ref('onClose') })
        expect(regexDataLocalState(s.session.local, SOURCE, 0).open.get()).toBe(true)
        expect(s.parent.events.map((e) => e.name)).toEqual(['onOpen'])
        await s.run(A.toggleOpen, { source: SOURCE, idx: 0, onOpen: s.parent.ref('onOpen'), onClose: s.parent.ref('onClose') })
        expect(regexDataLocalState(s.session.local, SOURCE, 0).open.get()).toBe(false)
        expect(s.parent.events.map((e) => e.name)).toEqual(['onOpen', 'onClose'])
    })

    it('remove: 확인을 받으면 닫혀 있을 때 onClose 뒤 onRemove 를 부른다(97-107행)', async () => {
        const s = setup(script({ comment: 'X' }))
        const confirms: string[] = []
        s.session.dialog.alertConfirm = async (msg: string) => { confirms.push(msg); return true }
        await s.run(A.remove, { source: SOURCE, idx: 0, onRemove: s.parent.ref('onRemove'), onClose: s.parent.ref('onClose') })
        expect(confirms).toEqual(['Do you really want to remove: X'])
        expect(s.parent.events.map((e) => e.name)).toEqual(['onClose', 'onRemove'])
    })

    it('remove: 확인을 거절하면 아무것도 부르지 않는다', async () => {
        const s = setup(script())
        s.session.dialog.alertConfirm = async () => false
        await s.run(A.remove, { source: SOURCE, idx: 0, onRemove: s.parent.ref('onRemove'), onClose: s.parent.ref('onClose') })
        expect(s.parent.events).toEqual([])
    })

    it('setField: comment·in·out·type 을 고친다(112-131행)', async () => {
        const s = setup(script())
        await s.run(A.setField, { source: SOURCE, idx: 0, field: 'comment' }, 'New')
        expect(s.dbScript().comment).toBe('New')
        await s.run(A.setField, { source: SOURCE, idx: 0, field: 'in' }, 'in2')
        expect(s.dbScript().in).toBe('in2')
        await s.run(A.setField, { source: SOURCE, idx: 0, field: 'out' }, 'out2')
        expect(s.dbScript().out).toBe('out2')
        await s.run(A.setField, { source: SOURCE, idx: 0, field: 'type' }, 'editoutput')
        expect(s.dbScript().type).toBe('editoutput')
        expect(s.changed).toContain('DBState.globalscript')
    })

    it('setField: 목록에 없는 칸은 거절하고, 맞지 않는 종류는 바꾸지 않는다', async () => {
        const s = setup(script())
        expect((await s.run(A.setField, { source: SOURCE, idx: 0, field: 'flag' }, 'g')).status).toBe('rejected')
        expect((await s.run(A.setField, { source: SOURCE, idx: 0, field: 'nope' }, 'x')).status).toBe('rejected')
        await s.run(A.setField, { source: SOURCE, idx: 0, field: 'type' }, 'weird')
        expect(s.dbScript().type).toBe('editinput')
        await s.run(A.setField, { source: SOURCE, idx: 0, field: 'comment' }, 3)
        expect(s.dbScript().comment).toBe('My Script')
    })

    it('reloadGuiOnCommentChange·reloadGuiOnOutInput: ReloadGUIPointer 를 1 올린다(112-114, 129-131행)', async () => {
        const s = setup(script())
        const before = s.session.stores.ReloadGUIPointer.get()
        await s.run(A.reloadGuiOnCommentChange, null, 'x')
        expect(s.session.stores.ReloadGUIPointer.get()).toBe(before + 1)
        await s.run(A.reloadGuiOnOutInput, null, null)
        expect(s.session.stores.ReloadGUIPointer.get()).toBe(before + 2)
    })

    it('toggleFlag: 켜고 끈다(144-146행)', async () => {
        const s = setup(script({ ableFlag: true, flag: 'g' }))
        await s.run(A.toggleFlag, { source: SOURCE, idx: 0, flag: 'i' })
        expect(s.dbScript().flag).toBe('gi')
        await s.run(A.toggleFlag, { source: SOURCE, idx: 0, flag: 'g' })
        expect(s.dbScript().flag).toBe('i')
        await s.run(A.toggleFlag, { source: SOURCE, idx: 0, flag: '<move_top>' })
        expect(s.dbScript().flag).toBe('i<move_top>')
        expect((await s.run(A.toggleFlag, { source: SOURCE, idx: 0, flag: 'zz' })).status).toBe('rejected')
    })

    it('changeOrder: <order N> 을 바꾸거나 더한다(154-156행)', async () => {
        const s = setup(script({ ableFlag: true, flag: 'g' }))
        await s.run(A.changeOrder, { source: SOURCE, idx: 0 }, '3')
        expect(s.dbScript().flag).toBe('g<order 3>')
        await s.run(A.changeOrder, { source: SOURCE, idx: 0 }, '-2')
        expect(s.dbScript().flag).toBe('g<order -2>')
    })

    it('setAbleFlag: ableFlag 를 넣고 flag 가 비면 g 로 채운다(161-165행)', async () => {
        const s = setup(script({ ableFlag: false, flag: '' }))
        await s.run(A.setAbleFlag, { source: SOURCE, idx: 0 }, true)
        expect(s.dbScript().ableFlag).toBe(true)
        expect(s.dbScript().flag).toBe('g')
        await s.run(A.setAbleFlag, { source: SOURCE, idx: 0 }, false)
        expect(s.dbScript().ableFlag).toBe(false)
        expect(s.dbScript().flag).toBe('g')
    })

    it('프리셋·모듈·캐릭터 출처의 스크립트를 고친다', async () => {
        const preset = createTestSession({ db: { language: 'en', hotkeys: [], characters: [], modules: [], globalscript: [], presetRegex: [script()] } as unknown as Database })
        const presetRegistry = createActionRegistry({ logger: preset.logger })
        registerRegexDataActions(presetRegistry, { logger: preset.logger, getDatabase: () => preset.db, getLanguage: () => languageFor('en') })
        await createRunner(presetRegistry, preset.session)(A.setField, { source: { kind: 'preset' }, idx: 0, field: 'comment' }, 'P')
        expect((preset.db.presetRegex as customscript[])[0].comment).toBe('P')

        const module = createTestSession({ db: { language: 'en', hotkeys: [], characters: [], modules: [{ id: 'm1', regex: [script()] }], globalscript: [], presetRegex: [] } as unknown as Database })
        const moduleRegistry = createActionRegistry({ logger: module.logger })
        registerRegexDataActions(moduleRegistry, { logger: module.logger, getDatabase: () => module.db, getLanguage: () => languageFor('en') })
        await createRunner(moduleRegistry, module.session)(A.setField, { source: { kind: 'module', id: 'm1' }, idx: 0, field: 'comment' }, 'M')
        expect((module.db.modules[0].regex as customscript[])[0].comment).toBe('M')

        const character = createTestSession({ db: { language: 'en', hotkeys: [], characters: [{ type: 'character', customscript: [script()] }], modules: [], globalscript: [], presetRegex: [] } as unknown as Database })
        character.session.stores.selectedCharID.set(0)
        const characterRegistry = createActionRegistry({ logger: character.logger })
        registerRegexDataActions(characterRegistry, { logger: character.logger, getDatabase: () => character.db, getLanguage: () => languageFor('en') })
        await createRunner(characterRegistry, character.session)(A.setField, { source: { kind: 'character' }, idx: 0, field: 'comment' }, 'C')
        expect((character.db.characters[0].customscript as customscript[])[0].comment).toBe('C')
    })
})
