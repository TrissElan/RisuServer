import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import { addLorebook, addLorebookFolder } from './editing'

// 기대값은 원본 reference/src/ts/process/lorebook.svelte.ts:16-73 을 따라 손으로 구했다.

function char(): character {
    return {
        type: 'character',
        globalLore: [],
        chatPage: 1,
        chats: [
            { message: [], note: '', name: 'c0', localLore: [] },
            { message: [], note: '', name: 'c1', localLore: [] },
        ],
    } as unknown as character
}

const blank = {
    key: '',
    content: '',
    mode: 'normal',
    insertorder: 100,
    alwaysActive: false,
    secondkey: '',
    selective: false,
}

describe('addLorebook', () => {
    it('type 0 이면 전역 로어북 끝에 새 항목을 넣고 이름 번호는 길이 + 1', () => {
        const c = char()
        addLorebook(c, 0)
        addLorebook(c, 0)
        expect(c.globalLore).toEqual([
            { ...blank, comment: 'New Lore 1' },
            { ...blank, comment: 'New Lore 2' },
        ])
        expect(c.chats[1].localLore).toEqual([])
    })
    it('type 이 0 이 아니면 chatPage 번째 채팅의 로컬 로어북에 넣는다', () => {
        const c = char()
        addLorebook(c, 1)
        addLorebook(c, 5)
        expect(c.chats[1].localLore).toEqual([
            { ...blank, comment: 'New Lore 1' },
            { ...blank, comment: 'New Lore 2' },
        ])
        expect(c.chats[0].localLore).toEqual([])
        expect(c.globalLore).toEqual([])
    })
})

describe('addLorebookFolder', () => {
    it('전역에 폴더 항목을 넣는다', () => {
        const c = char()
        addLorebookFolder(c, 0, () => 'id-1')
        expect(c.globalLore).toEqual([{
            key: '\uF000folder:id-1',
            comment: 'New Folder',
            content: '',
            mode: 'folder',
            insertorder: 100,
            alwaysActive: false,
            secondkey: '',
            selective: false,
        }])
    })
    it('로컬에 폴더 항목을 넣는다', () => {
        const c = char()
        addLorebookFolder(c, 1, () => 'id-2')
        expect(c.chats[1].localLore.length).toBe(1)
        expect(c.chats[1].localLore[0].key).toBe('\uF000folder:id-2')
        expect(c.chats[1].localLore[0].mode).toBe('folder')
    })
    it('식별자는 한 번만 만든다', () => {
        let n = 0
        addLorebookFolder(char(), 0, () => { n++; return 'x' })
        expect(n).toBe(1)
    })
})
