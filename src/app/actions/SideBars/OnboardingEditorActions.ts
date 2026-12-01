// 원본: reference/src/lib/SideBars/OnboardingEditor.svelte
//
// 원본 핸들러 → 동작
//   '온보딩 켜기' 체크 칸의 onChange (37-49행)                                              → setEnabled
//   입력 칸의 bind:value·bind:check (54, 61, 64, 68, 72, 90, 91, 96, 100, 112, 117, 118, 130행) → setField (칸마다 따로 만들지 않고 경로로 받는다)
//   미리보기 단추 onclick (56행)                                                          → openPreview
//   질문 위 단추 onclick (79행)                                                           → moveQuestionUp
//   질문 아래 단추 onclick (82행)                                                         → moveQuestionDown
//   질문 지우기 단추 onclick (85행)                                                       → removeQuestion
//   질문 더하기 단추 onclick (134행)                                                      → addQuestion
//   선택지 지우기 단추 onclick (119행)                                                    → removeOption
//   선택지 더하기 단추 onclick (124행)                                                    → addOption
//   미리보기 창의 onclose (142행)                                                         → closePreview
//
// 원본은 DBState.db.characters[$selectedCharID] 를 직접 읽고 그 자리에서 고쳤다. 서버판은 getDatabase 와 session.stores.selectedCharID 로 같은 캐릭터를 찾는다.
// 원본의 createOnboarding·createOnboardingQuestion 은 src/domain/onboardingModel 의 것을 쓴다(질문 id 는 IdGenerator.uuid()).
// 브라우저가 보낸 값은 믿지 않는다: setField 의 경로는 아래 FIELD_RULES 의 허용 목록에 있는 것만 받고, 값은 칸의 종류에 맞는지 검사한다.
import type { Database } from '../../../domain/database'
import type { character } from '../../../domain/character'
import type { CharacterOnboarding } from '../../../domain/onboarding'
import { createOnboarding, createOnboardingQuestion } from '../../../domain/onboardingModel'
import type { IdGenerator } from '../../../ports/id'
import type { LocalStateAccess } from '../../session/localState'
import { ActionInputError, parseJsonValue } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import { isRecord, parseNone } from '../core/args'

export const ONBOARDING_EDITOR = 'lib/SideBars/OnboardingEditor.svelte'
export const ONBOARDING_EDITOR_ACTION = {
    setEnabled: `${ONBOARDING_EDITOR}#setEnabled`,
    setField: `${ONBOARDING_EDITOR}#setField`,
    openPreview: `${ONBOARDING_EDITOR}#openPreview`,
    closePreview: `${ONBOARDING_EDITOR}#closePreview`,
    moveQuestionUp: `${ONBOARDING_EDITOR}#moveQuestionUp`,
    moveQuestionDown: `${ONBOARDING_EDITOR}#moveQuestionDown`,
    removeQuestion: `${ONBOARDING_EDITOR}#removeQuestion`,
    addQuestion: `${ONBOARDING_EDITOR}#addQuestion`,
    removeOption: `${ONBOARDING_EDITOR}#removeOption`,
    addOption: `${ONBOARDING_EDITOR}#addOption`,
} as const

// 원본의 showPreview $state. 화면과 동작이 같은 키로 얻는다.
export function onboardingEditorLocalState(local: LocalStateAccess) {
    return {
        showPreview: local.store(ONBOARDING_EDITOR, 'showPreview', () => false),
    }
}

export interface OnboardingEditorActionDeps {
    getDatabase: () => Database
    ids: IdGenerator
}

type FieldKind = 'text' | 'boolean' | 'enum'

interface FieldRule {
    path: string
    kind: FieldKind
    options?: readonly string[]
}

// 원본의 bind: 자리(온보딩 객체 기준 경로). '#' 은 배열 번호이다.
const FIELD_RULES: readonly FieldRule[] = [
    { path: 'mode', kind: 'enum', options: ['form', 'html'] },
    { path: 'floatingButton', kind: 'boolean' },
    { path: 'title', kind: 'text' },
    { path: 'html', kind: 'text' },
    { path: 'description', kind: 'text' },
    { path: 'questions.#.title', kind: 'text' },
    { path: 'questions.#.description', kind: 'text' },
    { path: 'questions.#.varName', kind: 'text' },
    { path: 'questions.#.type', kind: 'enum', options: ['single', 'multiple', 'text'] },
    { path: 'questions.#.placeholder', kind: 'text' },
    { path: 'questions.#.required', kind: 'boolean' },
    { path: 'questions.#.options.#.label', kind: 'text' },
    { path: 'questions.#.options.#.value', kind: 'text' },
]

const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype']

// 원본에는 없다(입력 칸의 경로 검사). AGENTS.md 화면을 만드는 방식
function parseFieldPath(raw: unknown): (string | number)[] {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 5) {
        throw new ActionInputError('경로가 틀렸다')
    }
    return raw.map((seg) => {
        if (typeof seg === 'string' && seg !== '' && !FORBIDDEN_KEYS.includes(seg)) {
            return seg
        }
        if (typeof seg === 'number' && Number.isInteger(seg) && seg >= 0) {
            return seg
        }
        throw new ActionInputError('경로의 한 마디가 틀렸다')
    })
}

function matchesPattern(pattern: string, path: readonly (string | number)[]): boolean {
    const tokens = pattern.split('.')
    if (tokens.length !== path.length) {
        return false
    }
    return tokens.every((token, i) => {
        const seg = path[i]
        if (token === '#') {
            return typeof seg === 'number'
        }
        return String(seg) === token
    })
}

function findFieldRule(path: readonly (string | number)[]): FieldRule | null {
    return FIELD_RULES.find((rule) => matchesPattern(rule.path, path)) ?? null
}

// 입력을 그 칸의 값으로 바꾼다. 맞지 않으면 던진다.
function convertFieldInput(rule: FieldRule, input: unknown): string | boolean {
    const bad = () => new ActionInputError(`${rule.path} 칸에 맞지 않는 값이다`)
    switch (rule.kind) {
        case 'text':
            if (typeof input !== 'string') throw bad()
            return input
        case 'boolean':
            if (typeof input !== 'boolean') throw bad()
            return input
        case 'enum':
            if (typeof input !== 'string' || !rule.options?.includes(input)) throw bad()
            return input
    }
}

// 경로가 가리키는 온보딩 안의 자리(마지막 칸을 가진 객체와 키). 없으면 null.
function resolveSlot(onboarding: CharacterOnboarding, path: readonly (string | number)[]): { parent: Record<string | number, unknown>, key: string | number } | null {
    let cur: unknown = onboarding
    for (let i = 0; i < path.length - 1; i++) {
        if (typeof cur !== 'object' || cur === null) {
            return null
        }
        cur = (cur as Record<string | number, unknown>)[path[i]]
    }
    if (typeof cur !== 'object' || cur === null) {
        return null
    }
    const key = path[path.length - 1]
    if (Array.isArray(cur)) {
        if (typeof key !== 'number' || key >= cur.length) {
            return null
        }
    } else if (typeof key === 'number') {
        return null
    }
    return { parent: cur as Record<string | number, unknown>, key }
}

function selectedOnboarding(db: Database, selectedCharID: number): CharacterOnboarding | undefined {
    return (db.characters[selectedCharID] as character | undefined)?.onboarding
}

function parseIndexArgs(raw: unknown): { index: number } {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('번호가 틀렸다')
    }
    return { index: raw.index }
}

function parseQuestionArgs(raw: unknown): { questionIndex: number } {
    if (!isRecord(raw) || typeof raw.questionIndex !== 'number' || !Number.isInteger(raw.questionIndex) || raw.questionIndex < 0) {
        throw new ActionInputError('번호가 틀렸다')
    }
    return { questionIndex: raw.questionIndex }
}

function parseOptionArgs(raw: unknown): { questionIndex: number, optionIndex: number } {
    if (!isRecord(raw) || typeof raw.questionIndex !== 'number' || !Number.isInteger(raw.questionIndex) || raw.questionIndex < 0
        || typeof raw.optionIndex !== 'number' || !Number.isInteger(raw.optionIndex) || raw.optionIndex < 0) {
        throw new ActionInputError('번호가 틀렸다')
    }
    return { questionIndex: raw.questionIndex, optionIndex: raw.optionIndex }
}

// 원본 25-33행의 moveQuestion(index, direction)
function moveQuestion(db: Database, selectedCharID: number, index: number, direction: -1 | 1): void {
    const onboarding = selectedOnboarding(db, selectedCharID)
    if (!onboarding) {
        return
    }
    const questions = onboarding.questions
    const target = index + direction
    if (target < 0 || target >= questions.length) {
        return
    }
    const [question] = questions.splice(index, 1)
    questions.splice(target, 0, question)
}

export function registerOnboardingEditorActions(registry: ActionRegistry, deps: OnboardingEditorActionDeps): void {
    // 원본 37-49행
    registry.register<null, boolean>({
        name: ONBOARDING_EDITOR_ACTION.setEnabled,
        parseArgs: parseNone,
        parseInput: (raw) => {
            if (typeof raw !== 'boolean') {
                throw new ActionInputError('참/거짓이 아니다')
            }
            return raw
        },
        run({ session, input, notifyDatabaseChanged }) {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()] as character | undefined
            if (!char) {
                return
            }
            if (input && !char.onboarding) {
                char.onboarding = createOnboarding()
            } else if (char.onboarding) {
                char.onboarding.enabled = input
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 54, 61, 64, 68, 72, 90, 91, 96, 100, 112, 117, 118, 130행 (bind:value·bind:check)
    registry.register<{ path: (string | number)[] }, string | boolean>({
        name: ONBOARDING_EDITOR_ACTION.setField,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            const path = parseFieldPath(raw.path)
            if (!findFieldRule(path)) {
                throw new ActionInputError('고칠 수 없는 칸이다')
            }
            return { path }
        },
        parseInput: (raw) => {
            const value = parseJsonValue(raw)
            if (typeof value !== 'string' && typeof value !== 'boolean') {
                throw new ActionInputError('값이 틀렸다')
            }
            return value
        },
        run({ session, args, input, notifyDatabaseChanged }) {
            const onboarding = selectedOnboarding(deps.getDatabase(), session.stores.selectedCharID.get())
            if (!onboarding) {
                return
            }
            const rule = findFieldRule(args.path)
            if (!rule) {
                return
            }
            const slot = resolveSlot(onboarding, args.path)
            if (!slot) {
                return
            }
            slot.parent[slot.key] = convertFieldInput(rule, input)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 56행
    registry.register<null, null>({
        name: ONBOARDING_EDITOR_ACTION.openPreview,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            onboardingEditorLocalState(session.local).showPreview.set(true)
        },
    })

    // 원본 142행
    registry.register<null, null>({
        name: ONBOARDING_EDITOR_ACTION.closePreview,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            onboardingEditorLocalState(session.local).showPreview.set(false)
        },
    })

    // 원본 25-33행의 moveQuestion(i, -1)
    registry.register<{ index: number }, null>({
        name: ONBOARDING_EDITOR_ACTION.moveQuestionUp,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            moveQuestion(deps.getDatabase(), session.stores.selectedCharID.get(), args.index, -1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 25-33행의 moveQuestion(i, 1)
    registry.register<{ index: number }, null>({
        name: ONBOARDING_EDITOR_ACTION.moveQuestionDown,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            moveQuestion(deps.getDatabase(), session.stores.selectedCharID.get(), args.index, 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 85행
    registry.register<{ index: number }, null>({
        name: ONBOARDING_EDITOR_ACTION.removeQuestion,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const onboarding = selectedOnboarding(deps.getDatabase(), session.stores.selectedCharID.get())
            if (!onboarding) {
                return
            }
            onboarding.questions.splice(args.index, 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 134행
    registry.register<null, null>({
        name: ONBOARDING_EDITOR_ACTION.addQuestion,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const onboarding = selectedOnboarding(deps.getDatabase(), session.stores.selectedCharID.get())
            if (!onboarding) {
                return
            }
            onboarding.questions.push(createOnboardingQuestion(() => deps.ids.uuid()))
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 119행
    registry.register<{ questionIndex: number, optionIndex: number }, null>({
        name: ONBOARDING_EDITOR_ACTION.removeOption,
        parseArgs: parseOptionArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const question = selectedOnboarding(deps.getDatabase(), session.stores.selectedCharID.get())?.questions[args.questionIndex]
            if (!question) {
                return
            }
            question.options.splice(args.optionIndex, 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 124행
    registry.register<{ questionIndex: number }, null>({
        name: ONBOARDING_EDITOR_ACTION.addOption,
        parseArgs: parseQuestionArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const question = selectedOnboarding(deps.getDatabase(), session.stores.selectedCharID.get())?.questions[args.questionIndex]
            if (!question) {
                return
            }
            question.options.push({ label: '', value: '' })
            notifyDatabaseChanged('characters')
        },
    })
}
