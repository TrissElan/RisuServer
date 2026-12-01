// 공급자·정규식 처리기·교체기·채팅 리스너 등록 API:
// addProvider, addRisuScriptHandler, removeRisuScriptHandler, addRisuReplacer, removeRisuReplacer, addRisuChatListener, removeRisuChatListener.
import { LLMFlags, LLMFormat, LLMTokenizer } from '../../../domain/llm'
import { runWithPluginPermission } from '../permission/permissionCache'
import type { PluginProviderResult, PluginV2ProviderArgument, PluginV2ProviderOptions } from '../../contracts/plugin'
import type { PluginApiContext } from './context'
import type { PluginProviderModel } from './deps'

// 원본: reference/src/ts/model/types.ts:40 (LLMProvider.AsIs)
const LLM_PROVIDER_AS_IS = 4

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:594-596
export type PluginV3ProviderOptions = PluginV2ProviderOptions & {
    model?: Partial<PluginProviderModel>
}

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:732-767, 780-801; reference/src/ts/plugins/plugins.svelte.ts:525-572
export function createRegistrationApi(ctx: PluginApiContext) {
    const { deps, plugin } = ctx
    const pluginV2 = deps.registry.pluginV2

    // 원본: reference/src/ts/plugins/plugins.svelte.ts:525-532 (oldApis.addRisuScriptHandler)
    const addRisuScriptHandler = (name: string, func: Function) => {
        const set = (pluginV2 as any)['edit' + name]
        if (set) {
            set.add(func)
        }
        else {
            throw (`script handler named ${name} not found`)
        }
    }
    // 원본: plugins.svelte.ts:533-540 (oldApis.removeRisuScriptHandler)
    const removeRisuScriptHandler = (name: string, func: Function) => {
        const set = (pluginV2 as any)['edit' + name]
        if (set) {
            set.delete(func)
        }
        else {
            throw (`script handler named ${name} not found`)
        }
    }
    // 원본: plugins.svelte.ts:541-548 (oldApis.addRisuReplacer)
    const legacyAddRisuReplacer = (name: string, func: Function) => {
        const set = (pluginV2 as any)['replacer' + name]
        if (set) {
            set.add(func)
        }
        else {
            throw (`replacer handler named ${name} not found`)
        }
    }
    // 원본: plugins.svelte.ts:549-556 (oldApis.removeRisuReplacer)
    const removeRisuReplacer = (name: string, func: Function) => {
        const set = (pluginV2 as any)['replacer' + name]
        if (set) {
            set.delete(func)
        }
        else {
            throw (`replacer handler named ${name} not found`)
        }
    }
    // 원본: plugins.svelte.ts:557-564 (oldApis.addRisuChatListener)
    const legacyAddRisuChatListener = (mode: string, func: Function) => {
        if (mode === 'output') {
            pluginV2.chatOutput.add(func as any)
        }
        else {
            throw (`chat listener mode ${mode} not found`)
        }
    }
    // 원본: plugins.svelte.ts:565-572 (oldApis.removeRisuChatListener)
    const removeRisuChatListener = (mode: string, func: Function) => {
        if (mode === 'output') {
            pluginV2.chatOutput.delete(func as any)
        }
        else {
            throw (`chat listener mode ${mode} not found`)
        }
    }

    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:732-767
        addProvider: (name: string, func: (arg: PluginV2ProviderArgument, abortSignal?: AbortSignal) => Promise<PluginProviderResult>, options?: PluginV3ProviderOptions) => {
            deps.logger.warn(`[WARN] addProvider is a powerful API that can potentially be unsafe if used incorrectly. addProvider's functionality might be limited or changed in future updates to ensure security. please use other APIs if possible.`);
            let provs = deps.registry.customProviderStore.get()
            provs.push(name)
            const providerFn = (arg: PluginV2ProviderArgument, abortSignal?: AbortSignal) => {
                return runWithPluginPermission(
                    () => ctx.getPermission('provider', 'periodically'),
                    async () => {
                        //mode is overridden to v3, due to vulnerabilities using mode.
                        //Alternative to mode will be added in future
                        arg.mode = 'v3'
                        return func(arg, abortSignal);
                    },
                    {
                        success: false,
                        content: deps.getLanguage().providerPermissionDenied,
                    } as PluginProviderResult,
                )
            }
            pluginV2.providers.set(name, providerFn)
            const providerOption = options ?? {}
            pluginV2.providerOptions.set(name, providerOption)
            deps.registry.customProviderStore.set(provs)

            const modelData:PluginProviderModel = {
                id: `pluginmodel:::${name}`,
                name: options?.model?.name ?? name,
                shortName: options?.model?.shortName ?? name,
                fullName: options?.model?.fullName ?? name,
                internalID: options?.model?.internalID ?? `pluginmodel:::${name}`,
                provider: LLM_PROVIDER_AS_IS,
                format: LLMFormat.Plugin,
                flags: options?.model?.flags ?? [LLMFlags.hasFullSystemPrompt],
                parameters: options?.model?.parameters ?? ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'repetition_penalty', 'min_p', 'top_a', 'top_k', 'thinking_tokens'],
                tokenizer:options?.model?.tokenizer ??  LLMTokenizer.Unknown
            }
            deps.registry.customV3ProviderMetaStore.push(modelData);

            // 원본: 없음 — 플러그인 프로세스가 스스로 끝났을 때만 공급자를 걷는다. 같은 이름을 다른 플러그인이 다시 등록했으면 건드리지 않는다.
            ctx.addExitCallback(() => {
                const owned = pluginV2.providers.get(name) === providerFn
                if (owned) {
                    pluginV2.providers.delete(name)
                    // 지운 뒤에는 그 이름의 공급자가 없으므로 이름 목록에서도 그 이름을 전부 뺀다.
                    const names = deps.registry.customProviderStore.get()
                    if (names.includes(name)) deps.registry.customProviderStore.set(names.filter((n) => n !== name))
                }
                if (pluginV2.providerOptions.get(name) === providerOption) pluginV2.providerOptions.delete(name)
                const metaIndex = deps.registry.customV3ProviderMetaStore.indexOf(modelData)
                if (metaIndex !== -1) deps.registry.customV3ProviderMetaStore.splice(metaIndex, 1)
            })
        },
        // 원본: v3.svelte.ts:780-781. 스스로 끝났을 때만 걷는다(평소 내릴 때는 원본대로 걷지 않는다).
        addRisuScriptHandler: (name: string, func: Function) => {
            addRisuScriptHandler(name, func)
            ctx.addExitCallback(() => removeRisuScriptHandler(name, func))
        },
        removeRisuScriptHandler,
        // 원본: v3.svelte.ts:782-790
        addRisuReplacer: async (name:string,func:Function) => {
            //permission check for replacer
            const conf = await ctx.getPermission('replacer', 'periodically');
            if(!conf){
                return;
            }
            legacyAddRisuReplacer(name, func);
            ctx.addUnloadCallback(() => removeRisuReplacer(name, func));
        },
        // 원본: v3.svelte.ts:791
        removeRisuReplacer,
        // 원본: v3.svelte.ts:792-800
        addRisuChatListener: async (mode:'output', func:Function) => {
            //permission check, lets use same as replacer
            const conf = await ctx.getPermission('replacer', 'periodically');
            if(!conf){
                return;
            }
            legacyAddRisuChatListener(mode, func);
            ctx.addUnloadCallback(() => removeRisuChatListener(mode, func));
        },
        // 원본: v3.svelte.ts:801
        removeRisuChatListener,
    }
}
