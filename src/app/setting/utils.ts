// 원본: reference/src/ts/setting/utils.ts
//
// 원본은 모듈 전역 DBState.db 와 language 를 읽었다. 서버판은 컨텍스트(SettingContext.db)와 언어 표를 인자로 받는다.
// 원본에서 내보내던 UNINITIALIZED 는 옮기지 않았다. 원본에서도 값을 넣는 곳이 없고 Wrapper 의 `val === UNINITIALIZED` 비교에만 쓰였다. 서버판 Wrapper 는 지역 값과 DB 를 따로 들지 않는다.
// getFullSettingsData 는 언어 표를 받아 항목 목록을 만드는 쪽(./catalog.ts)에 있다(접근성 항목이 언어 표를 쓰기 때문이다).
import type { LanguageTable } from '../../shared/lang'
import type { SettingEnv } from './env'
import type { SettingContext, SettingItem } from './types'

// 원본: reference/src/ts/setting/utils.ts:15-20
export function getLabel(item: SettingItem, language: LanguageTable): string {
    if (item.labelKey && (language as any)[item.labelKey]) {
        return (language as any)[item.labelKey]
    }
    return item.fallbackLabel ?? ''
}

// 원본: reference/src/ts/setting/utils.ts:22-38
export function getSettingValue(item: SettingItem, ctx: SettingContext): any {
    if (item.getValue) {
        return item.getValue(ctx.db, ctx)
    }
    if (item.bindPath) {
        const parts = item.bindPath.split('.')
        let value: any = ctx.db
        for (const part of parts) {
            value = value?.[part]
        }
        return value
    }
    if (item.bindKey) {
        return (ctx.db as any)[item.bindKey]
    }
    return undefined
}

// 원본: reference/src/ts/setting/utils.ts:40-59
// 원본은 onChange 의 결과(async 이면 Promise)를 기다리지 않고 버렸다. 서버판은 그 결과를 돌려주고, 부르는 쪽(동작)이 기다린다.
export function setSettingValue(item: SettingItem, newValue: any, ctx: SettingContext, env: SettingEnv): void | Promise<void> {
    if (item.setValue) {
        item.setValue(ctx.db, newValue, ctx)
    } else if (item.bindPath) {
        const parts = item.bindPath.split('.')
        let obj: any = ctx.db
        for (let i = 0; i < parts.length - 1; i++) {
            obj = obj[parts[i]] ??= {}
        }
        obj[parts[parts.length - 1]] = newValue
    } else if (item.bindKey) {
        (ctx.db as any)[item.bindKey] = newValue
    }

    if (item.onChange) {
        return item.onChange(newValue, ctx, env)
    }
}

/**
 * Check if item should be visible based on condition
 */
// 원본: reference/src/ts/setting/utils.ts:64-67
export function checkCondition(item: SettingItem, ctx: SettingContext): boolean {
    if (!item.condition) return true
    // 원본은 조건의 결과를 그대로 돌렸다(undefined 도). 쓰는 쪽이 참·거짓으로만 쓰므로 불리언으로 맞춘다.
    return !!item.condition(ctx)
}
