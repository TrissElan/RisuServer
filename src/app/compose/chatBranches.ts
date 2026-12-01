// 채팅 가지 그림의 자리 계산. 한 캐릭터의 채팅들이 같은 말로 시작하는 만큼 같은 가지를 쓴다.
import type { character, groupChat } from '../../domain/character'

type ChatBranch = {
    children: Map<string, ChatBranch>,
    maxChildren: number,
    chatId: number,
}

// 원본: reference/src/ts/gui/branches.ts:44-53 (RenderedBranch)
export type RenderedBranch = {
    x: number,
    y: number,
    connectX: number,
    connectY: number,
    content: string,
    multiChild: boolean,
    chatId: number,
}

// 원본: reference/src/ts/gui/branches.ts:8-26 (search)
function search(left: string[], branch: ChatBranch, chatId: number) {
    if (left.length === 0) {
        return
    }

    const current = left[0]
    if (!branch.children.has(current)) {
        branch.children.set(current, {
            children: new Map(),
            maxChildren: 0,
            chatId: chatId,
        })
    }

    search(left.slice(1), branch.children.get(current)!, chatId)
}

// 원본: reference/src/ts/gui/branches.ts:28-42 (getMaxChildren)
function getMaxChildren(branch: ChatBranch) {
    let max = 0
    if (branch.children.size === 0) {
        return 1
    }

    for (const child of branch.children.values()) {
        max += (getMaxChildren(child))
    }
    branch.maxChildren = max
    return max
}

// 원본: reference/src/ts/gui/branches.ts:55-67 (renderBranch)
function renderBranch(branch: ChatBranch, x: number, y: number, connectX = -1, connectY = -1): RenderedBranch[] {
    const rendered: RenderedBranch[] = []
    for (const [key, child] of branch.children) {
        rendered.push({
            x,
            y,
            content: key,
            connectX,
            connectY,
            multiChild: branch.children.size > 1,
            chatId: child.chatId,
        })
        const childRendered = renderBranch(child, x, y + 1, x, y)
        rendered.push(...childRendered)
        x += child.maxChildren
    }
    return rendered
}

// 원본: reference/src/ts/gui/branches.ts:93-103 (simpleHasher)
function simpleHasher(str: string) {
    let hash = 0
    if (str.length == 0) return ''
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i)
        hash = ((hash << 5) - hash) + char
        hash = hash & hash // Convert to 32bit integer
    }
    return hash.toString(36)
}

// 원본: reference/src/ts/gui/branches.ts:69-91 (getChatBranches). 지금 선택된 캐릭터는 인자로 받는다.
export function getChatBranches(character: character | groupChat): RenderedBranch[] {
    const mainBranch: ChatBranch = {
        children: new Map(),
        maxChildren: 0,
        chatId: -1,
    }

    let i = 0
    for (const chat of character.chats) {
        const fm = chat.fmIndex === -1 ? character.firstMessage : character.alternateGreetings?.[chat.fmIndex ?? 0]
        const chatList: string[] = [simpleHasher(fm as string)]
        for (const message of chat.message) {
            chatList.push(simpleHasher(message.data))
        }

        search(chatList, mainBranch, i++)
    }

    getMaxChildren(mainBranch)

    return renderBranch(mainBranch, 0, 0)
}
