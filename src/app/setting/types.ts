// 원본: reference/src/ts/setting/types.ts
//
// 설정 화면 항목의 데이터 모양. 항목은 데이터로 적고 화면(src/view/Setting/SettingRenderer)이 종류(type)에 따라 그린다.
// 원본과 다른 점(원본이 모듈 전역을 읽던 자리를 인자로 돌렸다)
// - SettingContext 에 langState 를 더했다. 원본은 languageSettingsData.svelte.ts 의 모듈 전역 langState($state)를 항목의 조건이 읽었다. 서버판은 세션의 langState 이다.
// - onChange, options.onClick 이 마지막 인자로 SettingEnv(./env.ts)를 받는다. 원본은 그 안에서 모듈 전역 함수(alertSelect, downloadFile 등)를 불렀다.
// - CustomComponentId 는 원본에서 `keyof typeof customComponents`(Record<string, ...> 라 string)였다. 이름만 데이터에 두고 이름→화면 함수 표는 src/view/Setting/customComponents.ts 에 있다.
import type { Database } from '../../domain/database'
import type { LLMModel } from '../../engine/llm/catalog/types'
import type { SettingEnv } from './env'

// 원본: reference/src/ts/setting/customComponents.ts:49-52 (CustomComponentId)
export type CustomComponentId = string

// 원본: reference/src/ts/setting/customComponents.ts:57-60 (CustomComponentProps)
export interface CustomComponentProps {
    /** Any additional props to pass to the component */
    [key: string]: unknown
}

/**
 * Context passed to condition functions for visibility checks
 */
// 원본: reference/src/ts/setting/types.ts:13-17
// condition 의 반환 형은 원본에서 boolean 이다. 이 저장소의 Database 에서는 선택 필드(예: autoScrollToNewMessage)를 그대로 돌려주는 조건이 있어 boolean | undefined 로 넓혔다(참·거짓으로 쓰는 쪽은 같다).
export interface SettingContext {
    db: Database
    modelInfo: LLMModel
    subModelInfo: LLMModel
    // 원본의 모듈 전역 langState (reference/src/ts/setting/languageSettingsData.svelte.ts:18). 세션의 langState 스토어 값이다.
    langState: { changed: boolean }
}

/**
 * Supported setting input types
 */
// 원본: reference/src/ts/setting/types.ts:22-34
export type SettingType =
    | 'check'      // Checkbox (CheckInput)
    | 'text'       // Text input (TextInput)
    | 'number'     // Number input (NumberInput)
    | 'textarea'   // Multiline text (TextAreaInput)
    | 'slider'     // Slider (SliderInput)
    | 'select'     // Dropdown (SelectInput)
    | 'segmented'  // Sliding segmented control (SegmentedControl)
    | 'color'      // Color picker (ColorInput)
    | 'header'     // Section header (h2, span, warning)
    | 'button'     // Action button (Button)
    | 'accordion'  // Collapsible section (Accordion)
    | 'custom'     // Custom component from registry

/**
 * Select option for dropdown
 */
// 원본: reference/src/ts/setting/types.ts:39-46
export interface SelectOption {
    value: string
    label?: string
    /** i18n key for translation — takes precedence over label */
    labelKey?: string
    /** Optional condition — when provided, the option is only shown if this returns true */
    condition?: (ctx: SettingContext) => boolean | undefined
}

/**
 * Segment option for sliding segmented control
 */
// 원본: reference/src/ts/setting/types.ts:51-58
export interface SegmentOption {
    value: string | number
    label?: string
    /** i18n key for translation — takes precedence over label */
    labelKey?: string
    /** Optional condition — when provided, the option is only shown if this returns true */
    condition?: (ctx: SettingContext) => boolean | undefined
}

/**
 * Type-specific options for setting items
 */
// 원본: reference/src/ts/setting/types.ts:63-93
export interface SettingOptions {
    // number, slider
    min?: number
    max?: number
    step?: number
    fixed?: number         // Decimal places for slider
    disableable?: boolean  // Allow -1000 to disable
    customText?: string | ((value: number) => string) // Custom display text for slider
    multiple?: number      // Multiplier for display value
    nullable?: boolean     // Allow null for color inputs

    // select
    selectOptions?: SelectOption[]
    // 고를 수 있는 목록에서 뺀 제외 기능의 값. 데이터에 이 값이 있으면 선택지 재설정(optionReset)이 바꾸지 않는다(판별 분기는 남긴다). AGENTS.md 제외하는 기능
    excludedValues?: string[]

    // segmented control
    segmentOptions?: SegmentOption[]

    // text, textarea
    placeholder?: string
    hideText?: boolean     // For password-like inputs
    inputClassName?: string
    marginBottom?: boolean

    // button
    onClick?: (env: SettingEnv) => void | Promise<void>

    // header
    level?: 'h2' | 'span' | 'warning'

    // accordion
    styled?: boolean        // Use styled accordion
    children?: SettingItem[] // Nested items inside accordion
}

/**
 * Single setting item definition
 */
// 원본: reference/src/ts/setting/types.ts:98-171
export interface SettingItem {
    /** Unique identifier for this setting */
    id: string

    /** UI component type */
    type: SettingType

    /** Language key for label (language.xxx) */
    labelKey?: string

    /** Fallback label if language key doesn't exist */
    fallbackLabel?: string

    /** Key for help tooltip lookup in language.help */
    helpKey?: string

    /** If true, the help icon will show as unrecommended (triangle warning icon) */
    helpUnrecommended?: boolean

    /** If true, shows an additional experimental marker (flask icon) */
    showExperimental?: boolean

    /**
     * Database key for binding (DBState.db.xxx)
     * Only for input types (check, text, number, textarea, slider, select, color)
     */
    bindKey?: keyof Database

    /**
     * Path for nested object binding (e.g., 'ooba.top_p')
     * Use when binding to nested properties like DBState.db.ooba.top_p
     * Takes precedence over bindKey if both are specified
     */
    bindPath?: string

    /**
     * Condition function for visibility
     * Return true to show, false to hide
     * @param ctx - Contains db, modelInfo, and subModelInfo
     */
    condition?: (ctx: SettingContext) => boolean | undefined

    /** Type-specific options */
    options?: SettingOptions

    /** Search keywords for future search feature */
    keywords?: string[]

    /** Custom CSS classes for the main container or label */
    classes?: string

    /** Custom CSS classes for wrapper around label + input controls */
    containerClasses?: string

    /**
     * Component ID for custom components (type: 'custom')
     * Must be a key in customComponents registry
     */
    componentId?: CustomComponentId

    /**
     * Props to pass to custom component
     */
    componentProps?: CustomComponentProps

    /**
     * Optional getter function for the setting's value.
     */
    getValue?: (db: Database, ctx?: SettingContext) => any

    /**
     * Optional setter function for the setting's value.
     */
    setValue?: (db: Database, val: any, ctx?: SettingContext) => void

    /**
     * Optional callback fired when the value changes (useful for side-effects like CSS updates)
     */
    onChange?: (val: any, ctx: SettingContext, env: SettingEnv) => void | Promise<void>
}

/**
 * Category definition for grouping settings
 */
// 원본: reference/src/ts/setting/types.ts:176-181
export interface SettingCategory {
    id: string
    labelKey: string
    icon?: string
    items: SettingItem[]
}
