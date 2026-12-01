// 플러그인끼리의 채널 API: addPluginChannelListener, postPluginChannelMessage.
import type { PluginApiContext } from './context'

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1470-1504
export function createChannelApi(ctx: PluginApiContext) {
    const { deps, plugin } = ctx
    const pluginChannel = deps.registry.pluginChannel
    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1470-1475
        addPluginChannelListener: (channelName: string, callback: Function) => {
            pluginChannel.set(plugin.name + channelName, callback);
            ctx.addUnloadCallback(() => {
                pluginChannel.delete(plugin.name + channelName);
            })
        },
        // 원본: v3.svelte.ts:1476-1504
        postPluginChannelMessage: (pluginName: string, channelName: string, message: any) => {

            const currentPluginName = plugin.name;
            const receiverPlugin = deps.getDatabase().plugins.find(p => p.name === pluginName);

            if(!receiverPlugin){
                deps.logger.warn(`[RisuAI Plugin: ${currentPluginName}] Attempted to send message to non-existent plugin '${pluginName}' on channel '${channelName}'.`);
                return;
            }

            if(!receiverPlugin.allowedIPC?.includes(currentPluginName)){
                deps.logger.warn(`[RisuAI Plugin: ${currentPluginName}] Attempted to send message to plugin '${pluginName}' but receiver plugin does not allow IPC communication from this plugin. declare //@allowed-ipc ${currentPluginName} in the reciver plugin script to allow IPC communication.`);
                return;
            }

            if(!plugin.allowedIPC?.includes(receiverPlugin.name)){
                deps.logger.warn(`[RisuAI Plugin: ${currentPluginName}] Attempted to send message to plugin '${pluginName}' but the sender plugin does not allow IPC communication to this plugin. declare //@allowed-ipc ${receiverPlugin.name} in the sender plugin script to allow IPC communication.`);
                return;
            }


            const callback = pluginChannel.get(pluginName + channelName);
            if(callback){
                const result = callback(message, {
                    sender: currentPluginName,
                    channel: channelName
                });
                // 원본은 반환값을 버린다. 서버에서는 거부된 약속이 처리되지 않은 거절로 남아 프로세스를 죽이지 않게 기록만 한다.
                if(result && typeof result.catch === 'function'){
                    result.catch((error: unknown) => deps.logger.error(`[RisuAI Plugin: ${pluginName}] channel callback failed:`, error))
                }
            }
        },
    }
}
