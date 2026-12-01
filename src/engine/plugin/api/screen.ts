// 화면 API: showContainer, hideContainer, getRootDocument, registerSetting, registerButton, setChatPanel, unregisterUIPart, createMutationObserver.
// 브라우저 DOM 을 만지는 것(showContainer, hideContainer, getRootDocument, createMutationObserver)은 PluginUi 포트로 간다.
// 메뉴·버튼·채팅 패널 등록은 원본에서도 스토어 배열을 고치는 일이다. 서버의 세션 상태(deps.stores)를 고치고 브라우저를 거치지 않는다.
import type { MenuDef } from '../../../domain/pluginUi'
import type { PluginApiContext } from './context'
import type { SafeDomEnv } from './safeDom/env'
import { SafeDocument } from './safeDom/safeDocument'
import { SafeMutationObserver, type SafeMutationCallback } from './safeDom/safeMutation'

// 원본: 없음 — 원본은 브라우저 전역(document, DOMPurify, v4, pluginEventListeners)을 그대로 썼다(reference/src/ts/plugins/apiV3/v3.svelte.ts:63-69). 서버판은 이것들을 SafeDomEnv 로 모아 넘긴다
export function createSafeDomEnv(ctx: PluginApiContext): SafeDomEnv {
    return {
        ui: ctx.deps.ui,
        sanitize: ctx.deps.sanitize,
        ids: ctx.deps.ids,
        random: ctx.deps.random,
        logger: ctx.deps.logger,
        eventListeners: ctx.runtime.eventListeners,
        addExitCallback: ctx.addExitCallback,
    }
}

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:533-555, 1048-1122, 1150-1286
export function createScreenApi(ctx: PluginApiContext) {
    const { deps, plugin } = ctx
    const stores = deps.stores
    const env = createSafeDomEnv(ctx)

    // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:533-540
    const makeMenuUnloadCallback = (menuId:string, menuStore: MenuDef[]) =>{
        return () => {
            const index = menuStore.findIndex(item => item.id === menuId);
            if(index !== -1){
                menuStore.splice(index, 1);
            }
        }
    }

    // 원본: v3.svelte.ts:542-547
    const removeChatPanel = (id: string) => {
        const index = stores.chatPanelStore.findIndex(item => item.id === id);
        if(index !== -1){
            stores.chatPanelStore.splice(index, 1);
        }
    }

    // 원본: v3.svelte.ts:549-555
    const removePluginChatPanels = (pluginName: string) => {
        for(let i = stores.chatPanelStore.length - 1; i >= 0; i--){
            if(stores.chatPanelStore[i].pluginName === pluginName){
                stores.chatPanelStore.splice(i, 1);
            }
        }
    }

    return {
        // 원본: v3.svelte.ts:1048-1075
        showContainer: async (
            //more types may be added in future
            type: 'fullscreen' = 'fullscreen'
        ) => {
            await deps.ui.showContainer(plugin.name, type);
        },
        // 원본: v3.svelte.ts:1076-1078
        hideContainer: async () => {
            await deps.ui.hideContainer(plugin.name);
        },
        // 원본: v3.svelte.ts:1079-1085
        getRootDocument: async () => {
            const conf = await ctx.getPermission('mainDom');
            if(!conf){
                return null;
            }
            return SafeDocument.open(env);
        },
        // 원본: v3.svelte.ts:1086-1122
        registerSetting: (
            name:string,
            callback: any,
            icon:string = '',
            iconType:'html'|'img'|'none' = 'none',
            id?:string
        ) => {
            if(iconType !== 'html' && iconType !== 'img' && iconType !== 'none'){
                throw new Error("iconType must be 'html', 'img' or 'none'");
            }
            if(typeof name !== 'string' || name.trim() === ''){
                throw new Error("name must be a non-empty string");
            }
            const menuId = id || deps.ids.uuid()
            const menuDef:MenuDef = {
                id: menuId,
                name,
                icon,
                iconType,
                callback
            }
            const existingIndex = stores.additionalSettingsMenu.findIndex(item => item.id === menuId)
            if(existingIndex !== -1){
                stores.additionalSettingsMenu[existingIndex] = menuDef
                ctx.addUnloadCallback(
                    makeMenuUnloadCallback(menuId, stores.additionalSettingsMenu)
                )
                return {id: menuId}
            }
            stores.additionalSettingsMenu.push(menuDef)
            ctx.addUnloadCallback(
                makeMenuUnloadCallback(menuId, stores.additionalSettingsMenu)
            )
            return {id: menuId};
        },
        // 원본: v3.svelte.ts:1150-1223
        registerButton: (
            arg: {
                name: string,
                icon: string,
                iconType: 'html'|'img'|'none',
                location?: 'action'|'chat'|'hamburger',
                id?: string
            },
            callback: () => void
        ) => {
            let { name, icon, iconType, location, id: providedId } = arg;
            location = location || 'action';
            if(iconType !== 'html' && iconType !== 'img' && iconType !== 'none'){
                throw new Error("iconType must be 'html', 'img' or 'none'");
            }
            if(typeof name !== 'string' || name.trim() === ''){
                throw new Error("name must be a non-empty string");
            }
            if(typeof icon !== 'string'){
                throw new Error("icon must be a string");
            }
            const id = providedId || deps.ids.uuid()
            const menuDef:MenuDef = {
                name,
                icon,
                iconType,
                callback,
                id
            }

            const buttonStores = [stores.additionalFloatingActionButtons, stores.additionalHamburgerMenu, stores.additionalChatMenu]
            for(const store of buttonStores){
                const existingIndex = store.findIndex(item => item.id === id)
                if(existingIndex !== -1){
                    store[existingIndex] = menuDef
                    ctx.addUnloadCallback(
                        makeMenuUnloadCallback(id, store)
                    )
                    return {id}
                }
            }

            switch(location){
                case 'action':{
                    stores.additionalFloatingActionButtons.push(menuDef)
                    ctx.addUnloadCallback(
                        makeMenuUnloadCallback(menuDef.id, stores.additionalFloatingActionButtons)
                    )
                    break
                }
                case 'hamburger':{
                    stores.additionalHamburgerMenu.push(menuDef)
                    ctx.addUnloadCallback(
                        makeMenuUnloadCallback(menuDef.id, stores.additionalHamburgerMenu)
                    )
                    break
                }
                case 'chat':{
                    stores.additionalChatMenu.push(menuDef)
                    ctx.addUnloadCallback(
                        makeMenuUnloadCallback(menuDef.id, stores.additionalChatMenu)
                    )
                    break
                }
                default:{
                    throw new Error("Invalid location for button")
                }
            }
            return {id};
        },
        // 원본: v3.svelte.ts:1224-1260
        setChatPanel: (
            content: string | null,
            options: {
                id?: string,
                className?: string,
            } = {}
        ) => {
            const id = options.id || `${plugin.name}:default`;

            if(content === null || content === ''){
                removeChatPanel(id);
                return {id};
            }

            if(typeof content !== 'string'){
                throw new Error("content must be a string or null");
            }

            const panel = {
                id,
                pluginName: plugin.name,
                html: deps.sanitize(content),
                className: typeof options.className === 'string'
                    ? deps.sanitize(options.className, {ALLOWED_TAGS: [], ALLOWED_ATTR: []})
                    : undefined,
            }

            const existingIndex = stores.chatPanelStore.findIndex(item => item.id === id);
            if(existingIndex !== -1){
                stores.chatPanelStore[existingIndex] = panel;
            }
            else{
                stores.chatPanelStore.push(panel);
            }
            ctx.addUnloadCallback(() => removePluginChatPanels(plugin.name));
            return {id};
        },
        // 원본: v3.svelte.ts:1263-1276
        unregisterUIPart: (id: string) => {
            const removeFromMenuStore = (menuStore: MenuDef[]) => {
                const index = menuStore.findIndex(item => item.id === id);
                if(index !== -1){
                    menuStore.splice(index, 1);
                }
            }

            removeFromMenuStore(stores.additionalSettingsMenu);
            removeFromMenuStore(stores.additionalFloatingActionButtons);
            removeFromMenuStore(stores.additionalHamburgerMenu);
            removeFromMenuStore(stores.additionalChatMenu);
            removeChatPanel(id);
        },
        // 원본: v3.svelte.ts:1280-1286
        createMutationObserver(callback: SafeMutationCallback): SafeMutationObserver {
            const observer = new SafeMutationObserver(env, callback)
            ctx.addUnloadCallback(() => {
                // 브라우저가 없어 내리지 못해도 플러그인을 내리는 흐름을 막지 않는다
                observer.disconnect().catch((error: unknown) => deps.logger.warn(`[RisuAI Plugin: ${plugin.name}] failed to disconnect mutation observer:`, error))
            })
            return observer
        },
    }
}
