// 다국어 글 위젯(MultiLangDisplay, MultiLangInput)이 view 와 동작에서 함께 쓰는 계산. 화면 상태를 건드리지 않는 순수 함수만 둔다.
import { encodeMultilangString, parseMultilangString } from '../../../../shared/multilang'

// 원본: reference/src/lib/UI/GUI/MultiLangDisplay.svelte:13-21
// value 에서 기본으로 고를 언어: 사용자 언어 > en > xx
export function defaultMultiLang(valueObject: { [code: string]: string }, userLang: string | undefined): string {
    if (userLang !== undefined && valueObject[userLang] !== undefined) {
        return userLang
    }
    if (valueObject['en'] !== undefined) {
        return 'en'
    }
    return 'xx'
}

// 원본: reference/src/lib/UI/GUI/MultiLangDisplay.svelte:28-36
// 단추 순서: 사용자 언어가 있으면 맨 앞(priority), 나머지(rest)
export function sortMultiLangs(valueObject: { [code: string]: string }, userLang: string | undefined): { priority: string | null, rest: string[] } {
    const keys = Object.keys(valueObject)
    const prioritized = keys.find((k) => k === userLang)
    if (!prioritized) {
        return { priority: null, rest: keys }
    }
    return { priority: prioritized, rest: keys.filter((k) => k !== prioritized) }
}

// 원본: reference/src/lib/UI/GUI/MultiLangInput.svelte:19-33 (updateValue)
// valueObject 를 고쳐 쓰고 부모에 줄 글(value)을 돌려준다. 고르고 있는 언어와 en 이 아닌 빈 언어는 지운다.
export function updateMultiLangValue(valueObject: { [code: string]: string }, selectedLang: string): string {
    for (const lang in valueObject) {
        if (valueObject[lang] === '' && lang !== selectedLang && lang !== 'en') {
            delete valueObject[lang]
        }
    }
    if (valueObject.xx) {
        delete valueObject.xx
    }
    if (valueObject.en === '') {
        valueObject.en = ' '
    }
    return encodeMultilangString(valueObject)
}

// 원본: reference/src/lib/UI/GUI/MultiLangInput.svelte:13-34
// 컴포넌트가 만들어질 때 한 번 하는 일: 글을 풀고(xx 만 있으면 en 으로 옮긴다) updateValue() 를 해서 value 에 다시 쓴다. 그 value 를 돌려준다.
export function initialMultiLangValue(value: string): string {
    const parsed = parseMultilangString(value)
    if (parsed['en'] === undefined) {
        parsed['en'] = parsed['xx']
        delete parsed['xx']
    }
    return updateMultiLangValue(parsed, 'en')
}

// 원본이 컴포넌트 안의 valueObject($state)에 고쳐 둔 것. base 는 그 고침이 만들어졌을 때의 value 글이다.
// value 글이 base 와 다르게 바뀌면 원본의 $effect.pre(valueObject = parseMultilangString(value))가 다시 돌아 고침이 사라진다.
export interface MultiLangEdits {
    base: string
    valueObject: { [code: string]: string }
}

// 원본 MultiLangInput.svelte:35-37 ($effect.pre) 와 같은 지금의 valueObject
export function currentMultiLangObject(value: string, edits: MultiLangEdits | null): { [code: string]: string } {
    if (edits !== null && edits.base === value) {
        return { ...edits.valueObject }
    }
    return parseMultilangString(value)
}
