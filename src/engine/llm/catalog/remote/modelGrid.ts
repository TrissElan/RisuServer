// 모델 고르는 격자 화면이 쓰는 항목 모양.

// 원본: reference/src/ts/model/modelGrid.ts:2-12
/** Normalized model item for the generic ModelGrid component */
export type ModelGridItem = {
    id: string
    displayName: string
    providerName: string
    description: string
    context_length: number
    /** Used for price-sort; use Infinity when price is unknown */
    sortPrice: number
    /** Price rows to display on the card, e.g. [{label:'In', value:'$1.00'}] */
    prices: { label: string; value: string }[]
}

// 원본: reference/src/ts/model/modelGrid.ts:15-19
/** Pinned/special entries shown above the main list, unaffected by search/sort */
export type ModelGridPinnedItem = {
    id: string
    displayName: string
    providerName: string
}
