// TriggerV2List/editorFields.ts 의 편집 칸 표 시험.
// 기대값은 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 의 편집 칸(2995-4025행)에서 구했다.
// (구현의 출력을 복사하지 않는다.)
import { describe, expect, it } from 'vitest'
import { effectCategories } from './defaultEditType'
import { EDITOR_FIELDS, getEditorFieldSpec, isKnownEditorType, validateEditorField } from './editorFields'

// 'text' = 자유 글(TextInput·TextAreaInput), 'bool' = CheckInput, 배열 = SelectInput 의 선택지.
type ExpectedField = 'text' | 'bool' | readonly string[]
const VALUE_VAR = ['value', 'var'] as const
const VALUE_VAR_REGEX = ['value', 'var', 'regex'] as const

// 원본 2995-4025행의 편집 칸을 종류별로 옮긴 기대값.
const EXPECTED: Record<string, Record<string, ExpectedField>> = {
    // 2995-3012행
    v2SetVar: { var: 'text', operator: ['=', '+=', '-=', '*=', '/=', '%='], valueType: VALUE_VAR, value: 'text' },
    // 3013-3064행
    v2If: { source: 'text', condition: ['=', '!=', '>', '<', '>=', '<='], targetType: VALUE_VAR, target: 'text' },
    v2IfAdvanced: {
        sourceType: VALUE_VAR,
        source: 'text',
        condition: ['=', '!=', '>', '<', '>=', '<=', '≒', '∋', '∈', '∌', '∉', '≡'],
        targetType: VALUE_VAR,
        target: 'text',
    },
    // 3065-3075행
    v2RunTrigger: { target: 'text' },
    // 3076-3082행
    v2ConsoleLog: { sourceType: VALUE_VAR, source: 'text' },
    // 3084-3090행
    v2ShowAlert: { valueType: VALUE_VAR, value: 'text' },
    // 3092-3109행
    v2RunLLM: { valueType: VALUE_VAR, value: 'text', model: ['model', 'submodel'], streaming: 'bool', outputVar: 'text' },
    // 3111-3125행
    v2CheckSimilarity: { sourceType: VALUE_VAR, source: 'text', valueType: VALUE_VAR, value: 'text', outputVar: 'text' },
    // 3126-3138행
    v2CutChat: { startType: VALUE_VAR, start: 'text', endType: VALUE_VAR, end: 'text' },
    // 3140-3146행
    v2Command: { valueType: VALUE_VAR, value: 'text' },
    // 3148-3160행
    v2SystemPrompt: { location: ['start', 'historyend', 'promptend'], valueType: VALUE_VAR, value: 'text' },
    // 3162-3173행
    v2Impersonate: { role: ['user', 'char'], valueType: VALUE_VAR, value: 'text' },
    // 3175-3187행
    v2ModifyChat: { indexType: VALUE_VAR, index: 'text', valueType: VALUE_VAR, value: 'text' },
    // 3188-3194행
    v2LoopNTimes: { valueType: VALUE_VAR, value: 'text' },
    // 3195-3197행
    v2GetLastMessage: { outputVar: 'text' },
    // 3199-3207행
    v2GetMessageAtIndex: { indexType: VALUE_VAR, index: 'text', outputVar: 'text' },
    // 3209-3211행
    v2GetMessageCount: { outputVar: 'text' },
    // 3213-3225행
    v2ModifyLorebook: { targetType: VALUE_VAR, target: 'text', valueType: VALUE_VAR, value: 'text' },
    // 3227-3235행
    v2GetLorebook: { targetType: VALUE_VAR, target: 'text', outputVar: 'text' },
    // 3237-3239행
    v2GetLorebookCountNew: { outputVar: 'text' },
    // 3241-3249행
    v2GetLorebookEntry: { indexType: VALUE_VAR, index: 'text', outputVar: 'text' },
    // 3251-3258행
    v2SetLorebookActivation: { indexType: VALUE_VAR, index: 'text', value: 'bool' },
    // 3259-3267행
    v2GetLorebookIndexViaName: { nameType: VALUE_VAR, name: 'text', outputVar: 'text' },
    // 3268-3283행
    v2Random: { minType: VALUE_VAR, min: 'text', maxType: VALUE_VAR, max: 'text', outputVar: 'text' },
    // 3284-3298행
    v2GetCharAt: { sourceType: VALUE_VAR, source: 'text', indexType: VALUE_VAR, index: 'text', outputVar: 'text' },
    // 3301-3309행
    v2GetCharCount: { sourceType: VALUE_VAR, source: 'text', outputVar: 'text' },
    // 3311-3327행
    v2ImgGen: { valueType: VALUE_VAR, value: 'text', negValueType: VALUE_VAR, negValue: 'text', outputVar: 'text' },
    // 3329-3337행
    v2ToLowerCase: { sourceType: VALUE_VAR, source: 'text', outputVar: 'text' },
    // 3339-3347행
    v2ToUpperCase: { sourceType: VALUE_VAR, source: 'text', outputVar: 'text' },
    // 3349-3369행
    v2SetCharAt: {
        sourceType: VALUE_VAR,
        source: 'text',
        indexType: VALUE_VAR,
        index: 'text',
        valueType: VALUE_VAR,
        value: 'text',
        outputVar: 'text',
    },
    // 3371-3386행
    v2SplitString: { sourceType: VALUE_VAR, source: 'text', delimiterType: VALUE_VAR_REGEX, delimiter: 'text', outputVar: 'text' },
    // 3388-3402행
    v2JoinArrayVar: { varType: VALUE_VAR, var: 'text', delimiterType: VALUE_VAR, delimiter: 'text', outputVar: 'text' },
    // 3404-3406행
    v2GetCharacterDesc: { outputVar: 'text' },
    // 3408-3414행
    v2SetCharacterDesc: { valueType: VALUE_VAR, value: 'text' },
    // 3415-3417행
    v2GetPersonaDesc: { outputVar: 'text' },
    // 3418-3424행
    v2SetPersonaDesc: { valueType: VALUE_VAR, value: 'text' },
    // 3425-3454행
    v2ExtractRegex: {
        valueType: VALUE_VAR,
        value: 'text',
        regexType: VALUE_VAR,
        regex: 'text',
        resultType: VALUE_VAR,
        result: 'text',
        flagsType: VALUE_VAR,
        flags: 'text',
        outputVar: 'text',
    },
    // 3455-3457행
    v2MakeArrayVar: { var: 'text' },
    // 3459-3463행
    v2GetArrayVarLength: { var: 'text', outputVar: 'text' },
    // 3465-3475행
    v2GetArrayVar: { var: 'text', indexType: VALUE_VAR, index: 'text', outputVar: 'text' },
    // 3477-3491행
    v2SetArrayVar: { var: 'text', indexType: VALUE_VAR, index: 'text', valueType: VALUE_VAR, value: 'text' },
    // 3493-3501행
    v2PushArrayVar: { var: 'text', valueType: VALUE_VAR, value: 'text' },
    // 3503-3507행
    v2PopArrayVar: { var: 'text', outputVar: 'text' },
    // 3509-3513행
    v2ShiftArrayVar: { var: 'text', outputVar: 'text' },
    // 3515-3523행
    v2UnshiftArrayVar: { var: 'text', valueType: VALUE_VAR, value: 'text' },
    // 3525-3539행
    v2SpliceArrayVar: { var: 'text', startType: VALUE_VAR, start: 'text', itemType: VALUE_VAR, item: 'text' },
    // 3540-3556행
    v2SliceArrayVar: { var: 'text', startType: VALUE_VAR, start: 'text', endType: VALUE_VAR, end: 'text', outputVar: 'text' },
    // 3557-3570행
    v2GetIndexOfValueInArrayVar: { var: 'text', valueType: VALUE_VAR, value: 'text', outputVar: 'text' },
    // 3571-3580행
    v2RemoveIndexFromArrayVar: { var: 'text', indexType: VALUE_VAR, index: 'text' },
    // 3581-3597행
    v2ConcatString: { source1Type: VALUE_VAR, source1: 'text', source2Type: VALUE_VAR, source2: 'text', outputVar: 'text' },
    // 3598-3600행
    v2GetLastUserMessage: { outputVar: 'text' },
    // 3601-3603행
    v2GetLastCharMessage: { outputVar: 'text' },
    // 3604-3606행
    v2GetFirstMessage: { outputVar: 'text' },
    // 3607-3616행
    v2GetAlertInput: { displayType: VALUE_VAR, display: 'text', outputVar: 'text' },
    // 3617-3633행
    v2GetAlertSelect: { displayType: VALUE_VAR, display: 'text', valueType: VALUE_VAR, value: 'text', outputVar: 'text' },
    // 3634-3636행
    v2GetDisplayState: { outputVar: 'text' },
    // 3637-3643행
    v2SetDisplayState: { valueType: VALUE_VAR, value: 'text' },
    // 3644-3650행
    v2Wait: { valueType: VALUE_VAR, value: 'text' },
    // 3651-3660행
    v2GetRequestState: { indexType: VALUE_VAR, index: 'text', outputVar: 'text' },
    // 3661-3670행
    v2GetRequestStateRole: { indexType: VALUE_VAR, index: 'text', outputVar: 'text' },
    // 3671-3684행
    v2SetRequestState: { indexType: VALUE_VAR, index: 'text', valueType: VALUE_VAR, value: 'text' },
    // 3685-3698행
    v2SetRequestStateRole: { indexType: VALUE_VAR, index: 'text', valueType: VALUE_VAR, value: 'text' },
    // 3699-3701행
    v2GetRequestStateLength: { outputVar: 'text' },
    // 3702-3725행
    v2QuickSearchChat: {
        valueType: VALUE_VAR,
        value: 'text',
        condition: ['loose', 'strict', 'regex'],
        depthType: VALUE_VAR,
        depth: 'text',
        outputVar: 'text',
    },
    // 3726-3735행
    v2Tokenize: { valueType: VALUE_VAR, value: 'text', outputVar: 'text' },
    // 3736-3738행
    v2GetAllLorebooks: { outputVar: 'text' },
    // 3739-3747행
    v2GetLorebookByName: { nameType: VALUE_VAR, name: 'text', outputVar: 'text' },
    // 3748-3756행
    v2GetLorebookByIndex: { indexType: VALUE_VAR, index: 'text', outputVar: 'text' },
    // 3757-3781행
    v2CreateLorebook: {
        nameType: VALUE_VAR,
        name: 'text',
        keyType: VALUE_VAR,
        key: 'text',
        contentType: VALUE_VAR,
        content: 'text',
        insertOrderType: VALUE_VAR,
        insertOrder: 'text',
    },
    // 3782-3812행
    v2ModifyLorebookByIndex: {
        indexType: VALUE_VAR,
        index: 'text',
        nameType: VALUE_VAR,
        name: 'text',
        keyType: VALUE_VAR,
        key: 'text',
        contentType: VALUE_VAR,
        content: 'text',
        insertOrderType: VALUE_VAR,
        insertOrder: 'text',
    },
    // 3813-3819행
    v2DeleteLorebookByIndex: { indexType: VALUE_VAR, index: 'text' },
    // 3820-3827행
    v2SetLorebookAlwaysActive: { indexType: VALUE_VAR, index: 'text', value: 'bool' },
    // 3828-3830행
    v2UpdateChatAt: { index: 'text' },
    // 3831-3853행
    v2RegexTest: {
        valueType: VALUE_VAR,
        value: 'text',
        regexType: VALUE_VAR,
        regex: 'text',
        flagsType: VALUE_VAR,
        flags: 'text',
        outputVar: 'text',
    },
    // 3854-3856행
    v2GetReplaceGlobalNote: { outputVar: 'text' },
    // 3857-3863행
    v2SetReplaceGlobalNote: { valueType: VALUE_VAR, value: 'text' },
    // 3864-3866행
    v2GetAuthorNote: { outputVar: 'text' },
    // 3867-3873행
    v2SetAuthorNote: { valueType: VALUE_VAR, value: 'text' },
    // 3874-3876행
    v2MakeDictVar: { var: 'text' },
    // 3877-3891행
    v2GetDictVar: { varType: VALUE_VAR, var: 'text', keyType: VALUE_VAR, key: 'text', outputVar: 'text' },
    // 3892-3910행
    v2SetDictVar: { varType: VALUE_VAR, var: 'text', keyType: VALUE_VAR, key: 'text', valueType: VALUE_VAR, value: 'text' },
    // 3911-3923행
    v2DeleteDictKey: { varType: VALUE_VAR, var: 'text', keyType: VALUE_VAR, key: 'text' },
    // 3924-3938행
    v2HasDictKey: { varType: VALUE_VAR, var: 'text', keyType: VALUE_VAR, key: 'text', outputVar: 'text' },
    // 3939-3941행
    v2ClearDict: { var: 'text' },
    // 3942-3950행
    v2GetDictSize: { varType: VALUE_VAR, var: 'text', outputVar: 'text' },
    // 3951-3959행
    v2GetDictKeys: { varType: VALUE_VAR, var: 'text', outputVar: 'text' },
    // 3960-3968행
    v2GetDictValues: { varType: VALUE_VAR, var: 'text', outputVar: 'text' },
    // 3969-3977행
    v2Calculate: { expressionType: VALUE_VAR, expression: 'text', outputVar: 'text' },
    // 3978-4010행
    v2ReplaceString: {
        sourceType: VALUE_VAR,
        source: 'text',
        regexType: VALUE_VAR,
        regex: 'text',
        resultType: VALUE_VAR,
        result: 'text',
        replacementType: VALUE_VAR,
        replacement: 'text',
        flagsType: VALUE_VAR,
        flags: 'text',
        outputVar: 'text',
    },
    // 4011-4013행
    v2Comment: { value: 'text' },
    // 4014-4022행
    v2DeclareLocalVar: { var: 'text', valueType: VALUE_VAR, value: 'text' },
    // 4023-4025행: noConfig
    v2Else: {},
    v2Loop: {},
    v2BreakLoop: {},
    v2SendAIprompt: {},
    v2StopTrigger: {},
    v2UpdateGUI: {},
    v2StopPromptSending: {},
    // Deprecated 인 v2GetLorebookCount 는 원본 편집 칸에 분기가 없어 noConfig 다.
    v2GetLorebookCount: {},
    // 구조용
    v2Header: {},
    v2EndIndent: {},
}

function normalize(spec: { kind: string, options?: readonly string[] }): ExpectedField {
    if (spec.kind === 'boolean') {
        return 'bool'
    }
    return spec.options ?? 'text'
}

describe('EDITOR_FIELDS', () => {
    it('모든 이펙트 종류의 편집 칸 이름·모양·선택지가 원본과 같다', () => {
        for (const [type, fields] of Object.entries(EXPECTED)) {
            const actual = EDITOR_FIELDS[type]
            expect(actual, type).toBeDefined()
            expect(Object.keys(actual).sort(), type).toEqual(Object.keys(fields).sort())
            for (const [field, expected] of Object.entries(fields)) {
                expect(normalize(actual[field]), `${type}.${field}`).toEqual(expected)
            }
        }
    })

    it('표의 종류 집합이 원본의 종류 집합과 같다', () => {
        const categoryTypes = new Set(Object.values(effectCategories).flat())
        const structural = ['v2Else', 'v2Header', 'v2EndIndent']
        const expected = new Set([...categoryTypes, ...structural])
        expect(new Set(Object.keys(EDITOR_FIELDS))).toEqual(expected)
    })

    it('v2If 는 조건 선택지가 6개, v2IfAdvanced 는 12개다', () => {
        expect(EDITOR_FIELDS.v2If.condition.options).toEqual(['=', '!=', '>', '<', '>=', '<='])
        expect(EDITOR_FIELDS.v2IfAdvanced.condition.options).toEqual(['=', '!=', '>', '<', '>=', '<=', '≒', '∋', '∈', '∌', '∉', '≡'])
    })

    it('v2SplitString 의 delimiterType 만 regex 를 더 가진다', () => {
        expect(EDITOR_FIELDS.v2SplitString.delimiterType.options).toEqual(['value', 'var', 'regex'])
        expect(EDITOR_FIELDS.v2JoinArrayVar.delimiterType.options).toEqual(['value', 'var'])
    })

    it('참/거짓 칸은 v2RunLLM.streaming, v2SetLorebookActivation.value, v2SetLorebookAlwaysActive.value 뿐이다', () => {
        const boolFields: string[] = []
        for (const [type, table] of Object.entries(EDITOR_FIELDS)) {
            for (const [field, spec] of Object.entries(table)) {
                if (spec.kind === 'boolean') {
                    boolFields.push(`${type}.${field}`)
                }
            }
        }
        expect(boolFields.sort()).toEqual([
            'v2RunLLM.streaming',
            'v2SetLorebookActivation.value',
            'v2SetLorebookAlwaysActive.value',
        ])
    })
})

describe('getEditorFieldSpec·isKnownEditorType', () => {
    it('아는 종류·칸이면 표를 돌려준다', () => {
        expect(isKnownEditorType('v2SetVar')).toBe(true)
        expect(getEditorFieldSpec('v2SetVar', 'var')).toEqual({ kind: 'string' })
        expect(getEditorFieldSpec('v2RunLLM', 'streaming')).toEqual({ kind: 'boolean' })
    })

    it('모르는 종류·칸이면 undefined', () => {
        expect(isKnownEditorType('v2Nope')).toBe(false)
        expect(getEditorFieldSpec('v2Nope', 'var')).toBeUndefined()
        expect(getEditorFieldSpec('v2SetVar', 'indent')).toBeUndefined()
        expect(getEditorFieldSpec('v2SetVar', 'type')).toBeUndefined()
        expect(getEditorFieldSpec('v2Loop', 'var')).toBeUndefined()
    })
})

describe('validateEditorField', () => {
    it('맞는 값은 통과한다', () => {
        expect(validateEditorField('v2SetVar', 'var', 'x')).toEqual({ ok: true, value: 'x' })
        expect(validateEditorField('v2SetVar', 'operator', '+=')).toEqual({ ok: true, value: '+=' })
        expect(validateEditorField('v2RunLLM', 'streaming', true)).toEqual({ ok: true, value: true })
    })

    it('모르는 종류·칸은 거절한다', () => {
        expect(validateEditorField('v2Nope', 'var', 'x').ok).toBe(false)
        expect(validateEditorField('v2SetVar', 'indent', 0).ok).toBe(false)
        expect(validateEditorField('v2Loop', 'var', 'x').ok).toBe(false)
    })

    it('글/참거짓 종류가 다르면 거절한다', () => {
        expect(validateEditorField('v2SetVar', 'var', true).ok).toBe(false)
        expect(validateEditorField('v2RunLLM', 'streaming', 'true').ok).toBe(false)
    })

    it('선택지 밖의 값은 거절한다', () => {
        expect(validateEditorField('v2SetVar', 'operator', '**=').ok).toBe(false)
        expect(validateEditorField('v2If', 'condition', '≡').ok).toBe(false)
        expect(validateEditorField('v2IfAdvanced', 'condition', '≡')).toEqual({ ok: true, value: '≡' })
        expect(validateEditorField('v2SplitString', 'delimiterType', 'regex')).toEqual({ ok: true, value: 'regex' })
        expect(validateEditorField('v2JoinArrayVar', 'delimiterType', 'regex').ok).toBe(false)
    })
})
