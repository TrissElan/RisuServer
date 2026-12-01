// 트리거 V2 이펙트 편집 칸의 서버 쪽 허용 목록.
//
// 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 의 편집 칸(2995-4025행)에서
// 이펙트 종류마다 브라우저가 고칠 수 있는 칸과 그 값의 모양을 그대로 옮긴 것이다.
//   - kind 'string': TextInput·TextAreaInput·SelectInput 이 보내는 글
//   - kind 'boolean': CheckInput 이 보내는 참/거짓
//   - options: SelectInput 의 OptionInput 값(그 밖의 값은 원본에 없다)
// type·indent 는 브라우저가 고치는 칸이 아니다(종류는 selectEffectType, indent 는 saveEffect 가 정한다).
// noConfig 인 종류(v2Else, v2Loop, v2BreakLoop, v2SendAIprompt, v2StopTrigger, v2UpdateGUI, v2StopPromptSending)는
// 고칠 칸이 없다(원본 4023-4025행의 {:else} <span>{language.noConfig}</span>).
// v2Header·v2EndIndent 는 구조용이라 편집기에서 열리지 않지만, 종류 표를 빠짐없이 두기 위해 빈 표로 넣는다.

export type EditorFieldKind = 'string' | 'boolean'

export interface EditorFieldSpec {
    readonly kind: EditorFieldKind
    // SelectInput 의 선택지. 없으면 자유 글(TextInput·TextAreaInput).
    readonly options?: readonly string[]
}

export type EditorFieldTable = Readonly<Record<string, EditorFieldSpec>>

const TEXT: EditorFieldSpec = { kind: 'string' }
const BOOL: EditorFieldSpec = { kind: 'boolean' }
// 원본의 value/var 선택지(SelectInput).
const VALUE_VAR: EditorFieldSpec = { kind: 'string', options: ['value', 'var'] }
// 원본 v2SplitString 의 delimiterType 만 regex 를 더 가진다(3382행).
const VALUE_VAR_REGEX: EditorFieldSpec = { kind: 'string', options: ['value', 'var', 'regex'] }

// 원본 2995-4025행의 편집 칸을 이펙트 종류별로 옮긴 표.
export const EDITOR_FIELDS: Readonly<Record<string, EditorFieldTable>> = {
    // 2995-3012행
    v2SetVar: {
        var: TEXT,
        operator: { kind: 'string', options: ['=', '+=', '-=', '*=', '/=', '%='] },
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3013-3064행 (v2If 는 sourceType 이 없고 조건 선택지가 6개다)
    v2If: {
        source: TEXT,
        condition: { kind: 'string', options: ['=', '!=', '>', '<', '>=', '<='] },
        targetType: VALUE_VAR,
        target: TEXT,
    },
    // 3013-3064행 (v2IfAdvanced 는 sourceType 이 있고 조건 선택지가 12개다)
    v2IfAdvanced: {
        sourceType: VALUE_VAR,
        source: TEXT,
        condition: { kind: 'string', options: ['=', '!=', '>', '<', '>=', '<=', '≒', '∋', '∈', '∌', '∉', '≡'] },
        targetType: VALUE_VAR,
        target: TEXT,
    },
    // 3065-3075행 (선택지는 지금 트리거 이름들이라 자유 글로 둔다)
    v2RunTrigger: {
        target: TEXT,
    },
    // 3076-3082행
    v2ConsoleLog: {
        sourceType: VALUE_VAR,
        source: TEXT,
    },
    // 3084-3090행
    v2ShowAlert: {
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3092-3109행
    v2RunLLM: {
        valueType: VALUE_VAR,
        value: TEXT,
        model: { kind: 'string', options: ['model', 'submodel'] },
        streaming: BOOL,
        outputVar: TEXT,
    },
    // 3111-3125행
    v2CheckSimilarity: {
        sourceType: VALUE_VAR,
        source: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
        outputVar: TEXT,
    },
    // 3126-3138행
    v2CutChat: {
        startType: VALUE_VAR,
        start: TEXT,
        endType: VALUE_VAR,
        end: TEXT,
    },
    // 3140-3146행
    v2Command: {
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3148-3160행
    v2SystemPrompt: {
        location: { kind: 'string', options: ['start', 'historyend', 'promptend'] },
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3162-3173행
    v2Impersonate: {
        role: { kind: 'string', options: ['user', 'char'] },
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3175-3187행
    v2ModifyChat: {
        indexType: VALUE_VAR,
        index: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3188-3194행
    v2LoopNTimes: {
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3195-3197행
    v2GetLastMessage: {
        outputVar: TEXT,
    },
    // 3199-3207행
    v2GetMessageAtIndex: {
        indexType: VALUE_VAR,
        index: TEXT,
        outputVar: TEXT,
    },
    // 3209-3211행
    v2GetMessageCount: {
        outputVar: TEXT,
    },
    // 3213-3225행
    v2ModifyLorebook: {
        targetType: VALUE_VAR,
        target: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3227-3235행
    v2GetLorebook: {
        targetType: VALUE_VAR,
        target: TEXT,
        outputVar: TEXT,
    },
    // 3237-3239행
    v2GetLorebookCountNew: {
        outputVar: TEXT,
    },
    // 3241-3249행
    v2GetLorebookEntry: {
        indexType: VALUE_VAR,
        index: TEXT,
        outputVar: TEXT,
    },
    // 3251-3258행
    v2SetLorebookActivation: {
        indexType: VALUE_VAR,
        index: TEXT,
        value: BOOL,
    },
    // 3259-3267행
    v2GetLorebookIndexViaName: {
        nameType: VALUE_VAR,
        name: TEXT,
        outputVar: TEXT,
    },
    // 3268-3283행
    v2Random: {
        minType: VALUE_VAR,
        min: TEXT,
        maxType: VALUE_VAR,
        max: TEXT,
        outputVar: TEXT,
    },
    // 3284-3298행
    v2GetCharAt: {
        sourceType: VALUE_VAR,
        source: TEXT,
        indexType: VALUE_VAR,
        index: TEXT,
        outputVar: TEXT,
    },
    // 3301-3309행
    v2GetCharCount: {
        sourceType: VALUE_VAR,
        source: TEXT,
        outputVar: TEXT,
    },
    // 3311-3327행
    v2ImgGen: {
        valueType: VALUE_VAR,
        value: TEXT,
        negValueType: VALUE_VAR,
        negValue: TEXT,
        outputVar: TEXT,
    },
    // 3329-3337행
    v2ToLowerCase: {
        sourceType: VALUE_VAR,
        source: TEXT,
        outputVar: TEXT,
    },
    // 3339-3347행
    v2ToUpperCase: {
        sourceType: VALUE_VAR,
        source: TEXT,
        outputVar: TEXT,
    },
    // 3349-3369행
    v2SetCharAt: {
        sourceType: VALUE_VAR,
        source: TEXT,
        indexType: VALUE_VAR,
        index: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
        outputVar: TEXT,
    },
    // 3371-3386행
    v2SplitString: {
        sourceType: VALUE_VAR,
        source: TEXT,
        delimiterType: VALUE_VAR_REGEX,
        delimiter: TEXT,
        outputVar: TEXT,
    },
    // 3388-3402행
    v2JoinArrayVar: {
        varType: VALUE_VAR,
        var: TEXT,
        delimiterType: VALUE_VAR,
        delimiter: TEXT,
        outputVar: TEXT,
    },
    // 3404-3406행
    v2GetCharacterDesc: {
        outputVar: TEXT,
    },
    // 3408-3414행
    v2SetCharacterDesc: {
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3415-3417행
    v2GetPersonaDesc: {
        outputVar: TEXT,
    },
    // 3418-3424행
    v2SetPersonaDesc: {
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3425-3454행
    v2ExtractRegex: {
        valueType: VALUE_VAR,
        value: TEXT,
        regexType: VALUE_VAR,
        regex: TEXT,
        resultType: VALUE_VAR,
        result: TEXT,
        flagsType: VALUE_VAR,
        flags: TEXT,
        outputVar: TEXT,
    },
    // 3455-3457행
    v2MakeArrayVar: {
        var: TEXT,
    },
    // 3459-3463행
    v2GetArrayVarLength: {
        var: TEXT,
        outputVar: TEXT,
    },
    // 3465-3475행
    v2GetArrayVar: {
        var: TEXT,
        indexType: VALUE_VAR,
        index: TEXT,
        outputVar: TEXT,
    },
    // 3477-3491행
    v2SetArrayVar: {
        var: TEXT,
        indexType: VALUE_VAR,
        index: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3493-3501행
    v2PushArrayVar: {
        var: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3503-3507행
    v2PopArrayVar: {
        var: TEXT,
        outputVar: TEXT,
    },
    // 3509-3513행
    v2ShiftArrayVar: {
        var: TEXT,
        outputVar: TEXT,
    },
    // 3515-3523행
    v2UnshiftArrayVar: {
        var: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3525-3539행
    v2SpliceArrayVar: {
        var: TEXT,
        startType: VALUE_VAR,
        start: TEXT,
        itemType: VALUE_VAR,
        item: TEXT,
    },
    // 3540-3556행
    v2SliceArrayVar: {
        var: TEXT,
        startType: VALUE_VAR,
        start: TEXT,
        endType: VALUE_VAR,
        end: TEXT,
        outputVar: TEXT,
    },
    // 3557-3570행
    v2GetIndexOfValueInArrayVar: {
        var: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
        outputVar: TEXT,
    },
    // 3571-3580행
    v2RemoveIndexFromArrayVar: {
        var: TEXT,
        indexType: VALUE_VAR,
        index: TEXT,
    },
    // 3581-3597행
    v2ConcatString: {
        source1Type: VALUE_VAR,
        source1: TEXT,
        source2Type: VALUE_VAR,
        source2: TEXT,
        outputVar: TEXT,
    },
    // 3598-3600행
    v2GetLastUserMessage: {
        outputVar: TEXT,
    },
    // 3601-3603행
    v2GetLastCharMessage: {
        outputVar: TEXT,
    },
    // 3604-3606행
    v2GetFirstMessage: {
        outputVar: TEXT,
    },
    // 3607-3616행
    v2GetAlertInput: {
        displayType: VALUE_VAR,
        display: TEXT,
        outputVar: TEXT,
    },
    // 3617-3633행
    v2GetAlertSelect: {
        displayType: VALUE_VAR,
        display: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
        outputVar: TEXT,
    },
    // 3634-3636행
    v2GetDisplayState: {
        outputVar: TEXT,
    },
    // 3637-3643행
    v2SetDisplayState: {
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3644-3650행
    v2Wait: {
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3651-3660행
    v2GetRequestState: {
        indexType: VALUE_VAR,
        index: TEXT,
        outputVar: TEXT,
    },
    // 3661-3670행
    v2GetRequestStateRole: {
        indexType: VALUE_VAR,
        index: TEXT,
        outputVar: TEXT,
    },
    // 3671-3684행
    v2SetRequestState: {
        indexType: VALUE_VAR,
        index: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3685-3698행
    v2SetRequestStateRole: {
        indexType: VALUE_VAR,
        index: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3699-3701행
    v2GetRequestStateLength: {
        outputVar: TEXT,
    },
    // 3702-3725행
    v2QuickSearchChat: {
        valueType: VALUE_VAR,
        value: TEXT,
        condition: { kind: 'string', options: ['loose', 'strict', 'regex'] },
        depthType: VALUE_VAR,
        depth: TEXT,
        outputVar: TEXT,
    },
    // 3726-3735행
    v2Tokenize: {
        valueType: VALUE_VAR,
        value: TEXT,
        outputVar: TEXT,
    },
    // 3736-3738행
    v2GetAllLorebooks: {
        outputVar: TEXT,
    },
    // 3739-3747행
    v2GetLorebookByName: {
        nameType: VALUE_VAR,
        name: TEXT,
        outputVar: TEXT,
    },
    // 3748-3756행
    v2GetLorebookByIndex: {
        indexType: VALUE_VAR,
        index: TEXT,
        outputVar: TEXT,
    },
    // 3757-3781행
    v2CreateLorebook: {
        nameType: VALUE_VAR,
        name: TEXT,
        keyType: VALUE_VAR,
        key: TEXT,
        contentType: VALUE_VAR,
        content: TEXT,
        insertOrderType: VALUE_VAR,
        insertOrder: TEXT,
    },
    // 3782-3812행
    v2ModifyLorebookByIndex: {
        indexType: VALUE_VAR,
        index: TEXT,
        nameType: VALUE_VAR,
        name: TEXT,
        keyType: VALUE_VAR,
        key: TEXT,
        contentType: VALUE_VAR,
        content: TEXT,
        insertOrderType: VALUE_VAR,
        insertOrder: TEXT,
    },
    // 3813-3819행
    v2DeleteLorebookByIndex: {
        indexType: VALUE_VAR,
        index: TEXT,
    },
    // 3820-3827행
    v2SetLorebookAlwaysActive: {
        indexType: VALUE_VAR,
        index: TEXT,
        value: BOOL,
    },
    // 3828-3830행
    v2UpdateChatAt: {
        index: TEXT,
    },
    // 3831-3853행
    v2RegexTest: {
        valueType: VALUE_VAR,
        value: TEXT,
        regexType: VALUE_VAR,
        regex: TEXT,
        flagsType: VALUE_VAR,
        flags: TEXT,
        outputVar: TEXT,
    },
    // 3854-3856행
    v2GetReplaceGlobalNote: {
        outputVar: TEXT,
    },
    // 3857-3863행
    v2SetReplaceGlobalNote: {
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3864-3866행
    v2GetAuthorNote: {
        outputVar: TEXT,
    },
    // 3867-3873행
    v2SetAuthorNote: {
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3874-3876행
    v2MakeDictVar: {
        var: TEXT,
    },
    // 3877-3891행
    v2GetDictVar: {
        varType: VALUE_VAR,
        var: TEXT,
        keyType: VALUE_VAR,
        key: TEXT,
        outputVar: TEXT,
    },
    // 3892-3910행
    v2SetDictVar: {
        varType: VALUE_VAR,
        var: TEXT,
        keyType: VALUE_VAR,
        key: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 3911-3923행
    v2DeleteDictKey: {
        varType: VALUE_VAR,
        var: TEXT,
        keyType: VALUE_VAR,
        key: TEXT,
    },
    // 3924-3938행
    v2HasDictKey: {
        varType: VALUE_VAR,
        var: TEXT,
        keyType: VALUE_VAR,
        key: TEXT,
        outputVar: TEXT,
    },
    // 3939-3941행
    v2ClearDict: {
        var: TEXT,
    },
    // 3942-3950행
    v2GetDictSize: {
        varType: VALUE_VAR,
        var: TEXT,
        outputVar: TEXT,
    },
    // 3951-3959행
    v2GetDictKeys: {
        varType: VALUE_VAR,
        var: TEXT,
        outputVar: TEXT,
    },
    // 3960-3968행
    v2GetDictValues: {
        varType: VALUE_VAR,
        var: TEXT,
        outputVar: TEXT,
    },
    // 3969-3977행
    v2Calculate: {
        expressionType: VALUE_VAR,
        expression: TEXT,
        outputVar: TEXT,
    },
    // 3978-4010행
    v2ReplaceString: {
        sourceType: VALUE_VAR,
        source: TEXT,
        regexType: VALUE_VAR,
        regex: TEXT,
        resultType: VALUE_VAR,
        result: TEXT,
        replacementType: VALUE_VAR,
        replacement: TEXT,
        flagsType: VALUE_VAR,
        flags: TEXT,
        outputVar: TEXT,
    },
    // 4011-4013행
    v2Comment: {
        value: TEXT,
    },
    // 4014-4022행
    v2DeclareLocalVar: {
        var: TEXT,
        valueType: VALUE_VAR,
        value: TEXT,
    },
    // 4023-4025행: noConfig (고칠 칸 없음)
    v2Else: {},
    v2Loop: {},
    v2BreakLoop: {},
    v2SendAIprompt: {},
    v2StopTrigger: {},
    v2UpdateGUI: {},
    v2StopPromptSending: {},
    // Deprecated 인 v2GetLorebookCount 는 원본 편집 칸에 분기가 없어 noConfig 다.
    v2GetLorebookCount: {},
    // 구조용(편집기에서 열리지 않는다)
    v2Header: {},
    v2EndIndent: {},
}

export function isKnownEditorType(type: string): boolean {
    return Object.prototype.hasOwnProperty.call(EDITOR_FIELDS, type)
}

export function getEditorFieldSpec(type: string, field: string): EditorFieldSpec | undefined {
    if (!isKnownEditorType(type)) {
        return undefined
    }
    const table = EDITOR_FIELDS[type]
    return Object.prototype.hasOwnProperty.call(table, field) ? table[field] : undefined
}

export type EditorFieldValidation =
    | { readonly ok: true, readonly value: string | boolean }
    | { readonly ok: false, readonly reason: string }

// 브라우저가 보낸 (종류, 칸, 값)이 원본의 편집 칸과 맞는지 검사한다.
// 모르는 종류·칸, 종류가 다른 값(글/참거짓), 선택지 밖의 값을 거절한다.
export function validateEditorField(type: string, field: string, value: unknown): EditorFieldValidation {
    if (!isKnownEditorType(type)) {
        return { ok: false, reason: `알 수 없는 이펙트 종류: ${type}` }
    }
    const spec = getEditorFieldSpec(type, field)
    if (!spec) {
        return { ok: false, reason: `고칠 수 없는 칸: ${field}` }
    }
    if (spec.kind === 'boolean') {
        if (typeof value !== 'boolean') {
            return { ok: false, reason: `${field} 는 참/거짓이어야 한다` }
        }
        return { ok: true, value }
    }
    if (typeof value !== 'string') {
        return { ok: false, reason: `${field} 는 글이어야 한다` }
    }
    if (spec.options && !spec.options.includes(value)) {
        return { ok: false, reason: `${field} 의 값이 허용 목록에 없다: ${value}` }
    }
    return { ok: true, value }
}
