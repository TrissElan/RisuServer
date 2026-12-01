import { describe, expect, it } from 'vitest'
import { displayAllowList, requestAllowList } from './allowLists'

// 기대값은 원본 reference/src/ts/process/triggers.ts:985-1036 에서 손으로 옮겼다.
const safe = [
    'v2SetVar', 'v2If', 'v2IfAdvanced', 'v2Else', 'v2EndIndent', 'v2LoopNTimes', 'v2BreakLoop', 'v2ConsoleLog',
    'v2StopTrigger', 'v2Random', 'v2ExtractRegex', 'v2RegexTest', 'v2GetCharAt', 'v2GetCharCount', 'v2ToLowerCase',
    'v2ToUpperCase', 'v2SetCharAt', 'v2SplitString', 'v2JoinArrayVar', 'v2ConcatString', 'v2MakeArrayVar',
    'v2GetArrayVarLength', 'v2GetArrayVar', 'v2SetArrayVar', 'v2PushArrayVar', 'v2PopArrayVar', 'v2ShiftArrayVar',
    'v2UnshiftArrayVar', 'v2SpliceArrayVar', 'v2SliceArrayVar', 'v2GetIndexOfValueInArrayVar',
    'v2RemoveIndexFromArrayVar', 'v2Calculate', 'v2Comment', 'v2DeclareLocalVar',
]

describe('allowLists', () => {
    it('displayAllowList 는 표시 상태 두 개 뒤에 안전한 목록이 그대로 이어진다', () => {
        expect(displayAllowList).toEqual(['v2GetDisplayState', 'v2SetDisplayState', ...safe])
        expect(displayAllowList.length).toBe(37)
    })
    it('requestAllowList 는 요청 상태 다섯 개 뒤에 안전한 목록이 그대로 이어진다', () => {
        expect(requestAllowList).toEqual([
            'v2GetRequestState', 'v2SetRequestState', 'v2GetRequestStateRole', 'v2SetRequestStateRole',
            'v2GetRequestStateLength', ...safe,
        ])
        expect(requestAllowList.length).toBe(40)
    })
    it('위험한 효과는 들어 있지 않다', () => {
        expect(displayAllowList).not.toContain('v2Command')
        expect(requestAllowList).not.toContain('setvar')
        expect(displayAllowList).not.toContain('v2GetRequestState')
    })
})
