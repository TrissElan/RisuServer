import { describe, expect, it } from 'vitest'
import { createClock, createFakeDialog, createIds, createStore, lang, makeChar, makeDb } from './characters.testkit'
import { exportAllChats, exportChat } from './chatExport'
import type { ChatExportDeps, ChatExportResult } from './chatExport'

// 기대값은 reference/src/ts/characters.ts:192-369, 507-526 에서 읽었다.
// 시각 1_700_000_000_000 은 2023-11-14T22:13:20.000Z. 파일 이름은 `<>:"/\|?*.,` 를 뗀다.
const STAMP = '2023-11-14T221320000Z'

function setup(script: Parameters<typeof createFakeDialog>[0], over: { name?: string, selected?: number } = {}) {
    const fake = createFakeDialog(script)
    const char = makeChar({ name: over.name ?? 'Bob', firstMessage: 'Hello' })
    char.chats[0].name = 'C1'
    char.chats[0].fmIndex = -1
    char.chats[0].message = [
        { role: 'char', data: 'hi <b>there</b>' },
        { role: 'user', data: 'yo' },
        { role: 'char', data: 'from other', saying: 'other-id' },
    ]
    const other = makeChar({ name: 'Other', chaId: 'other-id' })
    const db = makeDb({ characters: [char, other], username: 'Me' })
    const translated: string[] = []
    const deps: ChatExportDeps = {
        db,
        dialog: fake.dialog,
        lang,
        stores: { selectedCharID: createStore(over.selected ?? 0) },
        clock: createClock(),
        ids: createIds(),
        parseMarkdownSafe: (v) => `[md]${v}`,
        translateHTML: async (v, reverse, charArg, chatID) => { translated.push(`${v}|${reverse}|${charArg}|${chatID}`); return `[tr]${v}` },
    }
    return { fake, char, db, deps, translated }
}

const decode = (r: ChatExportResult) => {
    if (!r || r.kind !== 'file') {
        throw new Error('파일 결과가 아니다')
    }
    return new TextDecoder().decode(r.data)
}

describe('exportChat', () => {
    it('JSON: risuChat ver 2 에 채팅과 그 채팅의 폴더를 담아 파일로 돌려주고 성공을 알린다', async () => {
        const { fake, char, deps } = setup({ selects: ['0'] })
        char.chatFolders = [{ id: 'f1', folded: false }, { id: 'f2', folded: false }]
        char.chats[0].folderId = 'f2'
        const r = await exportChat(deps, 0)
        expect(r).toMatchObject({ kind: 'file', name: `Bob_${STAMP}_chat.json` })
        expect(JSON.parse(decode(r))).toEqual({ type: 'risuChat', ver: 2, data: char.chats[0], folders: [{ id: 'f2', folded: false }] })
        expect(fake.of('alertSelect')).toEqual([[['Export as JSON', 'Export as TXT', 'Export as HTML File', 'Export as HTML Embed']]])
        expect(fake.of('alertNormal')).toEqual([[lang.successExport]])
    })
    it('JSON: 폴더가 없는 채팅은 folders 가 빈 배열', async () => {
        const { char, deps } = setup({ selects: ['0'] })
        const r = await exportChat(deps, 0)
        expect(JSON.parse(decode(r)).folders).toEqual([])
        expect(char.chats[0].folderId).toBeUndefined()
    })
    it('TXT: 첫 인사말과 메시지를 --이름 줄로 잇는다. 말한 캐릭터가 있으면 그 이름, 사용자는 사용자 이름', async () => {
        const { deps } = setup({ selects: ['1'] })
        const r = await exportChat(deps, 0)
        expect(r).toMatchObject({ kind: 'file', name: `Bob_${STAMP}_chat.txt` })
        expect(decode(r)).toBe('--Bob\nHello\n\n--Bob\nhi <b>there</b>\n\n--Me\nyo\n\n--Other\nfrom other')
    })
    it('TXT: 그룹은 첫 인사말을 앞에 붙이지 않는다', async () => {
        const { deps, db } = setup({ selects: ['1'] })
        db.characters[0] = { ...db.characters[0], type: 'group' } as never
        const r = await exportChat(deps, 0)
        expect(decode(r)).toBe('--Bob\nhi <b>there</b>\n\n--Me\nyo\n\n--Other\nfrom other')
    })
    it('HTML 파일: 번역 안 함, 이름 숨기지 않음. 채팅 전체를 .idat 에 넣고 진행을 알린다', async () => {
        // 선택: 모드 2, 번역 안 함(1), 이름 포함(0)
        const { fake, char, deps, translated } = setup({ selects: ['2', '1', '0'] })
        const r = await exportChat(deps, 0)
        expect(r).toMatchObject({ kind: 'file', name: `Bob_${STAMP}_chat.html` })
        const html = decode(r)
        expect(html).toContain('<title>Bob Chat</title>')
        expect(html).toContain('<h2>Bob</h2>\n                                <div>[md]Hello</div>')
        expect(html).toContain('<div class="chat">\n                    <h2>Me</h2>\n                    <div>[md]yo</div>\n                </div>')
        expect(html).toContain('<h2>Other</h2>')
        expect(html).toContain('<div class="idat">' + JSON.stringify(char.chats[0]).replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</div>')
        expect(translated).toEqual([])
        expect(fake.of('alertWait')).toEqual([['Translating... 0/3'], ['Translating... 1/3'], ['Translating... 2/3']])
        expect(fake.of('alertSelect')[1]).toEqual([[lang.translateContent, lang.doNotTranslate]])
        expect(fake.of('alertSelect')[2]).toEqual([[lang.includePersonaName, lang.hidePersonaName]])
        expect(fake.of('alertNormal')).toEqual([[lang.successExport]])
    })
    it('HTML 파일: 번역하고 이름을 숨기면 번역 함수를 (html, false, 빈 글, -1) 로 부르고 캐릭터 이름을 대소문자 구분 없이 ×××로 바꾼다', async () => {
        const { deps, translated } = setup({ selects: ['2', '0', '1'] }, { name: 'Bob' })
        deps.parseMarkdownSafe = (v) => `BOB says ${v}`
        const r = await exportChat(deps, 0)
        const html = decode(r)
        // 메시지를 먼저 처리하고 첫 인사말은 마지막에 처리한다
        expect(translated[0]).toBe('BOB says hi <b>there</b>|false||-1')
        expect(translated[3]).toBe('BOB says Hello|false||-1')
        expect(html).toContain('<div>[tr]××× says Hello</div>')
        expect(html).toContain('<div>[tr]××× says hi <b>there</b></div>')
        // 사용자 이름은 ×××, 캐릭터 이름 칸은 원본대로 그대로
        expect(html).toContain('<h2>×××</h2>')
        expect(html).not.toContain('<h2>Me</h2>')
        expect(html).toContain('<h2>Bob</h2>')
    })
    it('HTML 파일: 처음 인사말이 바뀐 채팅은 alternateGreetings 를 쓴다', async () => {
        const { deps, char } = setup({ selects: ['2', '1', '0'] })
        char.alternateGreetings = ['A0', 'A1']
        char.chats[0].fmIndex = 1
        const html = decode(await exportChat(deps, 0))
        expect(html).toContain('<div>[md]A1</div>')
        expect(html).not.toContain('[md]Hello')
    })
    it('HTML 표: 클립보드에 넣을 내용을 돌려주고 복사 성공을 알린다(내보내기 성공 알림은 없다)', async () => {
        const { fake, deps } = setup({ selects: ['3', '1', '0'] })
        const r = await exportChat(deps, 0)
        expect(r).toMatchObject({ kind: 'clipboard' })
        const c = r as { html: string, text: string }
        expect(c.html).toBe(c.text)
        expect(c.html).toContain('<tr>\n                        <td>Bob</td>\n                        <td>[md]Hello</td>\n                    </tr>')
        expect(c.html).toContain('<td>Me</td>\n                    <td>[md]yo</td>')
        expect(c.html).toContain('<p>Chat from Risuai</p>')
        expect(fake.of('alertNormal')).toEqual([[lang.clipboardSuccess]])
    })
    it('선택된 캐릭터가 없으면 오류를 알리고 null', async () => {
        const { fake, deps } = setup({ selects: ['0'] }, { selected: 9 })
        const r = await exportChat(deps, 0)
        expect(r).toBeNull()
        expect(fake.of('alertError').length).toBe(1)
        expect(fake.of('alertNormal')).toEqual([])
    })
})

describe('exportAllChats', () => {
    it('모든 채팅과 폴더를 risuAllChats ver 2 로 담는다. 파일 이름은 시각의 : 와 . 를 -로 바꾼 뒤 특수문자를 뗀다', async () => {
        const { fake, char, deps } = setup({})
        char.chatFolders = [{ id: 'f1', folded: true }]
        const r = await exportAllChats(deps)
        // 2023-11-14T22-13-20-000Z 에서 . 이 이미 - 로 바뀌었으므로 이름 정리에서 뗄 것이 없다
        expect(r).toMatchObject({ kind: 'file', name: 'Bob_all_chats_2023-11-14T22-13-20-000Z.json' })
        expect(JSON.parse(decode(r))).toEqual({ type: 'risuAllChats', ver: 2, data: char.chats, folders: char.chatFolders })
        expect(fake.of('alertNormal')).toEqual([[lang.successExport]])
    })
    it('선택된 캐릭터가 없으면 오류를 알린다', async () => {
        const { fake, deps } = setup({}, { selected: 9 })
        expect(await exportAllChats(deps)).toBeNull()
        expect(fake.of('alertError').length).toBe(1)
    })
})
