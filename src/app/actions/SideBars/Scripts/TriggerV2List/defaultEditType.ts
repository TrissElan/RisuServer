// 트리거 V2 이펙트 종류 분류표와 편집용 기본값 팩토리.
//
// 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 의 다음 부분을 옮긴 것이다.
//   effectCategories        22-145행
//   getFilteredTriggers     453-460행
//   getAvailableCategories  462-471행
//   checkSupported          565-583행
//   makeDefaultEditType     584-1528행
//
// 원본은 컴포넌트 지역 상태(value, selectedIndex, lowLevelAble, selectedCategory, DBState.db.showDeprecatedTriggerV2)를
// 닫아 두고 썼다. 서버판은 그 값을 인자로 받는다(모듈 전역 변수를 두지 않는다).
// 이펙트 데이터의 필드 이름·값의 모양·기본값은 원본 그대로다(카드·프리셋 호환).
import type { Database } from '../../../../../domain/database'
import type { triggerscript, triggerEffectV2 } from '../../../../../domain/script'
import { displayAllowList, requestAllowList } from '../../../../../engine/trigger/allowLists'

// 원본 22-145행: 카테고리 이름 → 이펙트 type 목록.
export const effectCategories: Record<string, string[]> = {
    'Special': [
        'v2GetDisplayState',
        'v2SetDisplayState',
        'v2GetRequestState',
        'v2SetRequestState',
        'v2GetRequestStateRole',
        'v2SetRequestStateRole',
        'v2GetRequestStateLength'
    ],
    'Control': [
        'v2SetVar',
        'v2DeclareLocalVar',
        'v2Calculate',
        'v2IfAdvanced',
        'v2LoopNTimes',
        'v2Loop',
        'v2BreakLoop',
        'v2Command',
        'v2ConsoleLog',
        'v2RunTrigger',
        'v2StopTrigger',
        'v2Comment'
    ],
    'Chat': [
        'v2CutChat',
        'v2ModifyChat',
        'v2Impersonate',
        'v2GetLastMessage',
        'v2GetLastUserMessage',
        'v2GetLastCharMessage',
        'v2GetMessageAtIndex',
        'v2GetMessageCount',
        'v2GetFirstMessage',
        'v2QuickSearchChat'
    ],
    'Low Level': [
        'v2SendAIprompt',
        'v2ImgGen',
        'v2CheckSimilarity',
        'v2RunLLM'
    ],
    'Alert': [
        'v2ShowAlert',
        'v2GetAlertInput',
        'v2GetAlertSelect'
    ],
    'Lorebook V2': [
        'v2GetAllLorebooks',
        'v2GetLorebookByName',
        'v2GetLorebookByIndex',
        'v2CreateLorebook',
        'v2ModifyLorebookByIndex',
        'v2DeleteLorebookByIndex',
        'v2GetLorebookCountNew',
        'v2SetLorebookAlwaysActive'
    ],
    'String': [
        'v2RegexTest',
        'v2ExtractRegex',
        'v2GetCharAt',
        'v2GetCharCount',
        'v2ToLowerCase',
        'v2ToUpperCase',
        'v2SetCharAt',
        'v2SplitString',
        'v2ConcatString',
        'v2ReplaceString'
    ],
    'Data': [
        'v2GetCharacterDesc',
        'v2SetCharacterDesc',
        'v2GetPersonaDesc',
        'v2SetPersonaDesc',
        'v2GetReplaceGlobalNote',
        'v2SetReplaceGlobalNote',
        'v2GetAuthorNote',
        'v2SetAuthorNote'
    ],
    'Array': [
        'v2MakeArrayVar',
        'v2GetArrayVarLength',
        'v2GetArrayVar',
        'v2SetArrayVar',
        'v2PushArrayVar',
        'v2PopArrayVar',
        'v2ShiftArrayVar',
        'v2UnshiftArrayVar',
        'v2SpliceArrayVar',
        'v2SliceArrayVar',
        'v2GetIndexOfValueInArrayVar',
        'v2RemoveIndexFromArrayVar',
        'v2JoinArrayVar'
    ],
    'Dictionary': [
        'v2MakeDictVar',
        'v2GetDictVar',
        'v2SetDictVar',
        'v2DeleteDictKey',
        'v2HasDictKey',
        'v2ClearDict',
        'v2GetDictSize',
        'v2GetDictKeys',
        'v2GetDictValues'
    ],
    'Others': [
        'v2Random',
        'v2UpdateGUI',
        'v2SystemPrompt',
        'v2UpdateChatAt',
        'v2Wait',
        'v2StopPromptSending',
        'v2Tokenize'
    ],
    'Deprecated': [
        'v2If',
        'v2ModifyLorebook',
        'v2GetLorebook',
        'v2GetLorebookCount',
        'v2GetLorebookEntry',
        'v2SetLorebookActivation',
        'v2GetLorebookIndexViaName'
    ]
}

// 원본 565-583행: 지금 고른 트리거(selectedIndex)의 type 에서 이 이펙트를 쓸 수 있는지.
// display·request 트리거는 허용 목록에 든 것만, 그 밖에는 Special 을 뺀 나머지(lowLevelAble 이면 Low Level 포함).
export function checkSupported(
    e: string,
    value: readonly triggerscript[] | undefined,
    selectedIndex: number,
    lowLevelAble: boolean,
): boolean {
    if (!value || value.length === 0 || selectedIndex < 0 || selectedIndex >= value.length || !value[selectedIndex]) {
        return false
    }
    if (value[selectedIndex].type === 'display') {
        return displayAllowList.includes(e)
    }
    if (value[selectedIndex].type === 'request') {
        return requestAllowList.includes(e)
    }
    if (effectCategories['Special'].includes(e)) {
        return false
    }

    if (lowLevelAble) {
        return true
    }
    return !effectCategories['Low Level'].includes(e)
}

// 원본 453-460행: 고른 카테고리에서 지금 쓸 수 있는 이펙트 type 목록.
export function getFilteredTriggers(
    db: Pick<Database, 'showDeprecatedTriggerV2'>,
    value: readonly triggerscript[] | undefined,
    selectedIndex: number,
    lowLevelAble: boolean,
    selectedCategory: string,
): string[] {
    const allCategories = db.showDeprecatedTriggerV2
        ? effectCategories
        : Object.fromEntries(Object.entries(effectCategories).filter(([key]) => key !== 'Deprecated'))

    const categoryTriggers = allCategories[selectedCategory] || []
    return categoryTriggers.filter((e) => checkSupported(e, value, selectedIndex, lowLevelAble))
}

// 원본 462-471행: 지금 쓸 수 있는 이펙트가 하나라도 있는 카테고리 이름 목록.
export function getAvailableCategories(
    db: Pick<Database, 'showDeprecatedTriggerV2'>,
    value: readonly triggerscript[] | undefined,
    selectedIndex: number,
    lowLevelAble: boolean,
): string[] {
    const allCategories = db.showDeprecatedTriggerV2
        ? effectCategories
        : Object.fromEntries(Object.entries(effectCategories).filter(([key]) => key !== 'Deprecated'))

    return Object.keys(allCategories).filter((category) => {
        const categoryTriggers = allCategories[category] || []
        return categoryTriggers.some((e) => checkSupported(e, value, selectedIndex, lowLevelAble))
    })
}

// 원본 584-1528행: 이펙트 type 문자열에 맞는 편집용 기본 객체를 만든다.
// 원본은 editTrigger 지역 상태에 대입했고, 모르는 type 이면 아무것도 하지 않았다. 여기서는 순수 팩토리이므로
// 모르는 type 은 오류로 끝낸다(호출하는 쪽은 effectCategories 의 type 만 넘긴다).
export function makeDefaultEditType(type: string): triggerEffectV2 {
    switch (type) {
        case 'v2SetVar':
            return {
                type: 'v2SetVar',
                operator: '=',
                var: '',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2If':
            return {
                type: 'v2If',
                indent: 0,
                condition: '=',
                targetType: 'value',
                target: '',
                source: ''
            }
        case 'v2IfAdvanced':
            return {
                type: 'v2IfAdvanced',
                indent: 0,
                condition: '=',
                targetType: 'value',
                target: '',
                sourceType: 'value',
                source: '',
            }
        case 'v2Else':
            return {
                type: 'v2Else',
                indent: 0
            }
        case 'v2Loop':
            return {
                type: 'v2Loop',
                indent: 0,
            }
        case 'v2LoopNTimes':
            return {
                type: 'v2LoopNTimes',
                indent: 0,
                value: '',
                valueType: 'value'
            }
        case 'v2BreakLoop':
            return {
                type: 'v2BreakLoop',
                indent: 0
            }
        case 'v2RunTrigger':
            return {
                type: 'v2RunTrigger',
                indent: 0,
                target: ''
            }
        case 'v2ConsoleLog':
            return {
                type: 'v2ConsoleLog',
                indent: 0,
                sourceType: 'value',
                source: ''
            }
        case 'v2StopTrigger':
            return {
                type: 'v2StopTrigger',
                indent: 0
            }
        case 'v2CutChat':
            return {
                type: 'v2CutChat',
                indent: 0,
                start: '0',
                end: '0',
                startType: 'value',
                endType: 'value'
            }
        case 'v2ModifyChat':
            return {
                type: 'v2ModifyChat',
                index: '',
                indexType: 'value',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2SystemPrompt':
            return {
                type: 'v2SystemPrompt',
                location: 'start',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2Impersonate':
            return {
                type: 'v2Impersonate',
                role: 'user',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2Command':
            return {
                type: 'v2Command',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2SendAIprompt':
            return {
                type: 'v2SendAIprompt',
                indent: 0
            }
        case 'v2ImgGen':
            return {
                type: 'v2ImgGen',
                value: '',
                valueType: 'value',
                negValue: '',
                negValueType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2CheckSimilarity':
            return {
                type: 'v2CheckSimilarity',
                source: '',
                sourceType: 'value',
                value: '',
                valueType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2RunLLM':
            return {
                type: 'v2RunLLM',
                value: '',
                valueType: 'value',
                outputVar: '',
                indent: 0,
                model: 'model',
                streaming: false
            }
        case 'v2ShowAlert':
            return {
                type: 'v2ShowAlert',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2ExtractRegex':
            return {
                type: 'v2ExtractRegex',
                value: '',
                valueType: 'value',
                regex: '',
                regexType: 'value',
                flags: '',
                flagsType: 'value',
                result: '',
                resultType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2GetLastMessage':
            return {
                type: 'v2GetLastMessage',
                outputVar: '',
                indent: 0
            }
        case 'v2GetMessageAtIndex':
            return {
                type: 'v2GetMessageAtIndex',
                index: '',
                indexType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2GetMessageCount':
            return {
                type: 'v2GetMessageCount',
                outputVar: '',
                indent: 0
            }
        case 'v2ModifyLorebook':
            return {
                type: 'v2ModifyLorebook',
                target: '',
                targetType: 'value',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2GetLorebook':
            return {
                type: 'v2GetLorebook',
                target: '',
                targetType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2GetLorebookCount':
            return {
                type: 'v2GetLorebookCount',
                outputVar: '',
                indent: 0
            }
        case 'v2GetLorebookEntry':
            return {
                type: 'v2GetLorebookEntry',
                index: '',
                indexType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2SetLorebookActivation':
            return {
                type: 'v2SetLorebookActivation',
                index: '',
                indexType: 'value',
                value: true,
                indent: 0
            }
        case 'v2GetLorebookIndexViaName':
            return {
                type: 'v2GetLorebookIndexViaName',
                name: '',
                nameType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2Random':
            return {
                type: 'v2Random',
                outputVar: '',
                min: '0',
                max: '100',
                minType: 'value',
                maxType: 'value',
                indent: 0
            }
        case 'v2GetCharAt':
            return {
                type: 'v2GetCharAt',
                source: '',
                sourceType: 'value',
                index: '',
                indexType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2GetCharCount':
            return {
                type: 'v2GetCharCount',
                source: '',
                sourceType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2ToLowerCase':
            return {
                type: 'v2ToLowerCase',
                source: '',
                sourceType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2ToUpperCase':
            return {
                type: 'v2ToUpperCase',
                source: '',
                sourceType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2SetCharAt':
            return {
                type: 'v2SetCharAt',
                source: '',
                sourceType: 'value',
                index: '',
                indexType: 'value',
                value: '',
                valueType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2SplitString':
            return {
                type: 'v2SplitString',
                source: '',
                sourceType: 'value',
                delimiter: '',
                delimiterType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2JoinArrayVar':
            return {
                type: 'v2JoinArrayVar',
                var: '',
                varType: 'value',
                delimiter: '',
                delimiterType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2GetCharacterDesc':
            return {
                type: 'v2GetCharacterDesc',
                outputVar: '',
                indent: 0
            }
        case 'v2SetCharacterDesc':
            return {
                type: 'v2SetCharacterDesc',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2GetPersonaDesc':
            return {
                type: 'v2GetPersonaDesc',
                outputVar: '',
                indent: 0
            }
        case 'v2SetPersonaDesc':
            return {
                type: 'v2SetPersonaDesc',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2MakeArrayVar':
            return {
                type: 'v2MakeArrayVar',
                var: '',
                indent: 0
            }
        case 'v2GetArrayVarLength':
            return {
                type: 'v2GetArrayVarLength',
                var: '',
                outputVar: '',
                indent: 0
            }
        case 'v2GetArrayVar':
            return {
                type: 'v2GetArrayVar',
                var: '',
                index: '',
                indexType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2SetArrayVar':
            return {
                type: 'v2SetArrayVar',
                var: '',
                index: '',
                indexType: 'value',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2Tokenize': {
            return {
                type: 'v2Tokenize',
                value: '',
                valueType: 'value',
                indent: 0,
                outputVar: ""
            }
        }
        case 'v2PushArrayVar':
            return {
                type: 'v2PushArrayVar',
                var: '',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2PopArrayVar':
            return {
                type: 'v2PopArrayVar',
                var: '',
                outputVar: '',
                indent: 0
            }
        case 'v2ShiftArrayVar':
            return {
                type: 'v2ShiftArrayVar',
                var: '',
                outputVar: '',
                indent: 0
            }
        case 'v2UnshiftArrayVar':
            return {
                type: 'v2UnshiftArrayVar',
                var: '',
                value: '',
                valueType: 'value',
                indent: 0
            }
        case 'v2SpliceArrayVar':
            return {
                type: 'v2SpliceArrayVar',
                var: '',
                start: '',
                startType: 'value',
                item: '',
                itemType: 'value',
                indent: 0
            }
        case 'v2SliceArrayVar':
            return {
                type: 'v2SliceArrayVar',
                var: '',
                start: '',
                startType: 'value',
                end: '',
                endType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2GetIndexOfValueInArrayVar':
            return {
                type: 'v2GetIndexOfValueInArrayVar',
                var: '',
                value: '',
                valueType: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2RemoveIndexFromArrayVar':
            return {
                type: 'v2RemoveIndexFromArrayVar',
                var: '',
                index: '',
                indexType: 'value',
                indent: 0
            }
        case 'v2ConcatString':
            return {
                type: 'v2ConcatString',
                source1: '',
                source1Type: 'value',
                source2: '',
                source2Type: 'value',
                outputVar: '',
                indent: 0
            }
        case 'v2GetLastUserMessage': {
            return {
                type: 'v2GetLastUserMessage',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2GetLastCharMessage': {
            return {
                type: 'v2GetLastCharMessage',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2GetFirstMessage': {
            return {
                type: 'v2GetFirstMessage',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2GetAlertInput': {
            return {
                type: 'v2GetAlertInput',
                outputVar: '',
                indent: 0,
                display: '',
                displayType: 'value'
            }
        }
        case 'v2GetAlertSelect': {
            return {
                type: 'v2GetAlertSelect',
                display: '',
                displayType: 'value',
                value: '',
                valueType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2GetDisplayState': {
            return {
                type: 'v2GetDisplayState',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2SetDisplayState': {
            return {
                type: 'v2SetDisplayState',
                value: '',
                valueType: 'value',
                indent: 0
            }
        }
        case 'v2UpdateGUI': {
            return {
                type: 'v2UpdateGUI',
                indent: 0
            }
        }
        case 'v2UpdateChatAt': {
            return {
                type: 'v2UpdateChatAt',
                index: '0',
                indent: 0
            }
        }
        case 'v2Wait': {
            return {
                type: 'v2Wait',
                value: '1',
                valueType: 'value',
                indent: 0
            }
        }
        case 'v2GetRequestState': {
            return {
                type: 'v2GetRequestState',
                outputVar: '',
                index: '',
                indexType: 'value',
                indent: 0
            }
        }
        case 'v2SetRequestState': {
            return {
                type: 'v2SetRequestState',
                value: '',
                valueType: 'value',
                index: '',
                indexType: 'value',
                indent: 0
            }
        }
        case 'v2GetRequestStateRole': {
            return {
                type: 'v2GetRequestStateRole',
                outputVar: '',
                index: '',
                indexType: 'value',
                indent: 0
            }
        }
        case 'v2SetRequestStateRole': {
            return {
                type: 'v2SetRequestStateRole',
                value: '',
                valueType: 'value',
                index: '',
                indexType: 'value',
                indent: 0
            }
        }
        case 'v2GetRequestStateLength': {
            return {
                type: 'v2GetRequestStateLength',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2StopPromptSending': {
            return {
                type: 'v2StopPromptSending',
                indent: 0
            }
        }
        case 'v2QuickSearchChat': {
            return {
                type: 'v2QuickSearchChat',
                value: '',
                valueType: 'value',
                indent: 0,
                condition: 'loose',
                depth: '3',
                depthType: 'value',
                outputVar: ''
            }
        }
        case 'v2GetAllLorebooks': {
            return {
                type: 'v2GetAllLorebooks',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2RegexTest': {
            return {
                type: 'v2RegexTest',
                value: '',
                valueType: 'value',
                regex: '',
                regexType: 'value',
                flags: '',
                flagsType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2GetLorebookByName': {
            return {
                type: 'v2GetLorebookByName',
                name: '',
                nameType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2GetLorebookByIndex': {
            return {
                type: 'v2GetLorebookByIndex',
                index: '',
                indexType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2CreateLorebook': {
            return {
                type: 'v2CreateLorebook',
                name: '',
                nameType: 'value',
                key: '',
                keyType: 'value',
                content: '',
                contentType: 'value',
                insertOrder: '100',
                insertOrderType: 'value',
                indent: 0
            }
        }
        case 'v2ModifyLorebookByIndex': {
            return {
                type: 'v2ModifyLorebookByIndex',
                index: '',
                indexType: 'value',
                name: '{{slot}}',
                nameType: 'value',
                key: '{{slot}}',
                keyType: 'value',
                content: '{{slot}}',
                contentType: 'value',
                insertOrder: '{{slot}}',
                insertOrderType: 'value',
                indent: 0
            }
        }
        case 'v2DeleteLorebookByIndex': {
            return {
                type: 'v2DeleteLorebookByIndex',
                index: '',
                indexType: 'value',
                indent: 0
            }
        }
        case 'v2GetLorebookCountNew': {
            return {
                type: 'v2GetLorebookCountNew',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2SetLorebookAlwaysActive': {
            return {
                type: 'v2SetLorebookAlwaysActive',
                index: '',
                indexType: 'value',
                value: true,
                indent: 0
            }
        }
        case 'v2GetReplaceGlobalNote': {
            return {
                type: 'v2GetReplaceGlobalNote',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2SetReplaceGlobalNote': {
            return {
                type: 'v2SetReplaceGlobalNote',
                value: '',
                valueType: 'value',
                indent: 0
            }
        }
        case 'v2GetAuthorNote': {
            return {
                type: 'v2GetAuthorNote',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2SetAuthorNote': {
            return {
                type: 'v2SetAuthorNote',
                value: '',
                valueType: 'value',
                indent: 0
            }
        }
        case 'v2MakeDictVar': {
            return {
                type: 'v2MakeDictVar',
                var: '',
                indent: 0
            }
        }
        case 'v2GetDictVar': {
            return {
                type: 'v2GetDictVar',
                var: '',
                varType: 'value',
                key: '',
                keyType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2SetDictVar': {
            return {
                type: 'v2SetDictVar',
                var: '',
                varType: 'value',
                key: '',
                keyType: 'value',
                value: '',
                valueType: 'value',
                indent: 0
            }
        }
        case 'v2DeleteDictKey': {
            return {
                type: 'v2DeleteDictKey',
                var: '',
                varType: 'value',
                key: '',
                keyType: 'value',
                indent: 0
            }
        }
        case 'v2HasDictKey': {
            return {
                type: 'v2HasDictKey',
                var: '',
                varType: 'value',
                key: '',
                keyType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2ClearDict': {
            return {
                type: 'v2ClearDict',
                var: '',
                indent: 0
            }
        }
        case 'v2GetDictSize': {
            return {
                type: 'v2GetDictSize',
                var: '',
                varType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2GetDictKeys': {
            return {
                type: 'v2GetDictKeys',
                var: '',
                varType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2GetDictValues': {
            return {
                type: 'v2GetDictValues',
                var: '',
                varType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2Calculate': {
            return {
                type: 'v2Calculate',
                expression: '',
                expressionType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2ReplaceString': {
            return {
                type: 'v2ReplaceString',
                source: '',
                sourceType: 'value',
                regex: '',
                regexType: 'value',
                result: '',
                resultType: 'value',
                replacement: '',
                replacementType: 'value',
                flags: '',
                flagsType: 'value',
                outputVar: '',
                indent: 0
            }
        }
        case 'v2Comment': {
            return {
                type: 'v2Comment',
                value: '',
                indent: 0
            }
        }
        case 'v2DeclareLocalVar': {
            return {
                type: 'v2DeclareLocalVar',
                var: '',
                value: '',
                valueType: 'value',
                indent: 0
            }
        }
        default:
            throw new Error(`알 수 없는 트리거 이펙트 종류: ${type}`)
    }
}
