import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../app/session/actions'
import type { ActionRegistry } from '../../../app/session/actions'
import { createRunner, registerParentActions } from '../../../app/actions/core/parentActions.testkit'
import { createTestSession } from '../../../app/session/session.testkit'
import { registerAccordionActions } from '../../../app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../../../app/actions/UI/GUI'
import { registerTextAreaInputActions } from '../../../app/session/textAreaInputActions'
import {
    REGEX_DRAG_TYPE, REGEX_LIST_ACTION as A, registerRegexListActions,
} from '../../../app/actions/SideBars/Scripts/RegexListActions'
import type { RegexListSource } from '../../../app/actions/SideBars/Scripts/RegexListActions'
import { REGEX_DATA_ACTION as D, registerRegexDataActions } from '../../../app/actions/SideBars/Scripts/RegexDataActions'
import type { Database } from '../../../domain/database'
import type { customscript } from '../../../domain/script'
import { languageFor } from '../../../shared/lang'
import { createTestView } from '../../core/view.testkit'
import { safeInstance } from '../../UI/Accordion'
import { RegexList } from './RegexList'

// 기대값은 원본 reference/src/lib/SideBars/Scripts/RegexList.svelte·RegexData.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarRegexList.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

const GLOBAL: RegexListSource = { kind: 'global' }

function script(over: Partial<customscript> = {}): customscript {
    return { comment: 'My Script', in: 'a', out: 'b', type: 'editinput', ...over }
}

function dbWith(scripts: customscript[]): Database {
    return { language: 'en', hotkeys: [], characters: [], globalscript: scripts, presetRegex: [], modules: [] } as unknown as Database
}

async function render(scripts: customscript[], extra: { buttons?: boolean, source?: RegexListSource } = {}) {
    const t = createTestView({ db: dbWith(scripts) as never })
    const got = body((await RegexList({ value: scripts, buttons: extra.buttons, source: extra.source ?? GLOBAL }, t.ctx)).html)
    return { t, got }
}

function setup(scripts: customscript[]) {
    const t = createTestSession({ db: dbWith(scripts) })
    const registry: ActionRegistry = createActionRegistry({ logger: t.logger })
    registerUiGuiActions(registry, { logger: t.logger })
    registerAccordionActions(registry, { logger: t.logger })
    registerTextAreaInputActions(registry, { logger: t.logger })
    const downloads: { name: string, data: Uint8Array }[] = []
    const picked: { name: string, data: Uint8Array }[] = []
    const env = {
        downloadFile: async (file: { name: string, data: Uint8Array }) => { downloads.push(file) },
        pickFiles: async () => picked,
    }
    registerRegexListActions(registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en'), getEnv: () => env })
    registerRegexDataActions(registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
    const parent = registerParentActions(registry, ['onOpen', 'onClose', 'onRemove'])
    const run = createRunner(registry, t.session)
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const dbScripts = () => t.db.globalscript
    return { ...t, registry, parent, run, changed, dbScripts, downloads, picked }
}

function measure(top: number, height: number) {
    return {
        clientWidth: 100, clientHeight: height, scrollWidth: 100, scrollHeight: height, scrollTop: 0, scrollLeft: 0,
        offsetWidth: 100, offsetHeight: height, offsetTop: top, offsetLeft: 0,
        left: 0, top, right: 100, bottom: top + height, width: 100, height,
    }
}

describe('RegexList 화면', () => {
    it('빈 목록: No Scripts, 단추 없음', async () => {
        const { got } = await render([])
        expect(got).toContain('No Scripts')
        expect(got).toContain('class="contain w-full max-w-full mt-2 flex flex-col p-3 border-selected border-1 bg-darkbg rounded-md"')
        expect(got).not.toContain('lucide-plus')
    })

    it('항목: RegexData 머리 줄(이름이 비면 Unnamed Script)', async () => {
        const { got } = await render([script({ comment: '' })])
        expect(got).toContain('data-risu-idx="0"')
        expect(got).toContain('<span>Unnamed Script</span>')
        expect(got).toContain('class="endflex valuer border-borderc svelte-16lerlb"')
        expect(got).toContain('class="valuer svelte-16lerlb"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/RegexData.svelte#toggleOpen"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/RegexData.svelte#remove"')
    })

    it('buttons 가 참이면 더하기·내려받기·가져오기 단추', async () => {
        const { got } = await render([], { buttons: true })
        expect(got).toContain('data-act="lib/SideBars/Scripts/RegexList.svelte#add"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/RegexList.svelte#exportRegex"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/RegexList.svelte#importRegex"')
        expect(got).toContain('lucide-plus')
        expect(got).toContain('lucide-download')
        expect(got).toContain('lucide-hard-drive-upload')
    })

    it('항목을 열면 이름·종류·IN·OUT 칸', async () => {
        const t = createTestView({ db: dbWith([script()]) as never })
        t.session.local.store('lib/SideBars/Scripts/RegexData.svelte', 'open', () => false, JSON.stringify([GLOBAL, 0])).set(true)
        const got = body((await RegexList({ value: [script()], source: GLOBAL }, t.ctx)).html)
        expect(got).toContain('class="seperator p-2 svelte-16lerlb"')
        expect(got).toContain('>Name</span>')
        expect(got).toContain('Modification Type')
        expect(got).toContain('>IN:</span>')
        expect(got).toContain('>OUT:</span>')
        expect(got).toContain('>Modify Input</option>')
        expect(got).toContain('>Custom Flag</span>')
    })

    it('ableFlag 이 참이면 FLAGS 접이식 칸(닫힘)이 나온다', async () => {
        const t = createTestView({ db: dbWith([script({ ableFlag: true, flag: 'g' })]) as never })
        t.session.local.store('lib/SideBars/Scripts/RegexData.svelte', 'open', () => false, JSON.stringify([GLOBAL, 0])).set(true)
        const got = body((await RegexList({ value: [script({ ableFlag: true, flag: 'g' })], source: GLOBAL }, t.ctx)).html)
        expect(got).toContain('>FLAGS</span>')
        expect(got).toContain('data-act="lib/UI/Accordion.svelte#toggle"')
        // 접이식 칸은 닫혀 있으면 안쪽(플래그 단추)을 그리지 않는다.
        expect(got).not.toContain('>Normal Flag</span>')
    })

    it('FLAGS 칸을 펼치면 플래그 단추들과 순서 칸', async () => {
        const t = createTestView({ db: dbWith([script({ ableFlag: true, flag: 'g' })]) as never })
        t.session.local.store('lib/SideBars/Scripts/RegexData.svelte', 'open', () => false, JSON.stringify([GLOBAL, 0])).set(true)
        const instance = safeInstance(`regex-flags-${JSON.stringify([GLOBAL, 0])}`)
        t.session.local.store('lib/UI/Accordion.svelte', 'open', () => false, instance).set(true)
        const got = body((await RegexList({ value: [script({ ableFlag: true, flag: 'g' })], source: GLOBAL }, t.ctx)).html)
        expect(got).toContain('>Normal Flag</span>')
        expect(got).toContain('>Order Flag</span>')
        expect(got).toContain('>Global (g)</span>')
        expect(got).toContain('data-act="lib/SideBars/Scripts/RegexData.svelte#toggleFlag"')
        expect(got).toContain('data-act-change="lib/UI/GUI/NumberInput.svelte#change"')
        expect(got).toContain('&quot;name&quot;:&quot;lib/SideBars/Scripts/RegexData.svelte#changeOrder&quot;')
    })
})

describe('RegexList 동작', () => {
    it('add: 기본 스크립트를 더한다(83-92행)', async () => {
        const s = setup([])
        await s.run(A.add, { source: GLOBAL })
        expect(s.dbScripts()).toEqual([{ comment: '', in: '', out: '', type: 'editinput' }])
        expect(s.changed).toContain('DBState.globalscript')
    })

    it('remove: 그 순번을 지운다(73-77행)', async () => {
        const s = setup([script({ comment: 'A' }), script({ comment: 'B' })])
        await s.run(A.remove, { source: GLOBAL, index: 0 })
        expect(s.dbScripts().map((x) => x.comment)).toEqual(['B'])
    })

    it('exportRegex: 파일을 내려받고 성공을 알린다(93-95행)', async () => {
        const s = setup([script()])
        const alerts: string[] = []
        s.session.dialog.alertNormal = (msg: string) => { alerts.push(msg) }
        await s.run(A.exportRegex, { source: GLOBAL })
        expect(s.downloads).toHaveLength(1)
        expect(s.downloads[0].name).toBe('regexscript_export.json')
        expect(alerts).toEqual([languageFor('en').successExport])
    })

    it('importRegex: 고른 파일의 스크립트를 더한다(96-98행)', async () => {
        const s = setup([script({ comment: 'A' })])
        const imported = JSON.stringify({ type: 'regex', data: [script({ comment: 'B' })] })
        s.picked.push({ name: 'x.json', data: new TextEncoder().encode(imported) })
        await s.run(A.importRegex, { source: GLOBAL })
        expect(s.dbScripts().map((x) => x.comment)).toEqual(['A', 'B'])
    })

    it('open·close: 열린 수를 올리고 내린다(42-55행)', async () => {
        const s = setup([script()])
        const state = () => s.session.local.store('lib/SideBars/Scripts/RegexList.svelte', 'opened', () => 0, JSON.stringify(GLOBAL))
        await s.run(A.open, { source: GLOBAL })
        expect(state().get()).toBe(1)
        await s.run(A.close, { source: GLOBAL })
        expect(state().get()).toBe(0)
    })

    it('drop: 끌어 놓은 자리로 옮긴다(21-37행)', async () => {
        const s = setup([script({ comment: 'A' }), script({ comment: 'B' }), script({ comment: 'C' })])
        // A(0)를 C(2)의 아래쪽 절반에 놓는다 → 맨 뒤로.
        await s.run(A.drop, { source: GLOBAL, index: 2 }, {
            value: null,
            fields: { dataTransferTypes: [REGEX_DRAG_TYPE], dragData: JSON.stringify({ idx: 0 }), clientY: 100 },
            measures: { self: measure(0, 40) },
        })
        expect(s.dbScripts().map((x) => x.comment)).toEqual(['B', 'C', 'A'])
    })

    it('dropContainer: 빈 자리에 놓으면 맨 뒤로 옮긴다(21-37행)', async () => {
        const s = setup([script({ comment: 'A' }), script({ comment: 'B' })])
        await s.run(A.dropContainer, { source: GLOBAL }, {
            value: null,
            fields: { dataTransferTypes: [REGEX_DRAG_TYPE], dragData: JSON.stringify({ idx: 0 }) },
        })
        expect(s.dbScripts().map((x) => x.comment)).toEqual(['B', 'A'])
    })
})

describe('RegexData 동작', () => {
    it('toggleOpen: 열고 닫으며 onOpen·onClose 를 부른다(86-96행)', async () => {
        const s = setup([script()])
        const open = () => s.session.local.store('lib/SideBars/Scripts/RegexData.svelte', 'open', () => false, JSON.stringify([GLOBAL, 0]))
        await s.run(D.toggleOpen, { source: GLOBAL, idx: 0, onOpen: s.parent.ref('onOpen'), onClose: s.parent.ref('onClose') })
        expect(open().get()).toBe(true)
        expect(s.parent.events.map((e) => e.name)).toEqual(['onOpen'])
        await s.run(D.toggleOpen, { source: GLOBAL, idx: 0, onOpen: s.parent.ref('onOpen'), onClose: s.parent.ref('onClose') })
        expect(open().get()).toBe(false)
        expect(s.parent.events.map((e) => e.name)).toEqual(['onOpen', 'onClose'])
    })

    it('remove: 확인을 받으면 닫혀 있을 때 onClose 뒤 onRemove 를 부른다(97-107행)', async () => {
        const s = setup([script({ comment: 'X' })])
        const confirms: string[] = []
        s.session.dialog.alertConfirm = async (msg: string) => { confirms.push(msg); return true }
        await s.run(D.remove, { source: GLOBAL, idx: 0, onRemove: s.parent.ref('onRemove'), onClose: s.parent.ref('onClose') })
        expect(confirms).toEqual(['Do you really want to remove: X'])
        expect(s.parent.events.map((e) => e.name)).toEqual(['onClose', 'onRemove'])
    })

    it('setField: comment·type·in·out 을 고친다(112-131행)', async () => {
        const s = setup([script()])
        await s.run(D.setField, { source: GLOBAL, idx: 0, field: 'comment' }, 'Renamed')
        expect(s.dbScripts()[0].comment).toBe('Renamed')
        await s.run(D.setField, { source: GLOBAL, idx: 0, field: 'type' }, 'editoutput')
        expect(s.dbScripts()[0].type).toBe('editoutput')
        await s.run(D.setField, { source: GLOBAL, idx: 0, field: 'in' }, 'IN')
        expect(s.dbScripts()[0].in).toBe('IN')
        await s.run(D.setField, { source: GLOBAL, idx: 0, field: 'out' }, 'OUT')
        expect(s.dbScripts()[0].out).toBe('OUT')
        // 목록에 없는 종류는 거절한다(값은 그대로).
        await s.run(D.setField, { source: GLOBAL, idx: 0, field: 'type' }, 'weird')
        expect(s.dbScripts()[0].type).toBe('editoutput')
    })

    it('toggleFlag: 플래그를 켜고 끈다(144-146행)', async () => {
        const s = setup([script({ flag: 'g' })])
        await s.run(D.toggleFlag, { source: GLOBAL, idx: 0, flag: 'i' })
        expect(s.dbScripts()[0].flag).toBe('gi')
        await s.run(D.toggleFlag, { source: GLOBAL, idx: 0, flag: 'g' })
        expect(s.dbScripts()[0].flag).toBe('i')
    })

    it('changeOrder: <order N> 을 바꾸거나 더한다(154-156행)', async () => {
        const s = setup([script({ flag: 'g' })])
        await s.run(D.changeOrder, { source: GLOBAL, idx: 0 }, '5')
        expect(s.dbScripts()[0].flag).toBe('g<order 5>')
        await s.run(D.changeOrder, { source: GLOBAL, idx: 0 }, '-2')
        expect(s.dbScripts()[0].flag).toBe('g<order -2>')
    })

    it('setAbleFlag: ableFlag 를 넣고 flag 가 비면 g 로 채운다(161-165행)', async () => {
        const s = setup([script({ flag: '' })])
        await s.run(D.setAbleFlag, { source: GLOBAL, idx: 0 }, true)
        expect(s.dbScripts()[0].ableFlag).toBe(true)
        expect(s.dbScripts()[0].flag).toBe('g')
    })

    it('모듈 source: 모듈의 regex 를 고친다', async () => {
        const t = createTestSession({ db: { language: 'en', hotkeys: [], characters: [], globalscript: [], presetRegex: [], modules: [{ id: 'm1', regex: [script()] }] } as unknown as Database })
        const registry = createActionRegistry({ logger: t.logger })
        registerRegexListActions(registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en'), getEnv: () => ({ downloadFile: async () => {}, pickFiles: async () => [] }) })
        const run = createRunner(registry, t.session)
        const changed: string[] = []
        t.session.subscribe((c) => changed.push(...c.names))
        await run(A.add, { source: { kind: 'module', id: 'm1' } })
        expect(t.db.modules[0].regex).toHaveLength(2)
        expect(changed).toContain('DBState.modules')
    })
})
