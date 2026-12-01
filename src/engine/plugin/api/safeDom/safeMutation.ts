// 변화 관찰자와 변화 기록. 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:417-522
import type { PluginUiMutationObserverInit, PluginUiMutationRecord } from '../../../../ports/pluginUi'
import type { SafeDomEnv } from './env'
import { SafeClassArray } from './safeClassArray'
import { SafeElement } from './safeElement'

// 원본: v3.svelte.ts:441-465 (SafeMutationRecord)
export class SafeMutationRecord{
    __classType = 'REMOTE_REQUIRED' as const;
    #type: string;
    #target: SafeElement;
    #addedNodes: SafeClassArray<SafeElement>;
    #removedNodes: SafeClassArray<SafeElement>;
    constructor(type: string, target: SafeElement, addedNodes: SafeElement[], removedNodes: SafeElement[]) {
        this.#type = type;
        this.#target = target;
        this.#addedNodes = new SafeClassArray<SafeElement>(addedNodes);
        this.#removedNodes = new SafeClassArray<SafeElement>(removedNodes);
    }
    getType(): string {
        return this.#type;
    }
    getTarget(): SafeElement {
        return this.#target;
    }
    getAddedNodes(): SafeClassArray<SafeElement> {
        return this.#addedNodes;
    }
    getRemovedNodes(): SafeClassArray<SafeElement> {
        return this.#removedNodes;
    }
}

// 원본: v3.svelte.ts:467
export type SafeMutationCallback = (mutations: SafeClassArray<SafeMutationRecord>) => void;

// 원본: v3.svelte.ts:469-522 (SafeMutationObserver)
export class SafeMutationObserver {
    #env: SafeDomEnv;
    // 브라우저 쪽 관찰자를 가리키는 id. 원본의 new MutationObserver 자리이다.
    #observerId: string;
    #callback: SafeMutationCallback;
    __classType = 'REMOTE_REQUIRED' as const;
    constructor(env: SafeDomEnv, callback: SafeMutationCallback) {
        this.#env = env;
        this.#observerId = env.ids.uuid();
        this.#callback = callback;
    }

    // 원본: v3.svelte.ts:473-505 (MutationObserver 의 콜백 본문)
    async #handle(mutations: PluginUiMutationRecord[]) {
        const safeMutations: { type: string, target: SafeElement, addedNodes: SafeElement[], removedNodes: SafeElement[] }[] = []
        for(const mutation of mutations){
            const added: SafeElement[] = []
            for(const ref of mutation.addedNodes){
                added.push(await SafeElement.create(this.#env, ref))
            }
            const removed: SafeElement[] = []
            for(const ref of mutation.removedNodes){
                removed.push(await SafeElement.create(this.#env, ref))
            }
            safeMutations.push({
                type: mutation.type,
                target: await SafeElement.create(this.#env, mutation.target),
                addedNodes: added,
                removedNodes: removed,
            })
        }

        const safeClassed = new SafeClassArray<SafeMutationRecord>([]);
        for(const record of safeMutations){
            safeClassed.push(new SafeMutationRecord(
                record.type,
                record.target,
                record.addedNodes,
                record.removedNodes,
            ));
        }
        this.#callback(safeClassed);
    }

    // 원본: v3.svelte.ts:508-516
    async observe(element:SafeElement, options: PluginUiMutationObserverInit) {
        const identifier = this.#env.ids.uuid();
        await element.setAttribute('x-identifier', identifier);
        const rawElement = await this.#env.ui.documentQuerySelector(`[x-identifier="${identifier}"]`);
        if(rawElement){
            await this.#env.ui.observeMutations(this.#observerId, rawElement, options, (records) => {
                // 원본의 콜백은 브라우저 안에서 불렸다. 여기서 던진 오류는 서버가 죽지 않도록 기록만 한다.
                this.#handle(records).catch((error: unknown) => this.#env.logger.error('Plugin mutation callback failed:', error))
            });
            await element.setAttribute('x-identifier', '');
        }
    }

    // 원본: v3.svelte.ts:518-520
    async disconnect() {
        await this.#env.ui.disconnectMutationObserver(this.#observerId);
    }

}
