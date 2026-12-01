// AI 요청·채팅 보내기 API: runLLMModel, sendChat.
import type { OpenAIChat } from '../../../domain/chat'
import type { ModelModeExtended } from '../../contracts/llmRequest'
import type { PluginApiContext } from './context'

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1401-1469
export function createChatApi(ctx: PluginApiContext) {
    const { deps } = ctx
    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1401-1421
        runLLMModel: async (options: {
            mode: ModelModeExtended
            messages: OpenAIChat[]
            staticModel?: string
            allowPlugins?: boolean
        }) => {
            return deps.requestChatDataMain({
                formated: options.messages,
                bias: {},
                staticModel: options.staticModel,

                // Calls into plugin-provided models are blocked by default to
                // guard against accidental IPC loops between provider plugins.
                // Plugin authors who need to reach the user's plugin-supplied
                // main or auxiliary model (e.g. a TTS preprocessor that
                // rewrites text with the configured otherAx model) can opt in
                // explicitly with `allowPlugins: true`, accepting responsibility
                // for avoiding provider-to-provider call loops.
                blockPlugins: !options.allowPlugins,
            }, options.mode)
        },
        // 원본: v3.svelte.ts:1422-1469
        sendChat: async (message: string) => {
            const conf = await ctx.getPermission('sendChat');
            if(!conf){
                return false;
            }

            if(typeof message !== 'string'){
                throw new Error("Message must be a string");
            }

            if(deps.stores.doingChat.get()){
                throw new Error("A chat is already in progress");
            }

            if(deps.getModelInfo(deps.getDatabase().aiModel).id.startsWith('pluginmodel:::')){
                // Executing plugin provider is block because it can be used for loopholes for ipc right now.
                throw new Error("Sending chat with plugin-based model is currently blocked");
            }

            const charId = deps.stores.selectedCharID.get();
            const char = deps.getDatabase().characters[charId];
            if(!char){
                throw new Error("No character selected");
            }

            const chat = char.chats[char.chatPage];
            if(!chat){
                throw new Error("No active chat found");
            }

            if(message){
                chat.message.push({
                    role: 'user',
                    data: message,
                    time: deps.clock.now(),
                });
            }

            try {
                await deps.sendChat(-1, {});
            } finally {
                // Plugin API path does not pass through the UI unlock logic,
                // so release doingChat here on both success and failure.
                deps.stores.doingChat.set(false);
            }

            return true;
        },
    }
}
