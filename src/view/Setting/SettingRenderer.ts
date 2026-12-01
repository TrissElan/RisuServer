// 원본: reference/src/lib/Setting/SettingRenderer.svelte
//
// 항목 목록을 조건(checkCondition)에 맞는 것만, 종류(settingRegistry)에 따라 Wrapper 로 그린다. 항목 데이터는 src/app/setting(settingCatalogFor(ctx.language) 로 얻는다)에 있다.
//
// props
//   items          그릴 항목 목록(원본 그대로)
//   modelInfo      원본의 선택 prop. 없으면 DB 의 aiModel 로 얻는다(원본 $derived). ctx.services.getModelInfo 를 쓴다.
//   subModelInfo   같은 방식으로 DB 의 subModel
//   instance       서버만 쓰는 prop. 이 목록의 영역 id 에 붙는 식별자. 주지 않으면 첫 항목의 id 이다(항목 목록마다 첫 항목이 다르다).
//                  한 화면에 같은 첫 항목의 목록이 둘 있으면 영역 id 가 겹쳐 던지므로 그때 서로 다른 값을 준다.
//
// 영역: 목록 하나가 영역 하나이다. DB(dep.db)와 세션의 langState(조건이 읽는 langState.changed)가 바뀌면 다시 그린다.
// 항목의 조건(SettingContext)은 { db, modelInfo, subModelInfo, langState } 이다(src/app/setting/types.ts).
import { dep, EMPTY, html, regionId } from '../core'
import type { Component } from '../core'
import type { LLMModel } from '../../engine/llm/catalog/types'
import type { Database } from '../../domain/database'
import type { SettingContext, SettingItem } from '../../app/setting/types'
import { checkCondition } from '../../app/setting/utils'
import { settingRegistry } from './settingRegistry'

export const SETTING_RENDERER = 'lib/Setting/SettingRenderer.svelte'

export interface SettingRendererProps {
    items: SettingItem[]
    modelInfo?: LLMModel
    subModelInfo?: LLMModel
    instance?: string
}

// 영역 id 에 쓸 수 있는 글자만 남긴다(항목 번호는 'params.maxContext' 처럼 글자, 숫자, 점이다. 그 밖의 글자는 % 꼴로 바꾼다).
function safeInstance(value: string): string {
    return encodeURIComponent(value).replace(/[!'()*~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
}

export const SettingRenderer: Component<SettingRendererProps> = async (props, ctx) => {
    const { items, modelInfo, subModelInfo } = props
    const instance = safeInstance(props.instance ?? items[0]?.id ?? 'empty')
    return ctx.region(regionId(SETTING_RENDERER, instance), [dep.db, dep.session('langState')], async (c) => {
        const db = (c.getDatabase() ?? {}) as Database
        // 원본: SettingRenderer.svelte:16-24
        const settingContext: SettingContext = {
            db,
            modelInfo: modelInfo ?? c.services.getModelInfo(db.aiModel),
            subModelInfo: subModelInfo ?? c.services.getModelInfo(db.subModel),
            langState: c.stores.langState,
        }
        const renderItems = (children: SettingItem[]) => SettingRenderer({ items: children, modelInfo: settingContext.modelInfo, subModelInfo: settingContext.subModelInfo }, c)
        const parts = await Promise.all(items.map(async (item) => {
            if (!checkCondition(item, settingContext)) {
                return EMPTY
            }
            const Wrapper = settingRegistry[item.type]
            if (Wrapper) {
                return Wrapper({ item, ctx: settingContext, renderItems }, c)
            }
            return html`<div class="text-draculared text-xs mt-2">Unknown setting type: ${item.type}</div>`
        }))
        return html`${parts}`
    })
}
