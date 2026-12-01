// 정규식 스크립트 적용을 채팅 보내기가 인자로 받을 때 쓰는 함수 타입.
import type { character, groupChat } from '../../domain/character'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'
import type { CbsConditions } from './cbs'

// 원본: reference/src/ts/process/scripts.ts:18
export type ScriptMode = 'editinput' | 'editoutput' | 'editprocess' | 'editdisplay'

// 원본: reference/src/ts/process/scripts.ts:99 (processScriptFull 의 char 인자 타입)
export type ScriptTargetCharacter = character | groupChat | simpleCharacterArgument

// 원본: reference/src/ts/process/scripts.ts:350 (processScript)
// 실제 구현: src/engine/regex/scripts.ts 의 createRegexScriptProcessor().processScript(ctx, ...). ctx 는 연결하는 쪽이 묶는다.
export type ProcessScript = (char: ScriptTargetCharacter, data: string, mode: ScriptMode, cbsConditions?: CbsConditions) => Promise<string>

// 원본: reference/src/ts/process/scripts.ts:99-387 (processScriptFull)
// 실제 구현: src/engine/regex/scripts.ts 의 createRegexScriptProcessor().processScriptFull(ctx, ...)
export type ProcessScriptFull = (char: ScriptTargetCharacter, data: string, mode: ScriptMode, chatID?: number, cbsConditions?: CbsConditions) => Promise<{ data: string, emoChanged: boolean }>
