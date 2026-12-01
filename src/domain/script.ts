// 정규식 스크립트와 트리거 스크립트의 저장 형식.

// 원본: reference/src/ts/storage/database.svelte.ts:1321-1329
export interface customscript{
    comment: string;
    in:string
    out:string
    type:string
    flag?:string
    ableFlag?:boolean

}


// 원본: reference/src/ts/process/triggers.ts:20-26
export interface triggerscript{
    comment: string;
    type: 'start'|'manual'|'output'|'input'|'display'|'request'
    conditions: triggerCondition[]
    effect:triggerEffect[]
    lowLevelAccess?: boolean
}

// 원본: reference/src/ts/process/triggers.ts:28-28
export type triggerCondition = triggerConditionsVar|triggerConditionsExists|triggerConditionsChatIndex

// 원본: reference/src/ts/process/triggers.ts:30-30
export type triggerEffect = triggerEffectV1|triggerCode|triggerEffectV2
// 원본: reference/src/ts/process/triggers.ts:31-31
export type triggerEffectV1 = triggerEffectCutChat|triggerEffectModifyChat|triggerEffectImgGen|triggerEffectRegex|triggerEffectRunLLM|triggerEffectCheckSimilarity|triggerEffectSendAIprompt|triggerEffectShowAlert|triggerEffectSetvar|triggerEffectSystemPrompt|triggerEffectImpersonate|triggerEffectCommand|triggerEffectStop|triggerEffectRunTrigger|triggerEffectRunAxLLM
// 원본: reference/src/ts/process/triggers.ts:32-49
export type triggerEffectV2 =   triggerV2Header|triggerV2IfVar|triggerV2Else|triggerV2EndIndent|triggerV2SetVar|triggerV2Loop|triggerV2BreakLoop|
                                triggerV2RunTrigger|triggerV2ConsoleLog|triggerV2StopTrigger|triggerV2CutChat|triggerV2ModifyChat|triggerV2SystemPrompt|triggerV2Impersonate|
                                triggerV2Command|triggerV2SendAIprompt|triggerV2ImgGen|triggerV2CheckSimilarity|triggerV2RunLLM|triggerV2ShowAlert|triggerV2ExtractRegex|
                                triggerV2GetLastMessage|triggerV2GetMessageAtIndex|triggerV2GetMessageCount|
                                triggerV2ModifyLorebook|triggerV2GetLorebook|triggerV2GetLorebookCount|triggerV2GetLorebookEntry|
                                triggerV2SetLorebookActivation|triggerV2GetLorebookIndexViaName|triggerV2LoopNTimes|triggerV2Random|triggerV2GetCharAt|
                                triggerV2GetCharCount|triggerV2ToLowerCase|triggerV2ToUpperCase|triggerV2SetCharAt|triggerV2SplitString|triggerV2JoinArrayVar|triggerV2GetCharacterDesc|
                                triggerV2SetCharacterDesc|triggerV2GetPersonaDesc|triggerV2SetPersonaDesc|triggerV2MakeArrayVar|triggerV2GetArrayVarLength|triggerV2GetArrayVar|triggerV2SetArrayVar|
                                triggerV2PushArrayVar|triggerV2PopArrayVar|triggerV2ShiftArrayVar|triggerV2UnshiftArrayVar|triggerV2SpliceArrayVar|triggerV2GetFirstMessage|
                                triggerV2SliceArrayVar|triggerV2GetIndexOfValueInArrayVar|triggerV2RemoveIndexFromArrayVar|triggerV2ConcatString|triggerV2GetLastUserMessage|
                                triggerV2GetLastCharMessage|triggerV2GetAlertInput|triggerV2GetAlertSelect|triggerV2GetDisplayState|triggerV2SetDisplayState|triggerV2UpdateGUI|triggerV2UpdateChatAt|triggerV2Wait|
                                triggerV2GetRequestState|triggerV2SetRequestState|triggerV2GetRequestStateRole|triggerV2SetRequestStateRole|triggerV2GetRequestStateLength|triggerV2IfAdvanced|
                                triggerV2QuickSearchChat|triggerV2StopPromptSending|triggerV2Tokenize|triggerV2GetAllLorebooks|triggerV2GetLorebookByName|triggerV2GetLorebookByIndex|
                                triggerV2CreateLorebook|triggerV2ModifyLorebookByIndex|triggerV2DeleteLorebookByIndex|triggerV2GetLorebookCountNew|triggerV2SetLorebookAlwaysActive|
                                triggerV2RegexTest|triggerV2GetReplaceGlobalNote|triggerV2SetReplaceGlobalNote|
                                triggerV2GetAuthorNote|triggerV2SetAuthorNote|triggerV2MakeDictVar|triggerV2GetDictVar|triggerV2SetDictVar|triggerV2DeleteDictKey|
                                triggerV2HasDictKey|triggerV2ClearDict|triggerV2GetDictSize|triggerV2GetDictKeys|triggerV2GetDictValues|triggerV2Calculate|triggerV2ReplaceString|triggerV2Comment|
                                triggerV2DeclareLocalVar

// 원본: reference/src/ts/process/triggers.ts:51-56
export type triggerConditionsVar = {
    type:'var'|'value'
    var:string
    value:string
    operator:'='|'!='|'>'|'<'|'>='|'<='|'null'|'true'
}

// 원본: reference/src/ts/process/triggers.ts:58-61
export type triggerCode = {
    type: 'triggercode'|'triggerlua',
    code: string
}

// 원본: reference/src/ts/process/triggers.ts:63-67
export type triggerConditionsChatIndex = {
    type:'chatindex'
    value:string
    operator:'='|'!='|'>'|'<'|'>='|'<='|'null'|'true'
}

// 원본: reference/src/ts/process/triggers.ts:69-74
export type triggerConditionsExists ={
    type: 'exists'
    value:string
    type2: 'strict'|'loose'|'regex',
    depth: number
}

// 원본: reference/src/ts/process/triggers.ts:76-81
export interface triggerEffectSetvar{
    type: 'setvar',
    operator: '='|'+='|'-='|'*='|'/='
    var:string
    value:string
}

// 원본: reference/src/ts/process/triggers.ts:83-87
export interface triggerEffectCutChat{
    type: 'cutchat',
    start: string,
    end: string
}

// 원본: reference/src/ts/process/triggers.ts:89-93
export interface triggerEffectModifyChat{
    type: 'modifychat',
    index: string,
    value: string
}

// 원본: reference/src/ts/process/triggers.ts:95-99
export interface triggerEffectSystemPrompt{
    type: 'systemprompt',
    location: 'start'|'historyend'|'promptend',
    value:string
}

// 원본: reference/src/ts/process/triggers.ts:101-105
export interface triggerEffectImpersonate{
    type: 'impersonate'
    role: 'user'|'char',
    value:string
}



// 원본: reference/src/ts/process/triggers.ts:109-112
export interface triggerEffectCommand{
    type: 'command',
    value: string
}

// 원본: reference/src/ts/process/triggers.ts:114-121
export interface triggerEffectRegex{
    type: 'extractRegex',
    value: string
    regex: string
    flags: string
    result: string
    inputVar: string
}

// 원본: reference/src/ts/process/triggers.ts:123-128
export interface triggerEffectShowAlert{
    type: 'showAlert',
    alertType: string
    value: string
    inputVar: string
}

// 원본: reference/src/ts/process/triggers.ts:130-133
export interface triggerEffectRunTrigger{
    type: 'runtrigger',
    value: string
}

// 원본: reference/src/ts/process/triggers.ts:135-137
export interface triggerEffectStop{
    type: 'stop'
}

// 원본: reference/src/ts/process/triggers.ts:139-141
export interface triggerEffectSendAIprompt{
    type: 'sendAIprompt'
}

// 원본: reference/src/ts/process/triggers.ts:143-148
export interface triggerEffectImgGen{
    type: 'runImgGen',
    value: string,
    negValue: string,
    inputVar: string
}


// 원본: reference/src/ts/process/triggers.ts:151-156
export interface triggerEffectCheckSimilarity{
    type: 'checkSimilarity',
    source: string,
    value: string,
    inputVar: string
}

// 원본: reference/src/ts/process/triggers.ts:158-162
export interface triggerEffectRunLLM{
    type: 'runLLM',
    value: string,
    inputVar: string
}

// 원본: reference/src/ts/process/triggers.ts:164-168
export interface triggerEffectRunAxLLM{
    type: 'runAxLLM',
    value: string,
    inputVar: string
}



// 원본: reference/src/ts/process/triggers.ts:176-180
export type triggerV2Header = {
    type: 'v2Header',
    code?: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:182-189
export type triggerV2IfVar = {
    type: 'v2If',
    condition: '='|'!='|'>'|'<'|'>='|'<=',
    targetType: 'var'|'value',
    target: string,
    source: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:191-194
export type triggerV2Else = {
    type: 'v2Else'
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:196-200
export type triggerV2EndIndent = {
    type: 'v2EndIndent',
    endOfLoop?: boolean,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:202-209
export type triggerV2SetVar = {
    type: 'v2SetVar',
    operator: '='|'+='|'-='|'*='|'/='|'%=',
    var: string,
    valueType: 'var'|'value',
    value: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:211-214
export type triggerV2Loop = {
    type: 'v2Loop',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:216-221
export type triggerV2LoopNTimes = {
    type: 'v2LoopNTimes',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:223-226
export type triggerV2BreakLoop = {
    type: 'v2BreakLoop',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:228-232
export type triggerV2RunTrigger = {
    type: 'v2RunTrigger',
    target: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:234-239
export type triggerV2ConsoleLog = {
    type: 'v2ConsoleLog',
    sourceType: 'var'|'value',
    source: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:241-244
export type triggerV2StopTrigger = {
    type: 'v2StopTrigger',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:246-253
export type triggerV2CutChat = {
    type: 'v2CutChat',
    start: string,
    startType: 'var'|'value',
    end: string,
    endType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:255-262
export type triggerV2ModifyChat = {
    type: 'v2ModifyChat',
    index: string,
    indexType: 'var'|'value',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:264-270
export type triggerV2SystemPrompt = {
    type: 'v2SystemPrompt',
    location: 'start'|'historyend'|'promptend',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:272-278
export type triggerV2Impersonate = {
    type: 'v2Impersonate',
    role: 'user'|'char',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:280-285
export type triggerV2Command = {
    type: 'v2Command',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:287-290
export type triggerV2SendAIprompt = {
    type: 'v2SendAIprompt',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:292-300
export type triggerV2ImgGen = {
    type: 'v2ImgGen',
    value: string,
    valueType: 'var'|'value',
    negValue: string,
    negValueType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:302-310
export type triggerV2CheckSimilarity = {
    type: 'v2CheckSimilarity',
    source: string,
    sourceType: 'var'|'value',
    value: string,
    valueType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:312-320
export type triggerV2RunLLM = {
    type: 'v2RunLLM',
    value: string,
    valueType: 'var'|'value',
    model: 'model'|'submodel',
    streaming?: boolean,
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:322-327
export type triggerV2ShowAlert = {
    type: 'v2ShowAlert',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:329-341
export type triggerV2ExtractRegex = {
    type: 'v2ExtractRegex',
    value: string,
    valueType: 'var'|'value',
    regex: string,
    regexType: 'var'|'value',
    flags: string,
    flagsType: 'var'|'value',
    result: string,
    resultType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:343-347
export type triggerV2GetLastMessage = {
    type: 'v2GetLastMessage',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:349-355
export type triggerV2GetMessageAtIndex = {
    type: 'v2GetMessageAtIndex',
    index: string,
    indexType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:357-361
export type triggerV2GetMessageCount = {
    type: 'v2GetMessageCount',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:363-370
export type triggerV2ModifyLorebook = {
    type: 'v2ModifyLorebook',
    target: string,
    targetType: 'var'|'value',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:372-378
export type triggerV2GetLorebook = {
    type: 'v2GetLorebook',
    target: string,
    targetType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:380-384
export type triggerV2GetLorebookCount = {
    type: 'v2GetLorebookCount',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:386-392
export type triggerV2GetLorebookEntry = {
    type: 'v2GetLorebookEntry',
    index: string,
    indexType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:394-400
export type triggerV2SetLorebookActivation = {
    type: 'v2SetLorebookActivation',
    index: string,
    indexType: 'var'|'value',
    value: boolean,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:402-408
export type triggerV2GetLorebookIndexViaName = {
    type: 'v2GetLorebookIndexViaName',
    name: string,
    nameType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:410-418
export type triggerV2Random = {
    type: 'v2Random',
    min: string,
    minType: 'var'|'value',
    max: string,
    maxType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:420-428
export type triggerV2GetCharAt = {
    type: 'v2GetCharAt',
    source: string,
    sourceType: 'var'|'value',
    index: string,
    indexType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:430-436
export type triggerV2GetCharCount = {
    type: 'v2GetCharCount',
    source: string,
    sourceType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:438-444
export type triggerV2ToLowerCase = {
    type: 'v2ToLowerCase',
    source: string,
    sourceType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:446-452
export type triggerV2ToUpperCase = {
    type: 'v2ToUpperCase',
    source: string,
    sourceType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:454-464
export type triggerV2SetCharAt = {
    type: 'v2SetCharAt',
    source: string,
    sourceType: 'var'|'value',
    index: string,
    indexType: 'var'|'value',
    value: string,
    valueType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:466-474
export type triggerV2SplitString = {
    type: 'v2SplitString',
    source: string,
    sourceType: 'var'|'value',
    delimiter: string,
    delimiterType: 'var'|'value'|'regex',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:476-484
export type triggerV2JoinArrayVar = {
    type: 'v2JoinArrayVar',
    var: string,
    varType: 'var'|'value',
    delimiter: string,
    delimiterType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:486-490
export type triggerV2GetCharacterDesc = {
    type: 'v2GetCharacterDesc',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:492-497
export type triggerV2SetCharacterDesc = {
    type: 'v2SetCharacterDesc',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:499-503
export type triggerV2GetPersonaDesc = {
    type: 'v2GetPersonaDesc',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:505-510
export type triggerV2SetPersonaDesc = {
    type: 'v2SetPersonaDesc',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:512-516
export type triggerV2MakeArrayVar = {
    type: 'v2MakeArrayVar',
    var: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:518-523
export type triggerV2GetArrayVarLength = {
    type: 'v2GetArrayVarLength',
    var: string,
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:525-532
export type triggerV2GetArrayVar = {
    type: 'v2GetArrayVar',
    var: string,
    index: string,
    indexType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:534-542
export type triggerV2SetArrayVar = {
    type: 'v2SetArrayVar',
    var: string,
    index: string,
    indexType: 'var'|'value',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:544-550
export type triggerV2PushArrayVar = {
    type: 'v2PushArrayVar',
    var: string,
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:552-557
export type triggerV2PopArrayVar = {
    type: 'v2PopArrayVar',
    var: string,
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:559-564
export type triggerV2ShiftArrayVar = {
    type: 'v2ShiftArrayVar',
    var: string,
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:566-572
export type triggerV2UnshiftArrayVar = {
    type: 'v2UnshiftArrayVar',
    var: string,
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:574-582
export type triggerV2SpliceArrayVar = {
    type: 'v2SpliceArrayVar',
    var: string,
    start: string,
    startType: 'var'|'value',
    item: string,
    itemType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:584-593
export type triggerV2SliceArrayVar = {
    type: 'v2SliceArrayVar',
    var: string,
    start: string,
    startType: 'var'|'value',
    end: string,
    endType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:595-602
export type triggerV2GetIndexOfValueInArrayVar = {
    type: 'v2GetIndexOfValueInArrayVar',
    var: string,
    value: string,
    valueType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:604-610
export type triggerV2RemoveIndexFromArrayVar = {
    type: 'v2RemoveIndexFromArrayVar',
    var: string,
    index: string,
    indexType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:612-620
export type triggerV2ConcatString = {
    type: 'v2ConcatString',
    source1: string,
    source1Type: 'var'|'value',
    source2: string,
    source2Type: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:622-626
export type triggerV2GetLastUserMessage = {
    type: 'v2GetLastUserMessage',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:628-632
export type triggerV2GetLastCharMessage = {
    type: 'v2GetLastCharMessage',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:634-638
export type triggerV2GetFirstMessage = {
    type: 'v2GetFirstMessage',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:640-646
export type triggerV2GetAlertInput = {
    type: 'v2GetAlertInput',
    display: string,
    displayType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:648-652
export type triggerV2GetDisplayState = {
    type: 'v2GetDisplayState',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:654-659
export type triggerV2SetDisplayState = {
    type: 'v2SetDisplayState',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:661-667
export type triggerV2GetRequestState = {
    type: 'v2GetRequestState',
    outputVar: string,
    index: string,
    indexType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:669-675
export type triggerV2GetRequestStateRole = {
    type: 'v2GetRequestStateRole',
    outputVar: string,
    index: string,
    indexType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:677-684
export type triggerV2SetRequestState = {
    type: 'v2SetRequestState',
    value: string,
    valueType: 'var'|'value',
    index: string,
    indexType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:686-693
export type triggerV2SetRequestStateRole = {
    type: 'v2SetRequestStateRole',
    value: string,
    valueType: 'var'|'value',
    index: string,
    indexType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:695-699
export type triggerV2GetRequestStateLength = {
    type: 'v2GetRequestStateLength',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:701-704
export type triggerV2UpdateGUI = {
    type: 'v2UpdateGUI',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:706-710
export type triggerV2UpdateChatAt = {
    type: 'v2UpdateChatAt',
    index: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:712-717
export type triggerV2Wait = {
    type: 'v2Wait',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:719-727
export type triggerV2IfAdvanced = {
    type: 'v2IfAdvanced',
    condition: '='|'!='|'>'|'<'|'>='|'<='|'≒'|'∋'|'∈'|'∌'|'∉'|'≡'
    targetType: 'var'|'value',
    target: string,
    sourceType: 'var'|'value',
    source: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:729-738
export type triggerV2QuickSearchChat = {
    type: 'v2QuickSearchChat',
    value: string,
    valueType: 'var'|'value',
    condition: 'loose'|'strict'|'regex',
    depth: string,
    depthType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:740-743
export type triggerV2StopPromptSending = {
    type: 'v2StopPromptSending',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:745-751
export type triggerV2Tokenize = {
    type: 'v2Tokenize',
    indent: number,
    value: string
    valueType: "var"|"value"
    outputVar:string
}

// 원본: reference/src/ts/process/triggers.ts:753-757
export type triggerV2GetAllLorebooks = {
    type: 'v2GetAllLorebooks',
    outputVar: string,
    indent: number
}
// 원본: reference/src/ts/process/triggers.ts:758-768
export type triggerV2RegexTest = {
    type: 'v2RegexTest',
    value: string,
    valueType: 'var'|'value',
    regex: string,
    regexType: 'var'|'value',
    flags: string,
    flagsType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:770-776
export type triggerV2GetLorebookByName = {
    type: 'v2GetLorebookByName',
    name: string,
    nameType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:778-784
export type triggerV2GetLorebookByIndex = {
    type: 'v2GetLorebookByIndex',
    index: string,
    indexType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:786-797
export type triggerV2CreateLorebook = {
    type: 'v2CreateLorebook',
    name: string,
    nameType: 'var'|'value',
    key: string,
    keyType: 'var'|'value',
    content: string,
    contentType: 'var'|'value',
    insertOrder: string,
    insertOrderType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:799-812
export type triggerV2ModifyLorebookByIndex = {
    type: 'v2ModifyLorebookByIndex',
    index: string,
    indexType: 'var'|'value',
    name: string,
    nameType: 'var'|'value',
    key: string,
    keyType: 'var'|'value',
    content: string,
    contentType: 'var'|'value',
    insertOrder: string,
    insertOrderType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:814-819
export type triggerV2DeleteLorebookByIndex = {
    type: 'v2DeleteLorebookByIndex',
    index: string,
    indexType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:821-825
export type triggerV2GetLorebookCountNew = {
    type: 'v2GetLorebookCountNew',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:827-833
export type triggerV2SetLorebookAlwaysActive = {
    type: 'v2SetLorebookAlwaysActive',
    index: string,
    indexType: 'var'|'value',
    value: boolean,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:835-843
export type triggerV2GetAlertSelect = {
    type: 'v2GetAlertSelect',
    display: string,
    displayType: 'var'|'value',
    value: string,
    valueType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:845-849
export type triggerV2GetReplaceGlobalNote = {
    type: 'v2GetReplaceGlobalNote',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:851-856
export type triggerV2SetReplaceGlobalNote = {
    type: 'v2SetReplaceGlobalNote',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:858-862
export type triggerV2GetAuthorNote = {
    type: 'v2GetAuthorNote',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:864-869
export type triggerV2SetAuthorNote = {
    type: 'v2SetAuthorNote',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:871-875
export type triggerV2MakeDictVar = {
    type: 'v2MakeDictVar',
    var: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:877-885
export type triggerV2GetDictVar = {
    type: 'v2GetDictVar',
    var: string,
    varType: 'var'|'value',
    key: string,
    keyType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:887-896
export type triggerV2SetDictVar = {
    type: 'v2SetDictVar',
    var: string,
    varType: 'var'|'value',
    key: string,
    keyType: 'var'|'value',
    value: string,
    valueType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:898-905
export type triggerV2DeleteDictKey = {
    type: 'v2DeleteDictKey',
    var: string,
    varType: 'var'|'value',
    key: string,
    keyType: 'var'|'value',
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:907-915
export type triggerV2HasDictKey = {
    type: 'v2HasDictKey',
    var: string,
    varType: 'var'|'value',
    key: string,
    keyType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:917-921
export type triggerV2ClearDict = {
    type: 'v2ClearDict',
    var: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:923-929
export type triggerV2GetDictSize = {
    type: 'v2GetDictSize',
    var: string,
    varType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:931-937
export type triggerV2GetDictKeys = {
    type: 'v2GetDictKeys',
    var: string,
    varType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:939-945
export type triggerV2GetDictValues = {
    type: 'v2GetDictValues',
    var: string,
    varType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:947-953
export type triggerV2Calculate = {
    type: 'v2Calculate',
    expression: string,
    expressionType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:955-969
export type triggerV2ReplaceString = {
    type: 'v2ReplaceString',
    source: string,
    sourceType: 'var'|'value',
    regex: string,
    regexType: 'var'|'value',
    result: string,
    resultType: 'var'|'value',
    replacement: string,
    replacementType: 'var'|'value',
    flags: string,
    flagsType: 'var'|'value',
    outputVar: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:971-975
export type triggerV2Comment = {
    type: 'v2Comment',
    value: string,
    indent: number
}

// 원본: reference/src/ts/process/triggers.ts:977-983
export type triggerV2DeclareLocalVar = {
    type: 'v2DeclareLocalVar',
    var: string,
    value: string,
    valueType: 'var'|'value',
    indent: number
}
