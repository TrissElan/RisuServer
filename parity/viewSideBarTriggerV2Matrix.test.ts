// 화면의 원본 교차 확인: 트리거 V2 목록(TriggerV2List)의 98개 효과 표.
//
// 이 파일은 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 를 읽어 만든 표를 담는다.
//   effectCategories        22-145행
//   makeDefaultEditType     584-1528행
//   편집 칸(효과 종류마다)   2995-4025행
// 표는 프로젝트의 effectCategories 에서 만들지 않는다(원본이 기준이다). 시험은 원본 소스를 다시 읽어 표와 견준다.
//
// 표의 각 줄: type, category, editorLines(원본 편집 칸 줄 범위), noConfig(편집 칸이 없어 'No Config' 만 나오는 종류),
//   triggerType/lowLevelAble/showDeprecated(그 효과를 고를 수 있게 하는 트리거 설정), default(원본 makeDefaultEditType 의 기본 객체),
//   fields(편집 칸의 이름표·위젯·bind 필드·select 선택지. Wave 4 가 이 정보로 편집 칸을 옮긴다).
//
// v2Else 와 v2EndIndent 는 effectCategories 에 없는 별도 시나리오다(아래 ELSE_SCENARIO·END_INDENT_SCENARIO).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { displayAllowList, requestAllowList } from '../src/engine/trigger/allowLists'

export interface EditorField {
    kind: 'label' | 'text' | 'textarea' | 'select' | 'check' | 'help'
    // label·help 의 언어 표 키
    key?: string
    // 위젯이 묶는 editTrigger 필드 이름
    bind?: string
    // select 의 선택지 값
    options?: string[]
    // TextAreaInput 의 highlight
    highlight?: boolean
}

export interface EffectEntry {
    type: string
    category: string
    // 원본 편집 칸의 줄 범위(1부터). noConfig 면 {:else} 줄 하나.
    editorLines: [number, number]
    noConfig: boolean
    triggerType: 'start' | 'output' | 'input' | 'manual' | 'display' | 'request'
    lowLevelAble: boolean
    showDeprecated: boolean
    default: Record<string, unknown>
    fields: EditorField[]
}

// 원본에서 뽑은 98개 효과의 표. 순서는 원본 effectCategories 의 분류·종류 순서 그대로다.
export const EFFECT_MATRIX: EffectEntry[] = [
    {
        type: 'v2GetDisplayState',
        category: 'Special',
        editorLines: [3634, 3636],
        noConfig: false,
        triggerType: 'display',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetDisplayState',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetDisplayState',
        category: 'Special',
        editorLines: [3637, 3643],
        noConfig: false,
        triggerType: 'display',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetDisplayState',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2GetRequestState',
        category: 'Special',
        editorLines: [3651, 3660],
        noConfig: false,
        triggerType: 'request',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetRequestState',
            outputVar: '',
            index: '',
            indexType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetRequestState',
        category: 'Special',
        editorLines: [3671, 3684],
        noConfig: false,
        triggerType: 'request',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetRequestState',
            value: '',
            valueType: 'value',
            index: '',
            indexType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2GetRequestStateRole',
        category: 'Special',
        editorLines: [3661, 3670],
        noConfig: false,
        triggerType: 'request',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetRequestStateRole',
            outputVar: '',
            index: '',
            indexType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetRequestStateRole',
        category: 'Special',
        editorLines: [3685, 3698],
        noConfig: false,
        triggerType: 'request',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetRequestStateRole',
            value: '',
            valueType: 'value',
            index: '',
            indexType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2GetRequestStateLength',
        category: 'Special',
        editorLines: [3699, 3701],
        noConfig: false,
        triggerType: 'request',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetRequestStateLength',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetVar',
        category: 'Control',
        editorLines: [2995, 3012],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetVar',
            operator: '=',
            var: '',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'varName' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'operator' },
            { kind: 'select', bind: 'operator', options: ['=', '+=', '-=', '*=', '/=', '%='] },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'value', highlight: true },
        ],
    },
    {
        type: 'v2DeclareLocalVar',
        category: 'Control',
        editorLines: [4014, 4022],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2DeclareLocalVar',
            var: '',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'varName' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2Calculate',
        category: 'Control',
        editorLines: [3969, 3977],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2Calculate',
            expression: '',
            expressionType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'expression' },
            { kind: 'help', key: 'v2Calculate' },
            { kind: 'select', bind: 'expressionType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'expression', highlight: true },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2IfAdvanced',
        category: 'Control',
        editorLines: [3013, 3064],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2IfAdvanced',
            indent: 0,
            condition: '=',
            targetType: 'value',
            target: '',
            sourceType: 'value',
            source: ''
        },
        fields: [
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
            { kind: 'label', key: 'condition' },
            { kind: 'select', bind: 'condition', options: ['=', '!=', '>', '<', '>=', '<=', '≒', '∋', '∈', '∌', '∉', '≡'] },
            { kind: 'select', bind: 'target', options: ['true', 'false', 'null'] },
            { kind: 'select', bind: 'targetType', options: ['value', 'var'] },
            { kind: 'text', bind: 'target' },
            { kind: 'label', key: 'addElse' },
            { kind: 'check' },
        ],
    },
    {
        type: 'v2LoopNTimes',
        category: 'Control',
        editorLines: [3188, 3194],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2LoopNTimes',
            indent: 0,
            value: '',
            valueType: 'value'
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2Loop',
        category: 'Control',
        editorLines: [4023, 4023],
        noConfig: true,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2Loop',
            indent: 0
        },
        fields: [],
    },
    {
        type: 'v2BreakLoop',
        category: 'Control',
        editorLines: [4023, 4023],
        noConfig: true,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2BreakLoop',
            indent: 0
        },
        fields: [],
    },
    {
        type: 'v2Command',
        category: 'Control',
        editorLines: [3140, 3147],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2Command',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'cmd' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2ConsoleLog',
        category: 'Control',
        editorLines: [3076, 3083],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2ConsoleLog',
            indent: 0,
            sourceType: 'value',
            source: ''
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
        ],
    },
    {
        type: 'v2RunTrigger',
        category: 'Control',
        editorLines: [3065, 3075],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2RunTrigger',
            indent: 0,
            target: ''
        },
        fields: [
            { kind: 'label', key: 'trigger' },
            { kind: 'select', bind: 'target' },
        ],
    },
    {
        type: 'v2StopTrigger',
        category: 'Control',
        editorLines: [4023, 4023],
        noConfig: true,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2StopTrigger',
            indent: 0
        },
        fields: [],
    },
    {
        type: 'v2Comment',
        category: 'Control',
        editorLines: [4011, 4013],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2Comment',
            value: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2CutChat',
        category: 'Chat',
        editorLines: [3126, 3139],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2CutChat',
            indent: 0,
            start: '0',
            end: '0',
            startType: 'value',
            endType: 'value'
        },
        fields: [
            { kind: 'label', key: 'start' },
            { kind: 'select', bind: 'startType', options: ['value', 'var'] },
            { kind: 'text', bind: 'start' },
            { kind: 'label', key: 'end' },
            { kind: 'select', bind: 'endType', options: ['value', 'var'] },
            { kind: 'text', bind: 'end' },
        ],
    },
    {
        type: 'v2ModifyChat',
        category: 'Chat',
        editorLines: [3175, 3187],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2ModifyChat',
            index: '',
            indexType: 'value',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'value', highlight: true },
        ],
    },
    {
        type: 'v2Impersonate',
        category: 'Chat',
        editorLines: [3162, 3174],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2Impersonate',
            role: 'user',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'role' },
            { kind: 'select', bind: 'role', options: ['user', 'char'] },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'value', highlight: true },
        ],
    },
    {
        type: 'v2GetLastMessage',
        category: 'Chat',
        editorLines: [3195, 3198],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetLastMessage',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetLastUserMessage',
        category: 'Chat',
        editorLines: [3598, 3600],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetLastUserMessage',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetLastCharMessage',
        category: 'Chat',
        editorLines: [3601, 3603],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetLastCharMessage',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetMessageAtIndex',
        category: 'Chat',
        editorLines: [3199, 3208],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetMessageAtIndex',
            index: '',
            indexType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetMessageCount',
        category: 'Chat',
        editorLines: [3209, 3212],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetMessageCount',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetFirstMessage',
        category: 'Chat',
        editorLines: [3604, 3606],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetFirstMessage',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2QuickSearchChat',
        category: 'Chat',
        editorLines: [3702, 3725],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2QuickSearchChat',
            value: '',
            valueType: 'value',
            indent: 0,
            condition: 'loose',
            depth: '3',
            depthType: 'value',
            outputVar: ''
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
            { kind: 'label', key: 'condition' },
            { kind: 'select', bind: 'condition', options: ['loose', 'strict', 'regex'] },
            { kind: 'label', key: 'depth' },
            { kind: 'select', bind: 'depthType', options: ['value', 'var'] },
            { kind: 'text', bind: 'depth' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SendAIprompt',
        category: 'Low Level',
        editorLines: [4023, 4023],
        noConfig: true,
        triggerType: 'start',
        lowLevelAble: true,
        showDeprecated: false,
        default: {
            type: 'v2SendAIprompt',
            indent: 0
        },
        fields: [],
    },
    {
        type: 'v2ImgGen',
        category: 'Low Level',
        editorLines: [3311, 3328],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: true,
        showDeprecated: false,
        default: {
            type: 'v2ImgGen',
            value: '',
            valueType: 'value',
            negValue: '',
            negValueType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'prompt' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'value', highlight: true },
            { kind: 'label', key: 'negPrompt' },
            { kind: 'select', bind: 'negValueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'negValue', highlight: true },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2CheckSimilarity',
        category: 'Low Level',
        editorLines: [3111, 3125],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: true,
        showDeprecated: false,
        default: {
            type: 'v2CheckSimilarity',
            source: '',
            sourceType: 'value',
            value: '',
            valueType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'source' },
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2RunLLM',
        category: 'Low Level',
        editorLines: [3092, 3110],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: true,
        showDeprecated: false,
        default: {
            type: 'v2RunLLM',
            value: '',
            valueType: 'value',
            outputVar: '',
            indent: 0,
            model: 'model',
            streaming: false
        },
        fields: [
            { kind: 'label', key: 'prompt' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'value', highlight: true },
            { kind: 'label', key: 'model' },
            { kind: 'select', bind: 'model', options: ['model', 'submodel'] },
            { kind: 'label', key: 'streaming' },
            { kind: 'check', bind: 'streaming' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2ShowAlert',
        category: 'Alert',
        editorLines: [3084, 3091],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2ShowAlert',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'alertContent' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2GetAlertInput',
        category: 'Alert',
        editorLines: [3607, 3616],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetAlertInput',
            outputVar: '',
            indent: 0,
            display: '',
            displayType: 'value'
        },
        fields: [
            { kind: 'label', key: 'alertContent' },
            { kind: 'select', bind: 'displayType', options: ['value', 'var'] },
            { kind: 'text', bind: 'display' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetAlertSelect',
        category: 'Alert',
        editorLines: [3617, 3633],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetAlertSelect',
            display: '',
            displayType: 'value',
            value: '',
            valueType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'alertContent' },
            { kind: 'select', bind: 'displayType', options: ['value', 'var'] },
            { kind: 'text', bind: 'display' },
            { kind: 'label', key: 'options' },
            { kind: 'help', key: 'v2GetAlertSelect' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetAllLorebooks',
        category: 'Lorebook V2',
        editorLines: [3736, 3738],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetAllLorebooks',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetLorebookByName',
        category: 'Lorebook V2',
        editorLines: [3739, 3747],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetLorebookByName',
            name: '',
            nameType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'name' },
            { kind: 'select', bind: 'nameType', options: ['value', 'var'] },
            { kind: 'text', bind: 'name' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetLorebookByIndex',
        category: 'Lorebook V2',
        editorLines: [3748, 3756],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetLorebookByIndex',
            index: '',
            indexType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2CreateLorebook',
        category: 'Lorebook V2',
        editorLines: [3757, 3781],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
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
        },
        fields: [
            { kind: 'label', key: 'name' },
            { kind: 'select', bind: 'nameType', options: ['value', 'var'] },
            { kind: 'text', bind: 'name' },
            { kind: 'label', key: 'activationKeys' },
            { kind: 'select', bind: 'keyType', options: ['value', 'var'] },
            { kind: 'text', bind: 'key' },
            { kind: 'label', key: 'prompt' },
            { kind: 'select', bind: 'contentType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'content' },
            { kind: 'label', key: 'insertOrder' },
            { kind: 'select', bind: 'insertOrderType', options: ['value', 'var'] },
            { kind: 'text', bind: 'insertOrder' },
        ],
    },
    {
        type: 'v2ModifyLorebookByIndex',
        category: 'Lorebook V2',
        editorLines: [3782, 3812],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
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
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'name' },
            { kind: 'select', bind: 'nameType', options: ['value', 'var'] },
            { kind: 'text', bind: 'name' },
            { kind: 'label', key: 'activationKeys' },
            { kind: 'select', bind: 'keyType', options: ['value', 'var'] },
            { kind: 'text', bind: 'key' },
            { kind: 'label', key: 'prompt' },
            { kind: 'select', bind: 'contentType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'content' },
            { kind: 'label', key: 'insertOrder' },
            { kind: 'select', bind: 'insertOrderType', options: ['value', 'var'] },
            { kind: 'text', bind: 'insertOrder' },
        ],
    },
    {
        type: 'v2DeleteLorebookByIndex',
        category: 'Lorebook V2',
        editorLines: [3813, 3819],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2DeleteLorebookByIndex',
            index: '',
            indexType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
        ],
    },
    {
        type: 'v2GetLorebookCountNew',
        category: 'Lorebook V2',
        editorLines: [3237, 3240],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetLorebookCountNew',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetLorebookAlwaysActive',
        category: 'Lorebook V2',
        editorLines: [3820, 3827],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetLorebookAlwaysActive',
            index: '',
            indexType: 'value',
            value: true,
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'alwaysActive' },
            { kind: 'check', bind: 'value' },
        ],
    },
    {
        type: 'v2RegexTest',
        category: 'String',
        editorLines: [3831, 3853],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2RegexTest',
            value: '',
            valueType: 'value',
            regex: '',
            regexType: 'value',
            flags: '',
            flagsType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'source' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
            { kind: 'label', key: 'regex' },
            { kind: 'select', bind: 'regexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'regex' },
            { kind: 'label', key: 'flags' },
            { kind: 'select', bind: 'flagsType', options: ['value', 'var'] },
            { kind: 'text', bind: 'flags' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'help', key: 'v2RegexTest' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2ExtractRegex',
        category: 'String',
        editorLines: [3425, 3454],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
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
        },
        fields: [
            { kind: 'label', key: 'source' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
            { kind: 'label', key: 'regex' },
            { kind: 'select', bind: 'regexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'regex' },
            { kind: 'label', key: 'resultFormat' },
            { kind: 'select', bind: 'resultType', options: ['value', 'var'] },
            { kind: 'text', bind: 'result' },
            { kind: 'label', key: 'flags' },
            { kind: 'select', bind: 'flagsType', options: ['value', 'var'] },
            { kind: 'text', bind: 'flags' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetCharAt',
        category: 'String',
        editorLines: [3284, 3300],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetCharAt',
            source: '',
            sourceType: 'value',
            index: '',
            indexType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'source' },
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetCharCount',
        category: 'String',
        editorLines: [3301, 3310],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetCharCount',
            source: '',
            sourceType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'source' },
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2ToLowerCase',
        category: 'String',
        editorLines: [3329, 3338],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2ToLowerCase',
            source: '',
            sourceType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'source' },
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2ToUpperCase',
        category: 'String',
        editorLines: [3339, 3348],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2ToUpperCase',
            source: '',
            sourceType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'source' },
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetCharAt',
        category: 'String',
        editorLines: [3349, 3370],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetCharAt',
            source: '',
            sourceType: 'value',
            index: '',
            indexType: 'value',
            value: '',
            valueType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'source' },
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SplitString',
        category: 'String',
        editorLines: [3371, 3387],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SplitString',
            source: '',
            sourceType: 'value',
            delimiter: '',
            delimiterType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'source' },
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
            { kind: 'label', key: 'delimiter' },
            { kind: 'select', bind: 'delimiterType', options: ['value', 'var', 'regex'] },
            { kind: 'text', bind: 'delimiter' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2ConcatString',
        category: 'String',
        editorLines: [3581, 3597],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2ConcatString',
            source1: '',
            source1Type: 'value',
            source2: '',
            source2Type: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'select', bind: 'source1Type', options: ['value', 'var'] },
            { kind: 'text', bind: 'source1' },
            { kind: 'select', bind: 'source2Type', options: ['value', 'var'] },
            { kind: 'text', bind: 'source2' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2ReplaceString',
        category: 'String',
        editorLines: [3978, 4010],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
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
        },
        fields: [
            { kind: 'label', key: 'source' },
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
            { kind: 'label', key: 'regex' },
            { kind: 'select', bind: 'regexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'regex' },
            { kind: 'label', key: 'resultFormat' },
            { kind: 'select', bind: 'resultType', options: ['value', 'var'] },
            { kind: 'text', bind: 'result' },
            { kind: 'label', key: 'replacement' },
            { kind: 'select', bind: 'replacementType', options: ['value', 'var'] },
            { kind: 'text', bind: 'replacement' },
            { kind: 'label', key: 'flags' },
            { kind: 'select', bind: 'flagsType', options: ['value', 'var'] },
            { kind: 'text', bind: 'flags' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetCharacterDesc',
        category: 'Data',
        editorLines: [3404, 3407],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetCharacterDesc',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetCharacterDesc',
        category: 'Data',
        editorLines: [3408, 3414],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetCharacterDesc',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'value', highlight: true },
        ],
    },
    {
        type: 'v2GetPersonaDesc',
        category: 'Data',
        editorLines: [3415, 3417],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetPersonaDesc',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetPersonaDesc',
        category: 'Data',
        editorLines: [3418, 3424],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetPersonaDesc',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'value', highlight: true },
        ],
    },
    {
        type: 'v2GetReplaceGlobalNote',
        category: 'Data',
        editorLines: [3854, 3856],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetReplaceGlobalNote',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetReplaceGlobalNote',
        category: 'Data',
        editorLines: [3857, 3863],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetReplaceGlobalNote',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'value', highlight: true },
        ],
    },
    {
        type: 'v2GetAuthorNote',
        category: 'Data',
        editorLines: [3864, 3866],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetAuthorNote',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetAuthorNote',
        category: 'Data',
        editorLines: [3867, 3873],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetAuthorNote',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'value', highlight: true },
        ],
    },
    {
        type: 'v2MakeArrayVar',
        category: 'Array',
        editorLines: [3455, 3458],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2MakeArrayVar',
            var: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
        ],
    },
    {
        type: 'v2GetArrayVarLength',
        category: 'Array',
        editorLines: [3459, 3464],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetArrayVarLength',
            var: '',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetArrayVar',
        category: 'Array',
        editorLines: [3465, 3476],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetArrayVar',
            var: '',
            index: '',
            indexType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetArrayVar',
        category: 'Array',
        editorLines: [3477, 3492],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetArrayVar',
            var: '',
            index: '',
            indexType: 'value',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2PushArrayVar',
        category: 'Array',
        editorLines: [3493, 3502],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2PushArrayVar',
            var: '',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2PopArrayVar',
        category: 'Array',
        editorLines: [3503, 3508],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2PopArrayVar',
            var: '',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2ShiftArrayVar',
        category: 'Array',
        editorLines: [3509, 3514],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2ShiftArrayVar',
            var: '',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2UnshiftArrayVar',
        category: 'Array',
        editorLines: [3515, 3524],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2UnshiftArrayVar',
            var: '',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2SpliceArrayVar',
        category: 'Array',
        editorLines: [3525, 3539],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SpliceArrayVar',
            var: '',
            start: '',
            startType: 'value',
            item: '',
            itemType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'start' },
            { kind: 'select', bind: 'startType', options: ['value', 'var'] },
            { kind: 'text', bind: 'start' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'itemType', options: ['value', 'var'] },
            { kind: 'text', bind: 'item' },
        ],
    },
    {
        type: 'v2SliceArrayVar',
        category: 'Array',
        editorLines: [3540, 3556],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SliceArrayVar',
            var: '',
            start: '',
            startType: 'value',
            end: '',
            endType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'start' },
            { kind: 'select', bind: 'startType', options: ['value', 'var'] },
            { kind: 'text', bind: 'start' },
            { kind: 'label', key: 'end' },
            { kind: 'select', bind: 'endType', options: ['value', 'var'] },
            { kind: 'text', bind: 'end' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetIndexOfValueInArrayVar',
        category: 'Array',
        editorLines: [3557, 3570],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetIndexOfValueInArrayVar',
            var: '',
            value: '',
            valueType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2RemoveIndexFromArrayVar',
        category: 'Array',
        editorLines: [3571, 3580],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2RemoveIndexFromArrayVar',
            var: '',
            index: '',
            indexType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
        ],
    },
    {
        type: 'v2JoinArrayVar',
        category: 'Array',
        editorLines: [3388, 3403],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2JoinArrayVar',
            var: '',
            varType: 'value',
            delimiter: '',
            delimiterType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'select', bind: 'varType', options: ['value', 'var'] },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'delimiter' },
            { kind: 'select', bind: 'delimiterType', options: ['value', 'var'] },
            { kind: 'text', bind: 'delimiter' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2MakeDictVar',
        category: 'Dictionary',
        editorLines: [3874, 3876],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2MakeDictVar',
            var: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
        ],
    },
    {
        type: 'v2GetDictVar',
        category: 'Dictionary',
        editorLines: [3877, 3891],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetDictVar',
            var: '',
            varType: 'value',
            key: '',
            keyType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'select', bind: 'varType', options: ['value', 'var'] },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'key' },
            { kind: 'select', bind: 'keyType', options: ['value', 'var'] },
            { kind: 'text', bind: 'key' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetDictVar',
        category: 'Dictionary',
        editorLines: [3892, 3910],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SetDictVar',
            var: '',
            varType: 'value',
            key: '',
            keyType: 'value',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'select', bind: 'varType', options: ['value', 'var'] },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'key' },
            { kind: 'select', bind: 'keyType', options: ['value', 'var'] },
            { kind: 'text', bind: 'key' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2DeleteDictKey',
        category: 'Dictionary',
        editorLines: [3911, 3923],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2DeleteDictKey',
            var: '',
            varType: 'value',
            key: '',
            keyType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'select', bind: 'varType', options: ['value', 'var'] },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'key' },
            { kind: 'select', bind: 'keyType', options: ['value', 'var'] },
            { kind: 'text', bind: 'key' },
        ],
    },
    {
        type: 'v2HasDictKey',
        category: 'Dictionary',
        editorLines: [3924, 3938],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2HasDictKey',
            var: '',
            varType: 'value',
            key: '',
            keyType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'select', bind: 'varType', options: ['value', 'var'] },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'key' },
            { kind: 'select', bind: 'keyType', options: ['value', 'var'] },
            { kind: 'text', bind: 'key' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2ClearDict',
        category: 'Dictionary',
        editorLines: [3939, 3941],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2ClearDict',
            var: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'text', bind: 'var' },
        ],
    },
    {
        type: 'v2GetDictSize',
        category: 'Dictionary',
        editorLines: [3942, 3950],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetDictSize',
            var: '',
            varType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'select', bind: 'varType', options: ['value', 'var'] },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetDictKeys',
        category: 'Dictionary',
        editorLines: [3951, 3959],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetDictKeys',
            var: '',
            varType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'select', bind: 'varType', options: ['value', 'var'] },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetDictValues',
        category: 'Dictionary',
        editorLines: [3960, 3968],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2GetDictValues',
            var: '',
            varType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'var' },
            { kind: 'select', bind: 'varType', options: ['value', 'var'] },
            { kind: 'text', bind: 'var' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2Random',
        category: 'Others',
        editorLines: [3268, 3283],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2Random',
            outputVar: '',
            min: '0',
            max: '100',
            minType: 'value',
            maxType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'min' },
            { kind: 'select', bind: 'minType', options: ['value', 'var'] },
            { kind: 'text', bind: 'min' },
            { kind: 'label', key: 'max' },
            { kind: 'select', bind: 'maxType', options: ['value', 'var'] },
            { kind: 'text', bind: 'max' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2UpdateGUI',
        category: 'Others',
        editorLines: [4023, 4023],
        noConfig: true,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2UpdateGUI',
            indent: 0
        },
        fields: [],
    },
    {
        type: 'v2SystemPrompt',
        category: 'Others',
        editorLines: [3148, 3161],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2SystemPrompt',
            location: 'start',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'location' },
            { kind: 'select', bind: 'location', options: ['start', 'historyend', 'promptend'] },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'textarea', bind: 'value', highlight: true },
        ],
    },
    {
        type: 'v2UpdateChatAt',
        category: 'Others',
        editorLines: [3828, 3830],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2UpdateChatAt',
            index: '0',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'text', bind: 'index' },
        ],
    },
    {
        type: 'v2Wait',
        category: 'Others',
        editorLines: [3644, 3650],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2Wait',
            value: '1',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2StopPromptSending',
        category: 'Others',
        editorLines: [4023, 4023],
        noConfig: true,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2StopPromptSending',
            indent: 0
        },
        fields: [],
    },
    {
        type: 'v2Tokenize',
        category: 'Others',
        editorLines: [3726, 3735],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: false,
        default: {
            type: 'v2Tokenize',
            value: '',
            valueType: 'value',
            indent: 0,
            outputVar: ''
        },
        fields: [
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2If',
        category: 'Deprecated',
        editorLines: [3013, 3064],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: true,
        default: {
            type: 'v2If',
            indent: 0,
            condition: '=',
            targetType: 'value',
            target: '',
            source: ''
        },
        fields: [
            { kind: 'select', bind: 'sourceType', options: ['value', 'var'] },
            { kind: 'text', bind: 'source' },
            { kind: 'label', key: 'condition' },
            { kind: 'select', bind: 'condition', options: ['=', '!=', '>', '<', '>=', '<=', '≒', '∋', '∈', '∌', '∉', '≡'] },
            { kind: 'select', bind: 'target', options: ['true', 'false', 'null'] },
            { kind: 'select', bind: 'targetType', options: ['value', 'var'] },
            { kind: 'text', bind: 'target' },
            { kind: 'label', key: 'addElse' },
            { kind: 'check' },
        ],
    },
    {
        type: 'v2ModifyLorebook',
        category: 'Deprecated',
        editorLines: [3213, 3226],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: true,
        default: {
            type: 'v2ModifyLorebook',
            target: '',
            targetType: 'value',
            value: '',
            valueType: 'value',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'target' },
            { kind: 'select', bind: 'targetType', options: ['value', 'var'] },
            { kind: 'text', bind: 'target' },
            { kind: 'label', key: 'value' },
            { kind: 'select', bind: 'valueType', options: ['value', 'var'] },
            { kind: 'text', bind: 'value' },
        ],
    },
    {
        type: 'v2GetLorebook',
        category: 'Deprecated',
        editorLines: [3227, 3236],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: true,
        default: {
            type: 'v2GetLorebook',
            target: '',
            targetType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'target' },
            { kind: 'select', bind: 'targetType', options: ['value', 'var'] },
            { kind: 'text', bind: 'target' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2GetLorebookCount',
        category: 'Deprecated',
        editorLines: [4023, 4023],
        noConfig: true,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: true,
        default: {
            type: 'v2GetLorebookCount',
            outputVar: '',
            indent: 0
        },
        fields: [],
    },
    {
        type: 'v2GetLorebookEntry',
        category: 'Deprecated',
        editorLines: [3241, 3250],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: true,
        default: {
            type: 'v2GetLorebookEntry',
            index: '',
            indexType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
    {
        type: 'v2SetLorebookActivation',
        category: 'Deprecated',
        editorLines: [3251, 3258],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: true,
        default: {
            type: 'v2SetLorebookActivation',
            index: '',
            indexType: 'value',
            value: true,
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'index' },
            { kind: 'select', bind: 'indexType', options: ['value', 'var'] },
            { kind: 'text', bind: 'index' },
            { kind: 'label', key: 'alwaysActive' },
            { kind: 'check', bind: 'value' },
        ],
    },
    {
        type: 'v2GetLorebookIndexViaName',
        category: 'Deprecated',
        editorLines: [3259, 3267],
        noConfig: false,
        triggerType: 'start',
        lowLevelAble: false,
        showDeprecated: true,
        default: {
            type: 'v2GetLorebookIndexViaName',
            name: '',
            nameType: 'value',
            outputVar: '',
            indent: 0
        },
        fields: [
            { kind: 'label', key: 'name' },
            { kind: 'select', bind: 'nameType', options: ['value', 'var'] },
            { kind: 'text', bind: 'name' },
            { kind: 'label', key: 'outputVar' },
            { kind: 'text', bind: 'outputVar' },
        ],
    },
]

// 원본 617-622행: v2Else 는 effectCategories 에 없지만 makeDefaultEditType 에 기본값이 있고, 편집 칸은 없다(No Config).
// Save(4027-4140)가 v2If/v2IfAdvanced 에 addElse 가 켜지면 v2Else 와 v2EndIndent 를 자동으로 넣는다.
export const ELSE_SCENARIO = {
    type: 'v2Else',
    default: { type: 'v2Else', indent: 0 },
    // v2Else 는 편집 칸이 없어 {:else} 줄(4023)에서 'No Config' 만 나온다.
    editorLines: [4023, 4023] as [number, number],
    noConfig: true,
}

// 원본 4032-4048, 4053-4069, 4101-4126행: 블록(v2If·v2IfAdvanced·v2Loop·v2LoopNTimes·v2Else)을 저장하면
// v2EndIndent 가 자동으로 따라 붙는다. endOfLoop 는 v2Loop·v2LoopNTimes 일 때만 true 다.
export const END_INDENT_SCENARIO = {
    type: 'v2EndIndent',
    // v2EndIndent 는 effectCategories 에도 makeDefaultEditType 에도 없다. Save 가 만드는 모양은 { type, indent, endOfLoop? } 이다.
    shape: { type: 'v2EndIndent', indent: 1, endOfLoop: false },
    // 블록 종류마다 Save 가 넣는 v2EndIndent 의 endOfLoop.
    endOfLoopByBlock: {
        v2If: false,
        v2IfAdvanced: false,
        v2Loop: true,
        v2LoopNTimes: true,
        v2Else: false,
    } as Record<string, boolean>,
}

// 원본 소스를 읽어 표와 견주는 데 쓴다.
const SOURCE_PATH = 'D:/project999/reference/src/lib/SideBars/Scripts/TriggerV2List.svelte'
const LINES = readFileSync(SOURCE_PATH, 'utf8').split(/\r?\n/)
const at = (i: number): string => LINES[i]

// 원본 22-145행: 분류 → 종류 목록.
function parseOriginalCategories(): Record<string, string[]> {
    const start = LINES.findIndex((l) => l.includes('const effectCategories = {'))
    let depth = 0
    let end = start
    for (let i = start; i < LINES.length; i++) {
        for (const ch of LINES[i]) {
            if (ch === '{') depth++
            else if (ch === '}') depth--
        }
        if (depth === 0) { end = i; break }
    }
    const text = LINES.slice(start, end + 1).join('\n').replace(/const effectCategories =/, 'return')
    return new Function(text)() as Record<string, string[]>
}

// 원본 584-1528행: 종류 → 기본 객체.
function parseOriginalDefaults(): Record<string, Record<string, unknown>> {
    const start = LINES.findIndex((l) => l.includes('const makeDefaultEditType = (type:string) => {'))
    const end = LINES.findIndex((l, i) => i > start && l.trim() === '}' && LINES[i - 1].trim() === '}')
    const out: Record<string, Record<string, unknown>> = {}
    for (let i = start; i < end; i++) {
        const m = at(i).match(/case '([^']+)':\s*\{?/)
        if (!m) continue
        const type = m[1]
        let j = i
        while (j < end && !at(j).includes('editTrigger = {')) j++
        if (j >= end) continue
        let depth = 0
        let objEnd = j
        for (let k = j; k < end; k++) {
            for (const ch of at(k)) {
                if (ch === '{') depth++
                else if (ch === '}') depth--
            }
            if (depth === 0) { objEnd = k; break }
        }
        const text = LINES.slice(j, objEnd + 1).join('\n').replace(/editTrigger =/, 'return')
        out[type] = new Function(text)() as Record<string, unknown>
    }
    return out
}

// 원본 2995-4025행: 편집 칸의 최상위 분기(들여쓰기 20칸)와 그 줄 범위. noConfig 는 {:else} 줄이다.
function parseOriginalBranches(): { byType: Map<string, [number, number]>, elseLine: number } {
    const start = LINES.findIndex((l) => l.includes("{#if editTrigger.type === 'v2SetVar'}"))
    const end = LINES.findIndex((l, i) => i > start && l.trim() === '{/if}' && LINES[i - 1].includes('noConfig'))
    const branches: { start: number, types: string[] }[] = []
    for (let i = start; i <= end; i++) {
        if (at(i).match(/^ */)![0].length !== 20) continue
        const m = at(i).match(/\{[:#](?:else )?if editTrigger\.type === '([^']+)'(?: \|\| editTrigger\.type === '([^']+)')?\}/)
        if (m) branches.push({ start: i, types: [m[1], m[2]].filter(Boolean) })
    }
    const elseLine = LINES.findIndex((l, i) => i > start && i < end && l.trim() === '{:else}' && l.match(/^ */)![0].length === 20)
    const byType = new Map<string, [number, number]>()
    for (let b = 0; b < branches.length; b++) {
        const branchEnd = (b + 1 < branches.length ? branches[b + 1].start : elseLine) - 1
        for (const t of branches[b].types) byType.set(t, [branches[b].start + 1, branchEnd + 1])
    }
    return { byType, elseLine: elseLine + 1 }
}

// 원본 565-583행: 지금 고른 트리거에서 이 효과를 쓸 수 있는지.
function originalCheckSupported(type: string, triggerType: string, lowLevelAble: boolean, categories: Record<string, string[]>): boolean {
    if (triggerType === 'display') return displayAllowList.includes(type)
    if (triggerType === 'request') return requestAllowList.includes(type)
    if (categories['Special'].includes(type)) return false
    if (lowLevelAble) return true
    return !categories['Low Level'].includes(type)
}

// 원본 편집 칸의 위젯 종류를 순서대로 뽑는다(OptionInput 안의 이름표는 칸의 이름표가 아니므로 뺀다).
function parseOriginalFieldKinds(range: [number, number]): string[] {
    const out: string[] = []
    let inSelect = 0
    for (let i = range[0] - 1; i <= range[1] - 1; i++) {
        const l = at(i)
        if (l.includes('<SelectInput')) inSelect++
        const hasLabel = (/\{language\.triggerInputLabels\.([A-Za-z0-9_]+)\}/.test(l) || /\{language\.([A-Za-z0-9_]+)\}/.test(l)) && inSelect === 0 && !l.includes('<OptionInput')
        if (hasLabel) out.push('label')
        if (l.includes('<TextInput')) out.push('text')
        if (l.includes('<TextAreaInput')) out.push('textarea')
        if (l.includes('<SelectInput')) out.push('select')
        if (l.includes('<CheckInput')) out.push('check')
        if (l.includes('<Help')) out.push('help')
        if (l.includes('</SelectInput>')) inSelect--
    }
    return out
}

describe('TriggerV2List 효과 표: 원본과 같다', () => {
    const categories = parseOriginalCategories()
    const defaults = parseOriginalDefaults()
    const branches = parseOriginalBranches()

    it('98개, 12개 분류, 중복 없음', () => {
        expect(EFFECT_MATRIX).toHaveLength(98)
        expect(Object.keys(categories)).toHaveLength(12)
        const types = EFFECT_MATRIX.map((e) => e.type)
        expect(new Set(types).size).toBe(types.length)
    })

    it('분류와 종류가 원본 effectCategories 와 같다', () => {
        const expected: { type: string, category: string }[] = []
        for (const [category, types] of Object.entries(categories)) {
            for (const type of types) expected.push({ type, category })
        }
        expect(EFFECT_MATRIX.map((e) => ({ type: e.type, category: e.category }))).toEqual(expected)
    })

    it('기본값이 원본 makeDefaultEditType 과 같다', () => {
        for (const entry of EFFECT_MATRIX) {
            expect(defaults[entry.type], `${entry.type} 의 원본 기본값이 없다`).toBeDefined()
            expect(entry.default, `${entry.type} 의 기본값`).toEqual(defaults[entry.type])
        }
    })

    it('편집 칸 줄 범위와 noConfig 가 원본과 같다', () => {
        for (const entry of EFFECT_MATRIX) {
            const range = branches.byType.get(entry.type)
            if (range) {
                expect(entry.noConfig, `${entry.type} 는 편집 칸이 있다`).toBe(false)
                expect(entry.editorLines, `${entry.type} 의 편집 칸 줄 범위`).toEqual(range)
            } else {
                expect(entry.noConfig, `${entry.type} 는 편집 칸이 없다`).toBe(true)
                expect(entry.editorLines, `${entry.type} 의 noConfig 줄`).toEqual([branches.elseLine, branches.elseLine])
            }
        }
    })

    it('noConfig 종류는 원본에 편집 칸이 없는 종류와 같다', () => {
        const expected = EFFECT_MATRIX.filter((e) => !branches.byType.has(e.type)).map((e) => e.type).sort()
        const actual = EFFECT_MATRIX.filter((e) => e.noConfig).map((e) => e.type).sort()
        expect(actual).toEqual(expected)
        // 원본에서 확인한 7종류(편집 칸이 없어 'No Config' 만 나온다).
        expect(actual).toEqual(['v2BreakLoop', 'v2GetLorebookCount', 'v2Loop', 'v2SendAIprompt', 'v2StopPromptSending', 'v2StopTrigger', 'v2UpdateGUI'])
    })

    it('편집 칸의 위젯 종류가 원본과 같다', () => {
        for (const entry of EFFECT_MATRIX) {
            if (entry.noConfig) {
                expect(entry.fields, `${entry.type} 는 편집 칸이 없다`).toEqual([])
                continue
            }
            const range = branches.byType.get(entry.type)!
            expect(entry.fields.map((f) => f.kind), `${entry.type} 의 위젯 종류`).toEqual(parseOriginalFieldKinds(range))
        }
    })

    it('모든 효과가 고른 설정에서 고를 수 있다', () => {
        for (const entry of EFFECT_MATRIX) {
            expect(
                originalCheckSupported(entry.type, entry.triggerType, entry.lowLevelAble, categories),
                `${entry.type} 를 triggerType=${entry.triggerType}, lowLevelAble=${entry.lowLevelAble} 로 고를 수 없다`,
            ).toBe(true)
        }
    })

    it('Special 은 display·request 로만 고를 수 있고, Low Level 은 lowLevelAble 이 필요하다', () => {
        for (const entry of EFFECT_MATRIX) {
            if (entry.category === 'Special') {
                expect(['display', 'request']).toContain(entry.triggerType)
            } else {
                expect(entry.triggerType).toBe('start')
            }
            if (entry.category === 'Low Level') {
                expect(entry.lowLevelAble).toBe(true)
            }
            if (entry.category === 'Deprecated') {
                expect(entry.showDeprecated).toBe(true)
            }
        }
    })

    it('v2Else 시나리오: 기본값이 원본과 같고 편집 칸이 없다', () => {
        expect(ELSE_SCENARIO.default).toEqual(defaults['v2Else'])
        expect(branches.byType.has('v2Else')).toBe(false)
        expect(ELSE_SCENARIO.noConfig).toBe(true)
    })

    it('v2EndIndent 시나리오: 블록마다 Save 가 넣는 endOfLoop 가 원본과 같다', () => {
        // 원본 4036, 4057: endOfLoop 는 v2Loop·v2LoopNTimes 일 때만 true.
        expect(END_INDENT_SCENARIO.endOfLoopByBlock).toEqual({
            v2If: false,
            v2IfAdvanced: false,
            v2Loop: true,
            v2LoopNTimes: true,
            v2Else: false,
        })
        // v2EndIndent 는 effectCategories·makeDefaultEditType 어디에도 없다.
        expect(EFFECT_MATRIX.some((e) => e.type === 'v2EndIndent')).toBe(false)
        expect(defaults['v2EndIndent']).toBeUndefined()
    })
})
