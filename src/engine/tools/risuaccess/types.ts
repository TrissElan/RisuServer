// internal:risuai 묶음이 바깥에서 받는 것.
// 원본은 전역 DB(DBState.db), "지금 선택된 캐릭터"(getCurrentCharacter), 알림창(alertConfirm), 언어 문구(language.mcpAccessPrompt)를 직접 읽었다.
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import type { UserDialog } from '../../../ports/userDialog'

export interface RisuAccessDeps {
  // 원본: reference/src/ts/process/mcp/risuaccess/utils.ts:5, characters.ts:1096, modules.ts:349 (DBState.db).
  // 호출할 때마다 불러서, 그 시점의 DB 에 읽고 쓴다.
  getDatabase(): Pick<Database, 'characters' | 'modules' | 'enabledModules'>
  // 원본: reference/src/ts/process/mcp/risuaccess/utils.ts:5 (getCurrentCharacter). id 가 빈 문자열일 때만 부른다.
  getSelectedCharacter(): character | groupChat | undefined
  // 원본: reference/src/ts/alert.ts:195-205 (alertConfirm). 쓰기·삭제 도구가 실행 전에 묻는다.
  userDialog: Pick<UserDialog, 'alertConfirm'>
  // 원본: reference/src/ts/process/mcp/risuaccess/characters.ts:11 (language.mcpAccessPrompt).
  // '{{tool}}' 과 '{{action}}' 이 든 문구. 사용자 언어의 것을 돌려준다.
  getAccessPromptTemplate(): string
}
