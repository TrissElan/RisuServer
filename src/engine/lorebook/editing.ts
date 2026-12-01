// 로어북 항목을 새로 만들어 목록에 넣는다. "지금 선택된 캐릭터"는 인자로 받는다.
import type { character } from '../../domain/character'

// 원본: reference/src/ts/process/lorebook.svelte.ts:16-43
// type 이 0 이면 캐릭터의 전역 로어북, 아니면 지금 채팅 쪽(chatPage 번째 채팅)의 로컬 로어북에 넣는다.
export function addLorebook(char: character, type: number): void {
    if (type === 0) {
        char.globalLore.push({
            key: '',
            comment: `New Lore ${char.globalLore.length + 1}`,
            content: '',
            mode: 'normal',
            insertorder: 100,
            alwaysActive: false,
            secondkey: "",
            selective: false
        })
    }
    else {
        const page = char.chatPage
        char.chats[page].localLore.push({
            key: '',
            comment: `New Lore ${char.chats[page].localLore.length + 1}`,
            content: '',
            mode: 'normal',
            insertorder: 100,
            alwaysActive: false,
            secondkey: "",
            selective: false
        })
    }
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:45-73
// 폴더 식별자(uuid v4)는 newId 로 받는다. 원본처럼 갈래를 고르기 전에 한 번 만든다.
export function addLorebookFolder(char: character, type: number, newId: () => string): void {
    const id = newId()
    if (type === 0) {
        char.globalLore.push({
            key: '\uF000folder:' + id,
            comment: `New Folder`,
            content: '',
            mode: 'folder',
            insertorder: 100,
            alwaysActive: false,
            secondkey: "",
            selective: false,
        })
    }
    else {
        const page = char.chatPage
        char.chats[page].localLore.push({
            key: '\uF000folder:' + id,
            comment: `New Folder`,
            content: '',
            mode: 'folder',
            insertorder: 100,
            alwaysActive: false,
            secondkey: "",
            selective: false,
        })
    }
}
