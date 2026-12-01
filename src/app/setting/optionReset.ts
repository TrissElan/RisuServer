// select·segmented 항목의 '고른 값이 조건으로 사라지면 바꾸는' 판정과 그 효과.
//
// 원본의 SettingSelect.svelte(25-44행), SettingSegmented.svelte(24-34행)는 항목이 그려지는 동안 $effect 로 이 일을 한다.
// 보이는 선택지(option.condition 이 참인 것)에 지금 값이 없고, 선택지가 있고, 값이 undefined 가 아니면
//   select    : 마지막 선택지의 값으로 바꾼다.
//   segmented : 값이 숫자이고 숫자 선택지가 있으면 가장 가까운 숫자, 아니면 마지막 선택지의 값으로 바꾼다.
// 바뀐 값은 setSettingValue 로 DB 에 쓴다(onChange 도 불린다).
//
// 서버판은 이 판정을 두 곳에서 쓴다: 그리는 모습(src/view/Setting/Wrappers)과 DB 에 쓰는 효과(runSettingOptionEffects).
// 효과를 언제 돌리는지(쪽이 열려 있는 동안 처음 한 번과 조건이 읽는 값이 바뀔 때)는 src/app/actions/Setting/Wrappers/SettingOptionEffects.ts 가 정한다.
//
// 제외하는 기능의 값(options.excludedValues. 예: 번역기 'bergamot')은 고를 수 있는 목록에서 뺐지만 옛 세이브에 들어 있을 수 있다.
// 그 값은 바꾸지 않는다(AGENTS.md 제외하는 기능: 판별 분기는 남긴다). 원본에는 이 값이 선택지에 있었으므로 원본은 바꾸지 않던 값이다.
import type { LanguageTable } from '../../shared/lang'
import type { SettingEnv } from './env'
import type { SettingContext, SettingItem } from './types'
import { checkCondition, getSettingValue, setSettingValue } from './utils'

// 원본: reference/src/lib/Setting/Wrappers/SettingSelect.svelte:36 (processedOptions)
export function visibleSelectOptions(item: SettingItem, ctx: SettingContext) {
    return (item.options?.selectOptions ?? []).filter((opt) => !opt.condition || opt.condition(ctx))
}

// 원본: reference/src/lib/Setting/Wrappers/SettingSelect.svelte:38-44
// 지금 값이 보이는 선택지에 없으면 마지막 선택지의 값, 아니면 지금 값. 제외 기능의 값(excludedValues)은 그대로 둔다.
export function resolveSelectValue(item: SettingItem, ctx: SettingContext): any {
    const current = getSettingValue(item, ctx)
    if (item.options?.excludedValues?.includes(current)) {
        return current
    }
    const options = visibleSelectOptions(item, ctx)
    if (options.length > 0 && current !== undefined && !options.some((o) => o.value === current)) {
        return options[options.length - 1].value
    }
    return current
}

// 원본: reference/src/lib/Setting/Wrappers/SettingSegmented.svelte:17-22 (processedOptions)
export function processSegmentOptions(item: SettingItem, ctx: SettingContext, language: LanguageTable): { value: string | number, label: string }[] {
    return (item.options?.segmentOptions ?? [])
        .filter((opt) => !opt.condition || opt.condition(ctx))
        .map((opt) => ({
            value: opt.value,
            label: opt.labelKey ? ((language as any)[opt.labelKey] ?? opt.label ?? '') : (opt.label ?? ''),
        }))
}

// 원본: reference/src/lib/Setting/Wrappers/SettingSegmented.svelte:25-34
// 지금 값이 보이는 선택지에 없으면 바뀔 값(없으면 지금 값 그대로).
export function resolveSegmentedValue(item: SettingItem, ctx: SettingContext, language: LanguageTable): any {
    const currentVal = getSettingValue(item, ctx)
    const processed = processSegmentOptions(item, ctx, language)
    if (processed.length > 0 && currentVal !== undefined && !processed.some((o) => o.value === currentVal)) {
        const numericOptions = processed.filter((o): o is { value: number, label: string } => typeof o.value === 'number')
        return typeof currentVal === 'number' && numericOptions.length > 0
            ? numericOptions.reduce((closest, option) => Math.abs(option.value - currentVal) < Math.abs(closest.value - currentVal) ? option : closest).value
            : processed[processed.length - 1].value
    }
    return currentVal
}

// 항목 목록의 select·segmented 항목마다 위 판정을 해서, 바뀔 값이 지금 값과 다르면 DB 에 쓴다. 무엇이라도 썼으면 true.
// 보이는 항목(checkCondition)만 다룬다(원본은 그려지는 항목에만 effect 가 있다).
// accordion 항목의 children 은 다루지 않는다: 원본 Accordion 은 열려 있을 때만 안쪽을 만들고(reference/src/lib/UI/Accordion.svelte:39-52),
// 지금 설정 데이터에 accordion 항목은 없다. 생기면 열려 있는 칸의 children 만 이 함수에 넘겨야 한다.
// setSettingValue 가 돌려준 Promise(async onChange)와 onChange 가 바로 던진 오류는 pending 에 모은다. 부르는 쪽이 기다리고 오류를 알린다(pending 을 넘기지 않으면 오류가 처리되지 않은 거절로 남는다).
// 원본: reference/src/lib/Setting/Wrappers/SettingSelect.svelte:25-44, SettingSegmented.svelte:24-34
export function runSettingOptionEffects(items: SettingItem[], ctx: SettingContext, env: SettingEnv, language: LanguageTable, pending: Promise<void>[] = []): boolean {
    let wrote = false
    for (const item of items) {
        if ((item.type !== 'select' && item.type !== 'segmented') || !checkCondition(item, ctx)) {
            continue
        }
        const current = getSettingValue(item, ctx)
        const next = item.type === 'select' ? resolveSelectValue(item, ctx) : resolveSegmentedValue(item, ctx, language)
        if (next === current) {
            continue
        }
        // 값은 onChange 가 시작되기 전에 이미 DB 에 들어간다. onChange 가 바로 던져도 다음 항목을 계속 보고, 오류는 pending 으로 넘긴다.
        wrote = true
        try {
            const done = setSettingValue(item, next, ctx, env)
            if (done) {
                pending.push(done)
            }
        } catch (error) {
            pending.push(Promise.reject(error))
        }
    }
    return wrote
}
