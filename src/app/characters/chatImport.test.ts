import { describe, expect, it } from 'vitest'
import { makeJsdomCodec } from '../../engine/translate/translate.testkit'
import { createFakeDialog, createIds, createStore, lang, makeChar, makeDb } from './characters.testkit'
import { exportChat } from './chatExport'
import { importChat } from './chatImport'
import type { ChatImportDeps } from './chatImport'
import { createClock } from './characters.testkit'

// 기대값은 reference/src/ts/characters.ts:371-505, 528-531 에서 읽었다.
const bytes = (s: string) => new TextEncoder().encode(s)

function setup() {
    const fake = createFakeDialog()
    const char = makeChar({ name: 'Bob' })
    char.chatFolders = [{ id: 'f1', folded: false }]
    char.chats[0].id = 'old'
    const db = makeDb({ characters: [char], username: 'Me' })
    let reloads = 0
    const ids = createIds('n')
    const deps: ChatImportDeps = {
        db,
        dialog: fake.dialog,
        lang,
        stores: { selectedCharID: createStore(0) },
        ids,
        screen: { reloadGui: () => { reloads++ } },
        htmlCodec: makeJsdomCodec(),
    }
    return { fake, char, db, deps, ids, reloads: () => reloads }
}

describe('importChat: jsonl', () => {
    it('첫 줄은 건너뛰고, mes 가 있는 줄을 메시지로 넣고, <user> 와 <char> 를 이름으로 바꾼다. 새 채팅은 맨 앞에 두고 보고 있는 채팅을 0 번으로 한다', async () => {
        const { fake, char, deps, reloads } = setup()
        char.chatPage = 3
        const lines = [
            { name: 'x', is_user: false, mes: 'meta line' },
            { name: 'Bob', is_user: false, mes: 'Hi {{user}}, I am <char>' },
            { name: 'Me', is_user: true, mes: 'Hello {{Char=x}} {{User}}' },
            { name: 'n', is_user: false },
        ].map(l => JSON.stringify(l)).join('\n')
        await importChat(deps, { name: 'a.jsonl', data: bytes(lines) })
        expect(char.chats).toHaveLength(2)
        expect(char.chats[0]).toEqual({
            message: [
                { role: 'char', data: 'Hi Me, I am Bob' },
                { role: 'user', data: 'Hello Bob Me' },
            ],
            note: '',
            name: 'Imported Chat',
            localLore: [],
            fmIndex: -1,
            id: 'n-1',
            folderId: null,
        })
        expect(char.chatPage).toBe(0)
        expect(reloads()).toBe(1)
        expect(fake.of('alertNormal')).toEqual([[lang.successImport]])
    })
    it('메시지가 하나도 없으면 noData', async () => {
        const { fake, char, deps } = setup()
        await importChat(deps, { name: 'a.jsonl', data: bytes(JSON.stringify({ name: 'x', mes: 'only first' })) })
        expect(char.chats).toHaveLength(1)
        expect(fake.of('alertError')).toEqual([[lang.errors.noData]])
    })
    it('JSON 으로 읽을 수 없는 줄이 있으면 그 오류를 알린다', async () => {
        const { fake, char, deps } = setup()
        await importChat(deps, { name: 'a.jsonl', data: bytes('{"mes":"a"}\n') })
        expect(char.chats).toHaveLength(1)
        expect(fake.of('alertError')).toHaveLength(1)
        expect(String((fake.of('alertError')[0][0] as Error).name)).toBe('SyntaxError')
    })
})

describe('importChat: json', () => {
    it('risuChat ver 2: 겹치는 폴더 id 는 새로 만들고 채팅의 폴더 id 를 따라 바꾸며, 채팅 id 는 새로 준다', async () => {
        const { fake, char, deps } = setup()
        const json = {
            type: 'risuChat', ver: 2,
            data: { message: [], note: 'n', name: 'in', localLore: [], id: 'keep?', folderId: 'f1' },
            folders: [{ id: 'f1', name: 'dup', folded: false }, { id: 'f9', folded: false }],
        }
        await importChat(deps, { name: 'a.json', data: bytes(JSON.stringify(json)) })
        // 폴더 f1 이 겹쳐 n-1 로 바뀌고, 채팅 id 는 그 다음 n-2
        expect(char.chatFolders.map(f => f.id)).toEqual(['f1', 'n-1', 'f9'])
        expect(char.chats[0]).toMatchObject({ name: 'in', id: 'n-2', folderId: 'n-1' })
        expect(char.chats).toHaveLength(2)
        expect(fake.of('alertNormal')).toEqual([[lang.successImport]])
    })
    it('risuAllChats ver 2: 채팅 여러 개를 맨 앞에 순서대로 넣는다', async () => {
        const { char, deps } = setup()
        const json = { type: 'risuAllChats', ver: 2, data: [{ name: 'A' }, { name: 'B' }], folders: [] }
        await importChat(deps, { name: 'a.json', data: bytes(JSON.stringify(json)) })
        expect(char.chats.map(c => c.name)).toEqual(['A', 'B', 'Chat 1'])
        expect(char.chats.map(c => c.id)).toEqual(['n-1', 'n-2', 'old'])
    })
    it('risuAllChats ver 1: 빠진 id, localLore, fmIndex 를 채운다. 비어 있으면 noData', async () => {
        const { fake, char, deps } = setup()
        await importChat(deps, { name: 'a.json', data: bytes(JSON.stringify({ type: 'risuAllChats', ver: 1, data: [{ name: 'A', id: 'mine', fmIndex: 2 }, { name: 'B' }] })) })
        expect(char.chats.slice(0, 2)).toEqual([
            { name: 'A', id: 'mine', fmIndex: 2, localLore: [] },
            { name: 'B', id: 'n-1', fmIndex: -1, localLore: [] },
        ])
        await importChat(deps, { name: 'a.json', data: bytes(JSON.stringify({ type: 'risuAllChats', ver: 1, data: [] })) })
        expect(fake.of('alertError')).toEqual([[lang.errors.noData]])
    })
    it('risuChat ver 1: 값이 다 있으면 id 를 새로 주고 넣는다. 하나라도 없으면 noData', async () => {
        const { fake, char, deps } = setup()
        await importChat(deps, { name: 'a.json', data: bytes(JSON.stringify({ type: 'risuChat', ver: 1, data: { message: [], note: '', name: 'X', localLore: [], id: 'z' } })) })
        expect(char.chats[0]).toMatchObject({ name: 'X', id: 'n-1', fmIndex: -1 })
        await importChat(deps, { name: 'a.json', data: bytes(JSON.stringify({ type: 'risuChat', ver: 1, data: { message: [], note: '', name: 'X' } })) })
        expect(fake.of('alertError')).toEqual([[lang.errors.noData]])
        expect(char.chats).toHaveLength(2)
    })
    it('모르는 형식은 noData', async () => {
        const { fake, deps } = setup()
        await importChat(deps, { name: 'a.json', data: bytes(JSON.stringify({ type: 'other' })) })
        await importChat(deps, { name: 'a.json', data: bytes(JSON.stringify({ type: 'risuChat', ver: 3 })) })
        expect(fake.of('alertError')).toEqual([[lang.errors.noData], [lang.errors.noData]])
    })
})

describe('importChat: 그 밖', () => {
    it('고르지 않았거나 모르는 확장자면 아무 알림 없이 끝난다', async () => {
        const { fake, char, deps } = setup()
        await importChat(deps, null)
        await importChat(deps, { name: 'a.txt', data: bytes('x') })
        expect(fake.calls).toEqual([])
        expect(char.chats).toHaveLength(1)
    })
    it('내보낸 HTML 파일을 다시 읽는다(note 가 비어 있으면 원본처럼 noData)', async () => {
        // 원본의 조건은 json.message && json.note && json.name && json.localLore 라서 note 가 '' 이면 거절한다.
        const { fake, char, deps } = setup()
        const exporter = createFakeDialog({ selects: ['2', '1', '0'] })
        char.chats[0].fmIndex = -1
        char.chats[0].note = 'has note'
        const exported = await exportChat({
            db: deps.db, dialog: exporter.dialog, lang, stores: deps.stores, clock: createClock(), ids: createIds(),
            parseMarkdownSafe: (v) => v, translateHTML: async (v) => v,
        }, 0)
        const html = new TextDecoder().decode((exported as { data: Uint8Array }).data)
        await importChat(deps, { name: 'chat.html', data: bytes(html) })
        expect(char.chats).toHaveLength(2)
        expect(char.chats[0]).toEqual(char.chats[1])
        expect(fake.of('alertNormal')).toEqual([[lang.successImport]])

        char.chats[1].note = ''
        const empty = await exportChat({
            db: deps.db, dialog: createFakeDialog({ selects: ['2', '1', '0'] }).dialog, lang, stores: deps.stores, clock: createClock(), ids: createIds(),
            parseMarkdownSafe: (v) => v, translateHTML: async (v) => v,
        }, 1)
        await importChat(deps, { name: 'chat.html', data: bytes(new TextDecoder().decode((empty as { data: Uint8Array }).data)) })
        expect(fake.of('alertError')).toEqual([[lang.errors.noData]])
    })
    it('.idat 가 없는 HTML 은 오류를 알린다', async () => {
        const { fake, deps } = setup()
        await importChat(deps, { name: 'x.html', data: bytes('<html><body></body></html>') })
        expect(fake.of('alertError')).toHaveLength(1)
        expect((fake.of('alertError')[0][0] as Error).message).toBe("Cannot read properties of null (reading 'textContent')")
    })
})
