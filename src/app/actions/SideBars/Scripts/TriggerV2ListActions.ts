// 트리거 V2 목록(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte)의 스크립트 쪽 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   트리거 단추 onclick (2572-2574행: handleTriggerClick)                                  → handleTriggerClick
//   올리기 단추 onclick (2636-2640행: importTriggers)                                      → importTriggers
//   이펙트 지우기 (2406-2412, 4143-4151행: deleteEffect)                                   → deleteEffect
//   이펙트 복사 (2398-2404행: copyEffect)                                                  → copyEffect
//   이펙트 붙여넣기 (2415-2421행: pasteEffect)                                             → pasteEffect
//   트리거 복사 (2424-2430행: copyTrigger)                                                 → copyTrigger
//   트리거 붙여넣기 (2432-2438행: pasteTrigger)                                            → pasteTrigger
//   트리거 지우기 (2440-2446행: deleteTrigger)                                             → deleteTrigger
//   트리거 놓기 (2494-2499, 2566-2571, 2598-2603행: handleTriggerDrop)                     → handleTriggerDrop
//   이펙트 놓기 (2792-2797, 2873-2878행: handleEffectDrop)                                 → handleEffectDrop
//   창 keydown (2275행: handleKeydown)                                                     → handleKeydown
//   contextmenu (2575-2578, 2813행: handleContextMenu)                                     → handleContextMenu
//   $effect 341-350행(value 가 비면 기본 트리거)                                            → ensureDefaultTrigger
//   컨텍스트 메뉴 Edit (2363-2394행: editEffect)                                            → editEffect
//   분류 목록의 이펙트 종류 (2953-2961행: selectEffectType)                                 → selectEffectType
//   편집기의 뒤로 (2982-2989행: backFromEditor)                                             → backFromEditor
//   편집 칸 bind:value (2995-4025행)                                                        → setEditField
//   조건 SelectInput onchange (3025-3032행: ≡ 정규화)                                       → setIfCondition
//   addElse CheckInput (3064행)                                                             → setAddElse
//   Save (4027-4140행)                                                                      → saveEffect
//   Delete (4142-4152행)                                                                    → deleteEditedEffect
//   내보내기 (2618-2633행: exportTriggers)                                                  → exportTriggers
//
// 원본의 value 는 부모(TriggerList)가 bind:value 로 묶은 DB 의 트리거 배열이다. 서버판은 요소의 동작 인자에
// 이 배열이 DB 어디에 있는지(locator)를 싣고, 동작이 DB 에서 그 배열을 찾아 고친 뒤 DB 바뀜을 알린다.
// locator 는 캐릭터의 triggerscript({kind:'character', charIndex}) 또는 모듈의 trigger({kind:'module', moduleId})이다.
//
// 원본의 지역 상태(selectedIndex, clipboard 등)는 세션의 지역 상태에 목록 식별자별로 담는다(TriggerV2List/state.ts).
// 브라우저가 보낸 값(목록 번호, 인덱스, 키, 끌기 종류)은 서버에서 검사한다.
//
// 끌기 상태(끌기 시작·끝, 위에 지나감, 밖으로 벗어남, 놓기)는 동작이다. 위·아래 절반으로 정한 놓을 자리는 세션 상태(dragOverIndex 등)에 둔다.
// 놓기 동작은 항목 위에서 targetIndex 가 null 이면 그 상태 값을, 줄에서는 화면이 준 번호를 쓴다.
// dataTransfer 값 쓰기(drag-set-data), dropEffect(drop-effect), 끌기 그림, 끌기 중 자동 스크롤, 안내선 측정은 브라우저 일이며
// 화면 쪽 규약 수단으로 옮긴다. 끌기 그림·자동 스크롤·안내선 측정은 아직 옮기지 않았다(보고의 '남은 것' 참고).
import type { Database } from '../../../../domain/database'
import type { triggerscript } from '../../../../domain/script'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import type { SettingEnv } from '../../../setting/env'
import { isRecord, parseBoolean, parseInputMeasures, parseMeasures, parseNone, parseText, requireMeasure, requireWindowMeasure } from '../../core/args'
import type { MeasureTable } from '../../core/args'
import {
    TRIGGER_V2_LIST,
    close,
    copyEffect,
    copyTrigger,
    deleteEffect,
    deleteTrigger,
    ensureDefaultTrigger,
    handleContextMenu,
    handleKeydown,
    handleTriggerClick,
    importTriggers,
    isEffectDrag,
    isTriggerDrag,
    moveEffect,
    moveTrigger,
    parseImportedTriggers,
    pasteEffect,
    pasteTrigger,
    resolveTriggerV2List,
    syncSelection,
    triggerV2ListDbField,
    triggerV2ListLocalState,
} from './TriggerV2List/state'
import type { ContextMenuInput, KeyInput, TriggerV2ListLocator } from './TriggerV2List/state'
import { captureScroll, computeGuideLines, effectDragOverIndex, isOutsideRect, triggerDragOverIndex } from './TriggerV2List/dragScroll'
import { getAvailableCategories, getFilteredTriggers } from './TriggerV2List/defaultEditType'
import {
    backFromEditor,
    buildTriggersExport,
    deleteEditedEffect,
    editEffect,
    isSelectableEffectType,
    saveEditedEffect,
    selectEffectType,
    setAddElse,
} from './TriggerV2List/editor'
import { getEditorFieldSpec, isKnownEditorType, validateEditorField } from './TriggerV2List/editorFields'
import {
    addTrigger,
    applySelectedCategoryFallback,
    backFromCategories,
    dismissContextMenu,
    handleAddEffectClick,
    handleEffectClick,
    handleOverlayClick,
    handleOverlayContextMenu,
    openTriggerV2List,
    selectCategory,
    selectEffectArea,
    setComment,
    setShowDeprecatedTriggerV2,
    setTriggerType,
} from './TriggerV2List/navigation'

export { TRIGGER_V2_LIST }

export const TRIGGER_V2_LIST_ACTION = {
    handleTriggerClick: `${TRIGGER_V2_LIST}#handleTriggerClick`,
    importTriggers: `${TRIGGER_V2_LIST}#importTriggers`,
    deleteEffect: `${TRIGGER_V2_LIST}#deleteEffect`,
    copyEffect: `${TRIGGER_V2_LIST}#copyEffect`,
    pasteEffect: `${TRIGGER_V2_LIST}#pasteEffect`,
    copyTrigger: `${TRIGGER_V2_LIST}#copyTrigger`,
    pasteTrigger: `${TRIGGER_V2_LIST}#pasteTrigger`,
    deleteTrigger: `${TRIGGER_V2_LIST}#deleteTrigger`,
    handleTriggerDrop: `${TRIGGER_V2_LIST}#handleTriggerDrop`,
    handleEffectDrop: `${TRIGGER_V2_LIST}#handleEffectDrop`,
    handleKeydown: `${TRIGGER_V2_LIST}#handleKeydown`,
    handleContextMenu: `${TRIGGER_V2_LIST}#handleContextMenu`,
    ensureDefaultTrigger: `${TRIGGER_V2_LIST}#ensureDefaultTrigger`,
    syncSelection: `${TRIGGER_V2_LIST}#syncSelection`,

    // 아래는 뒤 Wave(2~5)에서 등록할 동작 이름이다. 화면이 참조할 수 있도록 이름만 정해 둔다.
    // 아직 등록하지 않았으므로 부르면 서버가 모르는 동작으로 거절한다(빈 함수를 두지 않는다).
    open: `${TRIGGER_V2_LIST}#open`,
    handleOverlayClick: `${TRIGGER_V2_LIST}#handleOverlayClick`,
    handleOverlayContextMenu: `${TRIGGER_V2_LIST}#handleOverlayContextMenu`,
    handleGlobalClick: `${TRIGGER_V2_LIST}#handleGlobalClick`,
    dismissContextMenu: `${TRIGGER_V2_LIST}#dismissContextMenu`,
    editEffect: `${TRIGGER_V2_LIST}#editEffect`,
    close: `${TRIGGER_V2_LIST}#close`,
    selectEffectArea: `${TRIGGER_V2_LIST}#selectEffectArea`,
    handleAddEffectClick: `${TRIGGER_V2_LIST}#handleAddEffectClick`,
    backFromCategories: `${TRIGGER_V2_LIST}#backFromCategories`,
    backFromEditor: `${TRIGGER_V2_LIST}#backFromEditor`,
    handleEffectClick: `${TRIGGER_V2_LIST}#handleEffectClick`,
    addTrigger: `${TRIGGER_V2_LIST}#addTrigger`,
    exportTriggers: `${TRIGGER_V2_LIST}#exportTriggers`,
    setComment: `${TRIGGER_V2_LIST}#setComment`,
    setTriggerType: `${TRIGGER_V2_LIST}#setTriggerType`,
    selectCategory: `${TRIGGER_V2_LIST}#selectCategory`,
    setSelectedCategory: `${TRIGGER_V2_LIST}#setSelectedCategory`,
    setShowDeprecatedTriggerV2: `${TRIGGER_V2_LIST}#setShowDeprecatedTriggerV2`,
    selectEffectType: `${TRIGGER_V2_LIST}#selectEffectType`,
    setEditField: `${TRIGGER_V2_LIST}#setEditField`,
    setIfCondition: `${TRIGGER_V2_LIST}#setIfCondition`,
    setAddElse: `${TRIGGER_V2_LIST}#setAddElse`,
    saveEffect: `${TRIGGER_V2_LIST}#saveEffect`,
    deleteEditedEffect: `${TRIGGER_V2_LIST}#deleteEditedEffect`,
    handleTriggerDragStart: `${TRIGGER_V2_LIST}#handleTriggerDragStart`,
    handleTriggerDragEnd: `${TRIGGER_V2_LIST}#handleTriggerDragEnd`,
    handleTriggerDragOver: `${TRIGGER_V2_LIST}#handleTriggerDragOver`,
    handleTriggerDragLeave: `${TRIGGER_V2_LIST}#handleTriggerDragLeave`,
    handleEffectDragStart: `${TRIGGER_V2_LIST}#handleEffectDragStart`,
    handleEffectDragEnd: `${TRIGGER_V2_LIST}#handleEffectDragEnd`,
    handleEffectDragOver: `${TRIGGER_V2_LIST}#handleEffectDragOver`,
    handleEffectDragLeave: `${TRIGGER_V2_LIST}#handleEffectDragLeave`,
    handleTriggerScroll: `${TRIGGER_V2_LIST}#handleTriggerScroll`,
    handleMenu0Scroll: `${TRIGGER_V2_LIST}#handleMenu0Scroll`,
    updateGuideLines: `${TRIGGER_V2_LIST}#updateGuideLines`,
} as const

export interface TriggerV2ListActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    // 파일 고르기·내려받기(원본 importTriggers 의 <input type="file">, exportTriggers 의 내려받기). RegexList 와 같은 묶음을 쓴다.
    getEnv: (session: Session) => Pick<SettingEnv, 'pickFiles' | 'downloadFile'>
}

function parseLocator(raw: unknown): TriggerV2ListLocator {
    if (!isRecord(raw)) {
        throw new ActionInputError('locator 가 객체가 아니다')
    }
    if (raw.kind === 'character') {
        if (typeof raw.charIndex !== 'number' || !Number.isInteger(raw.charIndex) || raw.charIndex < 0) {
            throw new ActionInputError('charIndex 가 0 이상의 정수가 아니다')
        }
        return { kind: 'character', charIndex: raw.charIndex }
    }
    if (raw.kind === 'module') {
        if (typeof raw.moduleId !== 'string') {
            throw new ActionInputError('moduleId 가 글이 아니다')
        }
        return { kind: 'module', moduleId: raw.moduleId }
    }
    throw new ActionInputError('locator 의 kind 가 틀렸다')
}

function parseIndex(raw: unknown, name: string): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError(`${name} 가 0 이상의 정수가 아니다`)
    }
    return raw
}

// lowLevelAble 은 원본 컴포넌트의 prop 이다. 목록 동작이 고른 분류의 보정(원본 $effect 473-478)을 하려고 모든 목록 동작이 받는다(없으면 거짓).
interface LocatorArgs {
    locator: TriggerV2ListLocator
    lowLevelAble: boolean
}

function parseLocatorArgs(raw: unknown): LocatorArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    const lowLevelAble = raw.lowLevelAble
    if (lowLevelAble !== undefined && typeof lowLevelAble !== 'boolean') {
        throw new ActionInputError('lowLevelAble 가 참/거짓이 아니다')
    }
    return { locator: parseLocator(raw.locator), lowLevelAble: lowLevelAble === true }
}

interface IndexArgs extends LocatorArgs {
    index: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    const base = parseLocatorArgs(raw)
    return { ...base, index: parseIndex((raw as Record<string, unknown>).index, 'index') }
}

// targetIndex 가 null 이면 항목 위의 놓기다. 원본은 항목에 놓을 때 dragOverIndex(위쪽 절반이면 i, 아래쪽 절반이면 i+1)를 넘겼고,
// 그 값은 dragover 가 상태에 적어 둔 것이므로 동작이 state.dragOverIndex(또는 state.effectDragOverIndex)를 읽는다.
interface DropArgs extends LocatorArgs {
    targetIndex: number | null
}

function parseDropArgs(raw: unknown): DropArgs {
    const base = parseLocatorArgs(raw)
    const targetIndex = (raw as Record<string, unknown>).targetIndex
    if (targetIndex === null) {
        return { ...base, targetIndex: null }
    }
    return { ...base, targetIndex: parseIndex(targetIndex, 'targetIndex') }
}

interface ContextMenuArgs extends LocatorArgs {
    mode: number
    effectIndex: number
}

function parseContextMenuArgs(raw: unknown): ContextMenuArgs {
    const base = parseLocatorArgs(raw)
    const record = raw as Record<string, unknown>
    const mode = record.mode
    if (mode !== 0 && mode !== 1) {
        throw new ActionInputError('mode 가 0 또는 1 이 아니다')
    }
    const effectIndex = record.effectIndex
    if (effectIndex === undefined) {
        return { ...base, mode, effectIndex: -1 }
    }
    if (typeof effectIndex !== 'number' || !Number.isInteger(effectIndex) || effectIndex < -1) {
        throw new ActionInputError('effectIndex 가 -1 이상의 정수가 아니다')
    }
    return { ...base, mode, effectIndex }
}

interface ClickInput {
    shiftKey: boolean
}

function parseClickInput(raw: unknown): ClickInput {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        return { shiftKey: false }
    }
    return { shiftKey: raw.fields.shiftKey === true }
}

function parseKeyInput(raw: unknown): KeyInput {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        throw new ActionInputError('키 필드가 없다')
    }
    const f = raw.fields
    if (typeof f.key !== 'string') {
        throw new ActionInputError('key 가 글이 아니다')
    }
    return {
        key: f.key,
        ctrlKey: f.ctrlKey === true,
        shiftKey: f.shiftKey === true,
        altKey: f.altKey === true,
        metaKey: f.metaKey === true,
    }
}

function parseContextMenuInput(raw: unknown): ContextMenuInput {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        throw new ActionInputError('입력이 틀렸다')
    }
    const f = raw.fields
    const clientX = f.clientX
    const clientY = f.clientY
    if (typeof clientX !== 'number' || !Number.isFinite(clientX)) {
        throw new ActionInputError('clientX 가 숫자가 아니다')
    }
    if (typeof clientY !== 'number' || !Number.isFinite(clientY)) {
        throw new ActionInputError('clientY 가 숫자가 아니다')
    }
    const win = requireWindowMeasure(parseInputMeasures(raw))
    return { clientX, clientY, windowWidth: win.innerWidth, windowHeight: win.innerHeight }
}

interface DropInput {
    types: string[]
    dragData: string | null
}

function parseDropInput(raw: unknown): DropInput {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        throw new ActionInputError('끌기 입력이 틀렸다')
    }
    const fields = raw.fields
    const types = fields.dataTransferTypes
    if (!Array.isArray(types) || !types.every((t) => typeof t === 'string')) {
        throw new ActionInputError('dataTransferTypes 가 글 목록이 아니다')
    }
    const dragData = typeof fields.dragData === 'string' ? fields.dragData : null
    return { types: types as string[], dragData }
}

// dragover 의 입력: { fields: { dataTransferTypes, clientY }, measures: { self: {...} } }
interface DragOverInput {
    types: string[]
    clientY: number
    rect: { top: number, height: number }
}

function parseDragOverInput(raw: unknown): DragOverInput {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        throw new ActionInputError('끌기 입력이 틀렸다')
    }
    const types = raw.fields.dataTransferTypes
    if (!Array.isArray(types) || !types.every((t) => typeof t === 'string')) {
        throw new ActionInputError('dataTransferTypes 가 글 목록이 아니다')
    }
    const clientY = raw.fields.clientY
    if (typeof clientY !== 'number' || !Number.isFinite(clientY)) {
        throw new ActionInputError('clientY 가 숫자가 아니다')
    }
    const self = requireMeasure(parseInputMeasures(raw), 'self')
    return { types: types as string[], clientY, rect: { top: self.top, height: self.height } }
}

// dragleave 의 입력: { fields: { clientX, clientY }, measures: { self: {...} } }
interface DragLeaveInput {
    clientX: number
    clientY: number
    rect: { left: number, right: number, top: number, bottom: number }
}

function parseDragLeaveInput(raw: unknown): DragLeaveInput {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        throw new ActionInputError('끌기 입력이 틀렸다')
    }
    const clientX = raw.fields.clientX
    const clientY = raw.fields.clientY
    if (typeof clientX !== 'number' || !Number.isFinite(clientX)) {
        throw new ActionInputError('clientX 가 숫자가 아니다')
    }
    if (typeof clientY !== 'number' || !Number.isFinite(clientY)) {
        throw new ActionInputError('clientY 가 숫자가 아니다')
    }
    const self = requireMeasure(parseInputMeasures(raw), 'self')
    return { clientX, clientY, rect: { left: self.left, right: self.right, top: self.top, bottom: self.bottom } }
}

// scroll 의 입력: { measures: { self: { scrollTop } } }
interface ScrollInput {
    scrollTop: number
}

function parseScrollInput(raw: unknown): ScrollInput {
    return { scrollTop: requireMeasure(parseInputMeasures(raw), 'self').scrollTop }
}

// 안내선의 입력: { measures: { self: {...}, '#trigger-v2-effect-<i>': {...} } }
interface GuideLineInput {
    measures: MeasureTable
}

function parseGuideLineInput(raw: unknown): GuideLineInput {
    if (!isRecord(raw) || !isRecord(raw.measures)) {
        throw new ActionInputError('측정값이 없다')
    }
    const measures = parseMeasures(raw.measures)
    if (!measures.self) {
        throw new ActionInputError('컨테이너 측정값이 없다')
    }
    return { measures }
}

// 원본 컴포넌트의 prop lowLevelAble 이 필요한 동작(카테고리 허용 목록 계산에 쓴다).
interface LowLevelArgs extends LocatorArgs {
    lowLevelAble: boolean
}

function parseLowLevelArgs(raw: unknown): LowLevelArgs {
    const base = parseLocatorArgs(raw)
    const lowLevelAble = (raw as Record<string, unknown>).lowLevelAble
    if (lowLevelAble === undefined) {
        return { ...base, lowLevelAble: false }
    }
    if (typeof lowLevelAble !== 'boolean') {
        throw new ActionInputError('lowLevelAble 가 참/거짓이 아니다')
    }
    return { ...base, lowLevelAble }
}

// 원본 2919-2921, 2931-2935행의 카테고리 고르기. lowLevelAble 은 원본 컴포넌트의 prop 이다.
interface CategoryArgs extends LocatorArgs {
    category: string
    lowLevelAble: boolean
}

function parseCategoryArgs(raw: unknown): CategoryArgs {
    const base = parseLocatorArgs(raw)
    const record = raw as Record<string, unknown>
    if (typeof record.category !== 'string') {
        throw new ActionInputError('category 가 글이 아니다')
    }
    const lowLevelAble = record.lowLevelAble
    if (lowLevelAble !== undefined && typeof lowLevelAble !== 'boolean') {
        throw new ActionInputError('lowLevelAble 가 참/거짓이 아니다')
    }
    return { ...base, category: record.category, lowLevelAble: lowLevelAble === true }
}

// 원본 2330-2343행의 overlay 클릭. 원본은 e.target === e.currentTarget 일 때만 동작한다.
// 그 조건은 화면이 data-self 로 브라우저에 알려 주고, 브라우저가 거른 뒤에만 이 동작을 보낸다(규약: actionAttrs 의 data-self).
// 그래서 실제 프로토콜에는 isSelf 라는 이벤트 필드가 없다. 이 동작이 불렸다는 것 자체가 대상이 겹침 자신이라는 뜻이다.
// 직접 부르는 쪽(시험)이 fields.isSelf 를 주면 그 값을 검사해 쓴다.
interface OverlayInput {
    isSelf: boolean
}

function parseOverlayInput(raw: unknown): OverlayInput {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        return { isSelf: true }
    }
    const isSelf = raw.fields.isSelf
    if (isSelf === undefined) {
        return { isSelf: true }
    }
    if (typeof isSelf !== 'boolean') {
        throw new ActionInputError('isSelf 가 참/거짓이 아니다')
    }
    return { isSelf }
}

// 원본 2677-2684행의 SelectInput 선택지. 이 여섯 가지 시점만 받는다.
const TRIGGER_TYPES: readonly triggerscript['type'][] = ['start', 'output', 'input', 'manual', 'display', 'request']

// 원본 2995-4025행의 편집 칸. 브라우저가 보낸 (종류, 칸)을 편집 칸 표로 검사한다.
interface EditFieldArgs extends LocatorArgs {
    type: string
    field: string
}

function parseEditFieldArgs(raw: unknown): EditFieldArgs {
    const base = parseLocatorArgs(raw)
    const record = raw as Record<string, unknown>
    const type = record.type
    const field = record.field
    if (typeof type !== 'string') {
        throw new ActionInputError('type 이 글이 아니다')
    }
    if (typeof field !== 'string') {
        throw new ActionInputError('field 가 글이 아니다')
    }
    if (!isKnownEditorType(type)) {
        throw new ActionInputError('알 수 없는 이펙트 종류다')
    }
    if (!getEditorFieldSpec(type, field)) {
        throw new ActionInputError('고칠 수 없는 칸이다')
    }
    return { ...base, type, field }
}

// 편집 칸의 값. TextInput·SelectInput 은 글, CheckInput 은 참/거짓을 보낸다.
function parseEditValue(raw: unknown): string | boolean {
    if (typeof raw === 'string' || typeof raw === 'boolean') {
        return raw
    }
    throw new ActionInputError('편집 값이 글도 참/거짓도 아니다')
}

// 원본 3025-3032행의 조건 SelectInput. v2If·v2IfAdvanced 만 조건을 가진다.
interface IfConditionArgs extends LocatorArgs {
    type: string
}

function parseIfConditionArgs(raw: unknown): IfConditionArgs {
    const base = parseLocatorArgs(raw)
    const type = (raw as Record<string, unknown>).type
    if (typeof type !== 'string') {
        throw new ActionInputError('type 이 글이 아니다')
    }
    if (type !== 'v2If' && type !== 'v2IfAdvanced') {
        throw new ActionInputError('조건을 가진 이펙트가 아니다')
    }
    return { ...base, type }
}

// 원본 2953-2961행의 이펙트 종류 단추. 분류 목록에 있는 종류만 받는다.
// lowLevelAble 은 원본 컴포넌트의 prop 이다(없으면 거짓). 지금 분류에서 쓸 수 있는지는 run 에서 getFilteredTriggers 로 다시 본다.
interface SelectEffectTypeArgs extends LocatorArgs {
    type: string
    lowLevelAble: boolean
}

function parseSelectEffectTypeArgs(raw: unknown): SelectEffectTypeArgs {
    const base = parseLocatorArgs(raw)
    const record = raw as Record<string, unknown>
    const type = record.type
    if (typeof type !== 'string') {
        throw new ActionInputError('type 이 글이 아니다')
    }
    if (!isSelectableEffectType(type)) {
        throw new ActionInputError('고를 수 없는 이펙트 종류다')
    }
    const lowLevelAble = record.lowLevelAble
    if (lowLevelAble !== undefined && typeof lowLevelAble !== 'boolean') {
        throw new ActionInputError('lowLevelAble 가 참/거짓이 아니다')
    }
    return { ...base, type, lowLevelAble: lowLevelAble === true }
}

// 원본: reference/src/lib/SideBars/Scripts/TriggerV2List.svelte:480-563, 1530-2262 (스크립트 쪽 핸들러 전부)
export function registerTriggerV2ListActions(registry: ActionRegistry, deps: TriggerV2ListActionDeps): void {
    const A = TRIGGER_V2_LIST_ACTION

    // 원본 2572-2574행 (handleTriggerClick)
    registry.register<IndexArgs, ClickInput>({
        name: A.handleTriggerClick,
        touchesDatabase: false,
        parseArgs: parseIndexArgs,
        parseInput: parseClickInput,
        run({ session, args, input }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value || args.index >= value.length) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            handleTriggerClick(state, value, args.index, input.shiftKey)
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2636-2640행 (importTriggers)
    registry.register<LocatorArgs, null>({
        name: A.importTriggers,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const file = (await deps.getEnv(session).pickFiles(['json']))[0]
            if (!file) {
                return
            }
            try {
                const imported = parseImportedTriggers(new TextDecoder().decode(file.data))
                if (!imported) {
                    return
                }
                if (importTriggers(value, imported)) {
                    notifyDatabaseChanged(triggerV2ListDbField(args.locator))
                }
            } catch (error) {
                deps.logger.error('트리거 가져오기 실패', error)
            }
        },
    })

    // 원본 2406-2412, 4143-4151행 (deleteEffect)
    registry.register<LocatorArgs, null>({
        name: A.deleteEffect,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (deleteEffect(state, value)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
            state.contextMenu = false
        },
    })

    // 원본 2398-2404행 (copyEffect)
    registry.register<LocatorArgs, null>({
        name: A.copyEffect,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            copyEffect(state, value)
            state.contextMenu = false
        },
    })

    // 원본 2415-2421행 (pasteEffect)
    registry.register<LocatorArgs, null>({
        name: A.pasteEffect,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (pasteEffect(state, value)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
            state.contextMenu = false
        },
    })

    // 원본 2424-2430행 (copyTrigger)
    registry.register<LocatorArgs, null>({
        name: A.copyTrigger,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            copyTrigger(state, value)
            state.contextMenu = false
        },
    })

    // 원본 2432-2438행 (pasteTrigger)
    registry.register<LocatorArgs, null>({
        name: A.pasteTrigger,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (pasteTrigger(state, value)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
            state.contextMenu = false
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2440-2446행 (deleteTrigger)
    registry.register<LocatorArgs, null>({
        name: A.deleteTrigger,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (deleteTrigger(state, value)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
            state.contextMenu = false
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2494-2499, 2566-2571, 2598-2603행 (handleTriggerDrop). 놓은 뒤 dragOverIndex 를 푼다.
    registry.register<DropArgs, DropInput>({
        name: A.handleTriggerDrop,
        touchesDatabase: true,
        parseArgs: parseDropArgs,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            if (!isTriggerDrag(input.types)) {
                return
            }
            const sourceIndex = parseInt(input.dragData ?? '0')
            if (!Number.isInteger(sourceIndex) || sourceIndex < 0) {
                return
            }
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.isMobileScreen) {
                return
            }
            const targetIndex = args.targetIndex ?? state.dragOverIndex
            if (targetIndex >= 0 && moveTrigger(state, value, sourceIndex, targetIndex)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
            if (state.dragOverIndex !== -1) {
                state.dragOverIndex = -1
                state.triggerDragTouched = true
            }
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2792-2797, 2873-2878행 (handleEffectDrop). 놓은 뒤 effectDragOverIndex 를 푼다.
    registry.register<DropArgs, DropInput>({
        name: A.handleEffectDrop,
        touchesDatabase: true,
        parseArgs: parseDropArgs,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            if (!isEffectDrag(input.types)) {
                return
            }
            const sourceIndex = parseInt(input.dragData ?? '0')
            if (!Number.isInteger(sourceIndex) || sourceIndex < 0) {
                return
            }
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.isMobileScreen || !state.isEffectDragging) {
                return
            }
            const targetIndex = args.targetIndex ?? state.effectDragOverIndex
            if (targetIndex >= 0 && moveEffect(state, value, sourceIndex, targetIndex)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
            if (state.effectDragOverIndex !== -1) {
                state.effectDragOverIndex = -1
                state.effectDragTouched = true
            }
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2513-2534행 (트리거 끌기 시작). isDragging = true. dataTransfer 설정은 화면의 drag-set-data 가 한다.
    registry.register<LocatorArgs, null>({
        name: A.handleTriggerDragStart,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (!state.isDragging) {
                state.isDragging = true
                state.triggerDragTouched = true
            }
        },
    })

    // 원본 2535-2539행 (트리거 끌기 끝). isDragging = false, dragOverIndex = -1.
    registry.register<LocatorArgs, null>({
        name: A.handleTriggerDragEnd,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.isDragging || state.dragOverIndex !== -1) {
                state.isDragging = false
                state.dragOverIndex = -1
                state.triggerDragTouched = true
            }
        },
    })

    // 원본 2540-2553, 2592-2597행 (트리거 위에 끌기). 위·아래 절반으로 dragOverIndex 를 정한다.
    registry.register<IndexArgs, DragOverInput>({
        name: A.handleTriggerDragOver,
        touchesDatabase: false,
        parseArgs: parseIndexArgs,
        parseInput: parseDragOverInput,
        run({ session, args, input }) {
            if (!isTriggerDrag(input.types)) {
                return
            }
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.isMobileScreen || args.index > value.length) {
                return
            }
            const next = triggerDragOverIndex(args.index, value.length, input.clientY, input.rect)
            if (next !== state.dragOverIndex) {
                state.dragOverIndex = next
                state.triggerDragTouched = true
            }
        },
    })

    // 원본 2469-2480, 2554-2565행 (트리거에서 끌기가 벗어남). 바깥이면 dragOverIndex = -1.
    registry.register<LocatorArgs, DragLeaveInput>({
        name: A.handleTriggerDragLeave,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseDragLeaveInput,
        run({ session, args, input }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.isMobileScreen) {
                return
            }
            if (isOutsideRect(input.clientX, input.clientY, input.rect)) {
                if (state.dragOverIndex !== -1) {
                    state.dragOverIndex = -1
                    state.triggerDragTouched = true
                }
            }
        },
    })

    // 원본 2832-2849행 (이펙트 끌기 시작). isEffectDragging = true.
    registry.register<LocatorArgs, null>({
        name: A.handleEffectDragStart,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (!state.isEffectDragging) {
                state.isEffectDragging = true
                state.effectDragTouched = true
            }
        },
    })

    // 원본 2850-2854행 (이펙트 끌기 끝). isEffectDragging = false, effectDragOverIndex = -1.
    registry.register<LocatorArgs, null>({
        name: A.handleEffectDragEnd,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.isEffectDragging || state.effectDragOverIndex !== -1) {
                state.isEffectDragging = false
                state.effectDragOverIndex = -1
                state.effectDragTouched = true
            }
        },
    })

    // 원본 2766-2779행 (이펙트 위에 끌기). 위·아래 절반으로 effectDragOverIndex 를 정한다.
    registry.register<IndexArgs, DragOverInput>({
        name: A.handleEffectDragOver,
        touchesDatabase: false,
        parseArgs: parseIndexArgs,
        parseInput: parseDragOverInput,
        run({ session, args, input }) {
            if (!isEffectDrag(input.types)) {
                return
            }
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.isMobileScreen || !state.isEffectDragging) {
                return
            }
            const effects = value[state.selectedIndex]?.effect
            if (!effects || args.index > effects.length) {
                return
            }
            const next = effectDragOverIndex(args.index, input.clientY, input.rect)
            if (next !== state.effectDragOverIndex) {
                state.effectDragOverIndex = next
                state.effectDragTouched = true
            }
        },
    })

    // 원본 2701-2713, 2780-2791행 (이펙트에서 끌기가 벗어남). 바깥이면 effectDragOverIndex = -1.
    registry.register<LocatorArgs, DragLeaveInput>({
        name: A.handleEffectDragLeave,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseDragLeaveInput,
        run({ session, args, input }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.isMobileScreen || !state.isEffectDragging) {
                return
            }
            if (isOutsideRect(input.clientX, input.clientY, input.rect)) {
                if (state.effectDragOverIndex !== -1) {
                    state.effectDragOverIndex = -1
                    state.effectDragTouched = true
                }
            }
        },
    })

    // 원본 261-275행 (트리거 목록 스크롤). 지금 모드의 trigger 위치를 기억한다.
    registry.register<LocatorArgs, ScrollInput>({
        name: A.handleTriggerScroll,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseScrollInput,
        run({ session, args, input }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            captureScroll(triggerV2ListLocalState(session.local, args.locator), 'trigger', input.scrollTop)
        },
    })

    // 원본 277-291행 (이펙트 목록 스크롤). 지금 모드의 menu0 위치를 기억한다.
    registry.register<LocatorArgs, ScrollInput>({
        name: A.handleMenu0Scroll,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseScrollInput,
        run({ session, args, input }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            captureScroll(triggerV2ListLocalState(session.local, args.locator), 'menu0', input.scrollTop)
        },
    })

    // 원본 2714-2744행 (안내선). 효과 요소의 잰 값으로 안내선 항목을 계산해 둔다. mode 0 에서만 그린다.
    registry.register<LocatorArgs, GuideLineInput>({
        name: A.updateGuideLines,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseGuideLineInput,
        run({ session, args, input }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 0) {
                return
            }
            const effects = value[state.selectedIndex]?.effect
            if (!effects) {
                return
            }
            state.guideLines = computeGuideLines(effects, input.measures)
            state.guideLineKey += 1
        },
    })

    // 원본 2275행 (handleKeydown)
    registry.register<LocatorArgs, KeyInput>({
        name: A.handleKeydown,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseKeyInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (handleKeydown(state, value, input)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2575-2578, 2813행 (handleContextMenu)
    registry.register<ContextMenuArgs, ContextMenuInput>({
        name: A.handleContextMenu,
        touchesDatabase: false,
        parseArgs: parseContextMenuArgs,
        parseInput: parseContextMenuInput,
        run({ session, args, input }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            handleContextMenu(state, value, args.mode, args.effectIndex, input)
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 341-350행 ($effect: value 가 비면 기본 트리거). 화면이 열릴 때 부른다.
    registry.register<LocatorArgs, null>({
        name: A.ensureDefaultTrigger,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            if (ensureDefaultTrigger(value)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
        },
    })

    // 원본 353-363, 422-427행 ($effect: 고른 순번을 배열 길이에 맞춘다). 화면이 열릴 때와 값이 바뀐 뒤 부른다.
    registry.register<LocatorArgs, null>({
        name: A.syncSelection,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            syncSelection(state, value)
        },
    })

    // 원본 2310-2317행 + $effect 341-478 (Edit 단추). 기본 트리거를 맞추고 목록을 연다.
    // touchesDatabase: true 는 기본 트리거를 새로 넣을 수 있어서다. 넣었을 때만 알린다.
    registry.register<LowLevelArgs, null>({
        name: A.open,
        touchesDatabase: true,
        parseArgs: parseLowLevelArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const value = resolveTriggerV2List(db, args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (openTriggerV2List(state, value, db, args.lowLevelAble)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
        },
    })

    // 원본 2330-2337행 (overlay onclick)
    registry.register<LocatorArgs, OverlayInput>({
        name: A.handleOverlayClick,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseOverlayInput,
        run({ session, args, input }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.selectedIndex <= 0) {
                return
            }
            handleOverlayClick(state, input.isSelf)
        },
    })

    // 원본 2338-2343행 (overlay oncontextmenu)
    registry.register<LocatorArgs, OverlayInput>({
        name: A.handleOverlayContextMenu,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseOverlayInput,
        run({ session, args, input }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.selectedIndex <= 0) {
                return
            }
            handleOverlayContextMenu(state, input.isSelf)
        },
    })

    // 원본 2278-2282행 (document click)
    registry.register<LocatorArgs, null>({
        name: A.handleGlobalClick,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            dismissContextMenu(state)
        },
    })

    // 원본 2454-2458행 (목록 상자의 onclick)
    registry.register<LocatorArgs, null>({
        name: A.dismissContextMenu,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            dismissContextMenu(state)
        },
    })

    // 원본 480-484행 (Close 단추)
    registry.register<LocatorArgs, null>({
        name: A.close,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 0) {
                return
            }
            close(state)
        },
    })

    // 원본 2649-2652행 (이펙트 목록 영역 onclick)
    registry.register<LocatorArgs, null>({
        name: A.selectEffectArea,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 0) {
                return
            }
            selectEffectArea(state)
        },
    })

    // 원본 2800-2811행 (이펙트 단추 onclick)
    registry.register<IndexArgs, null>({
        name: A.handleEffectClick,
        touchesDatabase: false,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 0) {
                return
            }
            const effects = value[state.selectedIndex]?.effect
            if (!effects || args.index >= effects.length) {
                return
            }
            handleEffectClick(state, value, args.index, session.lastUsed())
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2881-2891행 ("..." 단추 onclick)
    registry.register<LocatorArgs, null>({
        name: A.handleAddEffectClick,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 0) {
                return
            }
            handleAddEffectClick(state, value, session.lastUsed())
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2901-2909행 (분류 화면의 뒤로 단추)
    registry.register<LocatorArgs, null>({
        name: A.backFromCategories,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 1) {
                return
            }
            backFromCategories(state, value)
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2607-2615행 (더하기 단추)
    registry.register<LocatorArgs, null>({
        name: A.addTrigger,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 0) {
                return
            }
            addTrigger(state, value)
            notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2656-2670행 (이름 입력 onchange)
    registry.register<LocatorArgs, string>({
        name: A.setComment,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseText,
        run({ session, args, input, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 0 || state.selectedIndex <= 0) {
                return
            }
            if (setComment(state, value, input)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
        },
    })

    // 원본 2677-2684행 (시점 SelectInput)
    registry.register<LocatorArgs, string>({
        name: A.setTriggerType,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseText,
        run({ session, args, input, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 0 || state.selectedIndex <= 0) {
                return
            }
            if (!TRIGGER_TYPES.includes(input as triggerscript['type'])) {
                return
            }
            if (setTriggerType(state, value, input as triggerscript['type'])) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2919-2921행 (분류 단추)
    registry.register<CategoryArgs, null>({
        name: A.selectCategory,
        touchesDatabase: false,
        parseArgs: parseCategoryArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const db = deps.getDatabase()
            const value = resolveTriggerV2List(db, args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 1) {
                return
            }
            const available = getAvailableCategories(db, value, state.selectedIndex, args.lowLevelAble)
            if (!available.includes(args.category)) {
                return
            }
            selectCategory(state, args.category)
        },
    })

    // 원본 2931-2935행 (모바일 분류 SelectInput). 고른 값은 입력으로 온다. 지금 쓸 수 있는 카테고리만 받는다.
    registry.register<LowLevelArgs, string>({
        name: A.setSelectedCategory,
        touchesDatabase: false,
        parseArgs: parseLowLevelArgs,
        parseInput: parseText,
        run({ session, args, input }) {
            const db = deps.getDatabase()
            const value = resolveTriggerV2List(db, args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 1) {
                return
            }
            const available = getAvailableCategories(db, value, state.selectedIndex, args.lowLevelAble)
            if (!available.includes(input)) {
                return
            }
            selectCategory(state, input)
        },
    })

    // 원본 2939, 2974행 (deprecated CheckInput). 값을 바꾸면 $effect 473-478 이 고른 카테고리를 다시 맞춘다.
    registry.register<LowLevelArgs, boolean>({
        name: A.setShowDeprecatedTriggerV2,
        touchesDatabase: true,
        parseArgs: parseLowLevelArgs,
        parseInput: parseBoolean,
        run({ session, args, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const value = resolveTriggerV2List(db, args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 1) {
                return
            }
            setShowDeprecatedTriggerV2(db, input)
            applySelectedCategoryFallback(state, db, value, args.lowLevelAble)
            notifyDatabaseChanged('showDeprecatedTriggerV2')
        },
    })

    // 원본 2363-2394행 (컨텍스트 메뉴 Edit). 고른 이펙트를 편집기(mode 3)로 연다.
    registry.register<LocatorArgs, null>({
        name: A.editEffect,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 0) {
                return
            }
            editEffect(state, value)
        },
    })

    // 원본 2953-2961행 (분류 목록의 이펙트 종류). 지금 분류에서 쓸 수 있는 종류만 초안을 만든다.
    registry.register<SelectEffectTypeArgs, null>({
        name: A.selectEffectType,
        touchesDatabase: false,
        parseArgs: parseSelectEffectTypeArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const db = deps.getDatabase()
            const value = resolveTriggerV2List(db, args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 1) {
                return
            }
            const filtered = getFilteredTriggers(db, value, state.selectedIndex, args.lowLevelAble, state.selectedCategory)
            if (!filtered.includes(args.type)) {
                return
            }
            selectEffectType(state, value, args.type)
        },
    })

    // 원본 2982-2989행 (편집기의 뒤로 단추)
    registry.register<LocatorArgs, null>({
        name: A.backFromEditor,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 2 && state.menuMode !== 3) {
                return
            }
            backFromEditor(state, value)
            applySelectedCategoryFallback(state, deps.getDatabase(), value, args.lowLevelAble)
        },
    })

    // 원본 2995-4025행의 bind:value 칸. mode 3 이면 editTrigger 가 DB 객체라 Save 전에 DB 가 바뀐다(그때만 알린다).
    registry.register<EditFieldArgs, string | boolean>({
        name: A.setEditField,
        touchesDatabase: true,
        parseArgs: parseEditFieldArgs,
        parseInput: parseEditValue,
        run({ session, args, input, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 2 && state.menuMode !== 3) {
                return
            }
            const editTrigger = state.editTrigger
            if (!editTrigger || editTrigger.type !== args.type) {
                return
            }
            const result = validateEditorField(args.type, args.field, input)
            if (!result.ok) {
                return
            }
            ;(editTrigger as unknown as Record<string, unknown>)[args.field] = result.value
            if (state.menuMode === 3) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
        },
    })

    // 원본 3025-3032행 (조건 SelectInput onchange). ≡ 를 고르면 target='true', targetType='value' 로 맞춘다.
    registry.register<IfConditionArgs, string>({
        name: A.setIfCondition,
        touchesDatabase: true,
        parseArgs: parseIfConditionArgs,
        parseInput: parseText,
        run({ session, args, input, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 2 && state.menuMode !== 3) {
                return
            }
            const editTrigger = state.editTrigger
            if (!editTrigger || editTrigger.type !== args.type) {
                return
            }
            const result = validateEditorField(args.type, 'condition', input)
            if (!result.ok) {
                return
            }
            const record = editTrigger as unknown as Record<string, unknown>
            record.condition = result.value
            if (result.value === '≡') {
                record.target = 'true'
                record.targetType = 'value'
            }
            if (state.menuMode === 3) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
        },
    })

    // 원본 3064행 (addElse CheckInput). 세션의 지역 상태만 바꾼다.
    registry.register<LocatorArgs, boolean>({
        name: A.setAddElse,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseBoolean,
        run({ session, args, input }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 2 && state.menuMode !== 3) {
                return
            }
            setAddElse(state, input)
        },
    })

    // 원본 4027-4140행 (Save)
    registry.register<LocatorArgs, null>({
        name: A.saveEffect,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 2 && state.menuMode !== 3) {
                return
            }
            if (saveEditedEffect(state, value)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
        },
    })

    // 원본 4142-4152행 (편집기의 Delete)
    registry.register<LocatorArgs, null>({
        name: A.deleteEditedEffect,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const state = triggerV2ListLocalState(session.local, args.locator)
            if (state.menuMode !== 3) {
                return
            }
            if (deleteEditedEffect(state, value)) {
                notifyDatabaseChanged(triggerV2ListDbField(args.locator))
            }
        },
    })

    // 원본 2618-2633행 (내보내기). 첫 트리거를 빼고 JSON.stringify(value.slice(1), null, 2) 를 UTF-8 로 내려 준다.
    registry.register<LocatorArgs, null>({
        name: A.exportTriggers,
        touchesDatabase: false,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        async run({ session, args }) {
            const value = resolveTriggerV2List(deps.getDatabase(), args.locator)
            if (!value) {
                return
            }
            const json = buildTriggersExport(value)
            await deps.getEnv(session).downloadFile({
                name: `triggers-${session.lastUsed()}.json`,
                data: new TextEncoder().encode(json),
            })
        },
    })
}
