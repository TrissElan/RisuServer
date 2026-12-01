// 플러그인이 화면에 등록하는 메뉴와 채팅 패널의 모양.

// 원본: reference/src/ts/stores.svelte.ts:125-131
export type MenuDef = {
    name: string,
    icon: string,
    iconType: 'html' | 'img' | 'none',
    callback: any,
    id: string,
}

// 원본: reference/src/ts/stores.svelte.ts:133-138
export type ChatPanelDef = {
    id: string,
    pluginName: string,
    html: string,
    className?: string,
}
