import { pickHashRand } from '../../../shared/random'
import type { character, groupChat } from '../../../domain/character'
import type { loreBook } from '../../../domain/lorebook'
import type { customscript } from '../../../domain/script'
import type { RPCToolCallContent } from '../mcp/types'
import type { RisuAccessDeps } from './types'

// 원본: reference/src/ts/process/mcp/risuaccess/utils.ts:4-6
export function getCharacter(deps: RisuAccessDeps, id: string): character | groupChat | undefined {
  return id ? deps.getDatabase().characters.find((c) => c.chaId === id || c.name === id) : deps.getSelectedCharacter()
}

// 원본: reference/src/ts/process/mcp/risuaccess/characters.ts:10-12, modules.ts:15-17 (promptAccess)
export function promptAccess(deps: RisuAccessDeps, tool: string, action: string): Promise<boolean> {
  return deps.userDialog.alertConfirm(deps.getAccessPromptTemplate().replace('{{tool}}', tool).replace('{{action}}', action))
}

// 원본: 응답 한 줄짜리 글(characters.ts, chats.ts, modules.ts 곳곳)
export function textContent(text: string): RPCToolCallContent[] {
  return [
    {
      type: 'text',
      text,
    },
  ]
}

// 원본: characters.ts:386-399 등 (캐릭터를 못 찾거나 그룹 채팅일 때 쓰는 오류 응답). 찾았으면 캐릭터를 돌려준다.
export function resolveCharacter(
  deps: RisuAccessDeps,
  id: string
): { char: character } | { error: RPCToolCallContent[] } {
  const char = getCharacter(deps, id)
  if (!char) {
    return { error: textContent(`Error: Character with ID ${id} not found.`) }
  }
  if (char.type === 'group') {
    return { error: textContent(`Error: The id pointed to a group chat, not a character.`) }
  }
  return { char }
}

// 원본: characters.ts:464, 496, 513, 625, 708 / modules.ts:482, 501, 518, 556, 626
export function loreDisplayName(entry: loreBook): string {
  return entry.comment || 'Unnamed ' + pickHashRand(5515, entry.content)
}

// 원본: characters.ts:751, 815, 892 / modules.ts:658, 704, 763
export function scriptDisplayName(script: customscript): string {
  return script.comment || 'Unnamed ' + pickHashRand(5515, script.in + script.out)
}

// 원본: characters.ts:934, 985
export function assetDisplayName(asset: [string, string, string]): string {
  return asset[0] || 'Unnamed ' + pickHashRand(5515, asset[1] + asset[2])
}
