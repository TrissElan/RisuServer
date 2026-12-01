// 캐릭터 온보딩(채팅 시작 전 선택지)의 생성, 판별, 답 읽기·쓰기, 가져온 데이터 정규화.
import type { character, groupChat } from './character'
import type { Chat } from './chat'
import type { CharacterOnboarding, OnboardingQuestion } from './onboarding'

// 채팅 변수를 읽는 함수. 원본의 getChatVar 에 해당한다(없으면 문자열 'null' 을 돌려준다).
export type GetChatVar = (varName: string) => string
// 채팅 변수를 쓰는 함수. 원본의 setChatVar 에 해당한다.
export type SetChatVar = (varName: string, value: string) => unknown

// 원본: reference/src/ts/onboarding.ts:5
export const onboardingVarNameAttr = 'risu-change-var-name'
// 원본: reference/src/ts/onboarding.ts:6
export const onboardingVarValueAttr = 'risu-change-var-value'

// 원본: reference/src/ts/onboarding.ts:8-17
export function createOnboarding(): CharacterOnboarding {
    return {
        enabled: true,
        mode: 'form',
        title: '',
        description: '',
        questions: [],
        html: '',
    }
}

// 원본: reference/src/ts/onboarding.ts:19-29
// 질문 id 는 newId 로 받는다.
export function createOnboardingQuestion(newId: () => string): OnboardingQuestion {
    return {
        id: newId(),
        title: '',
        description: '',
        type: 'single',
        varName: '',
        required: false,
        options: [{ label: '', value: '' }],
    }
}

/** The character's onboarding, or null when it is disabled or has nothing to show. */
// 원본: reference/src/ts/onboarding.ts:31-44
export function getActiveOnboarding(char: character | groupChat | undefined): CharacterOnboarding | null {
    if (!char || char.type === 'group') {
        return null
    }
    const onboarding = char.onboarding
    if (!onboarding?.enabled) {
        return null
    }
    if (onboarding.mode === 'html') {
        return onboarding.html?.trim() ? onboarding : null
    }
    return onboarding.questions?.length > 0 ? onboarding : null
}

// 원본: reference/src/ts/onboarding.ts:46-48
export function isOnboardingPending(char: character | groupChat | undefined, chat: Chat | undefined): boolean {
    return !!chat && !chat.onboardingDone && getActiveOnboarding(char) !== null
}

/** Reads the current value of a chat variable, or undefined when it is unset. */
// 원본: reference/src/ts/onboarding.ts:50-54
export function readOnboardingVar(varName: string, getChatVar: GetChatVar): string | undefined {
    const value = getChatVar(varName)
    return value === 'null' ? undefined : value
}

/** Multiple-choice answers are stored as a JSON array, the same format CBS array functions use. */
// 원본: reference/src/ts/onboarding.ts:56-68
export function parseMultipleValue(value: string | undefined): string[] {
    if (!value) {
        return []
    }
    try {
        const parsed = JSON.parse(value)
        if (Array.isArray(parsed)) {
            return parsed.map((v) => String(v))
        }
    } catch {}
    return [value]
}

// 원본: reference/src/ts/onboarding.ts:70-72
export function stringifyMultipleValue(values: string[]): string {
    return JSON.stringify(values)
}

// 원본: reference/src/ts/onboarding.ts:74-76
export function getOptionValue(option: { label: string, value: string }): string {
    return option.value !== '' ? option.value : option.label
}

// 원본: reference/src/ts/onboarding.ts:78-90
export function readFormAnswers(questions: OnboardingQuestion[], getChatVar: GetChatVar): Record<string, string> {
    const answers: Record<string, string> = {}
    for (const question of questions) {
        if (!question.varName) {
            continue
        }
        const value = readOnboardingVar(question.varName, getChatVar)
        if (value !== undefined) {
            answers[question.varName] = value
        }
    }
    return answers
}

// 원본: reference/src/ts/onboarding.ts:92-98
export function isQuestionAnswered(question: OnboardingQuestion, answers: Record<string, string>): boolean {
    const value = answers[question.varName]
    if (question.type === 'multiple') {
        return parseMultipleValue(value).length > 0
    }
    return !!value && value.trim() !== ''
}

/** Writes the answers to the current chat's variables and marks its onboarding as done. */
// 원본: reference/src/ts/onboarding.ts:100-108
export function applyOnboardingAnswers(chat: Chat, answers: Record<string, string>, setChatVar: SetChatVar): void {
    for (const [varName, value] of Object.entries(answers)) {
        if (varName) {
            setChatVar(varName, value)
        }
    }
    chat.onboardingDone = true
}

/** Coerces onboarding data from an imported card into a well-formed shape, or undefined. */
// 원본: reference/src/ts/onboarding.ts:110-138
// 질문 id 가 비어 있을 때만 newId 를 부른다.
export function normalizeOnboarding(raw: unknown, newId: () => string): CharacterOnboarding | undefined {
    if (!raw || typeof raw !== 'object') {
        return undefined
    }
    const data = raw as Partial<CharacterOnboarding>
    const str = (v: unknown) => (typeof v === 'string' ? v : '')
    const questions = Array.isArray(data.questions) ? data.questions : []
    return {
        enabled: data.enabled === true,
        mode: data.mode === 'html' ? 'html' : 'form',
        title: str(data.title),
        description: str(data.description),
        html: str(data.html),
        floatingButton: data.floatingButton === true,
        questions: questions.filter((q) => q && typeof q === 'object').map((q) => ({
            id: str(q.id) || newId(),
            title: str(q.title),
            description: str(q.description),
            type: q.type === 'multiple' || q.type === 'text' ? q.type : 'single',
            varName: str(q.varName),
            required: q.required === true,
            placeholder: str(q.placeholder),
            options: (Array.isArray(q.options) ? q.options : [])
                .filter((o) => o && typeof o === 'object')
                .map((o) => ({ label: str(o.label), value: str(o.value) })),
        })),
    }
}
