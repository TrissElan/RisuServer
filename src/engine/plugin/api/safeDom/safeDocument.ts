// 플러그인에 돌려주는 문서 감싸개. 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:384-415 (SafeDocument)
import type { PluginUiRef } from '../../../../ports/pluginUi'
import type { SafeDomEnv } from './env'
import { SafeElement } from './safeElement'
import { tagWhitelist } from './tagWhitelist'

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:384-415 (SafeDocument)
export class SafeDocument extends SafeElement {
    __classType = 'REMOTE_REQUIRED' as const;
    #env: SafeDomEnv;

    protected constructor(env: SafeDomEnv, documentElement: PluginUiRef) {
        // document-level events (including viewport scroll) are bound to the Document
        super(env, documentElement, { kind: 'document' });
        this.#env = env;
    }

    // 원본: v3.svelte.ts:386-389 (new SafeDocument(document))
    static async open(env: SafeDomEnv): Promise<SafeDocument> {
        const documentElement = await env.ui.documentElement()
        await SafeElement.assertAccessible(env, documentElement)
        return new SafeDocument(env, documentElement)
    }

    // 원본: v3.svelte.ts:390-400
    async createElement(tagName: string): Promise<SafeElement> {
        if(!tagWhitelist.includes(tagName.toLowerCase())) {
            this.#env.logger.warn(`Creation of <${tagName}> elements is restricted. Creating a <div> instead.`);
            tagName = 'div';
        }
        if(tagName.toLowerCase() === 'a'){
            this.#env.logger.warn(`<a> can be created but href attribute cannot be set directly for security reasons. Use .createAnchorElement(href: string) to create safe anchor elements.`);
        }
        const element = await this.#env.ui.createElement(tagName);
        return SafeElement.create(this.#env, element);
    }
    // 원본: v3.svelte.ts:401-414
    async createAnchorElement(href: string): Promise<SafeElement> {
        const anchor = await this.#env.ui.createElement('a');
        try {
            const url = new URL(href);
            if(url.protocol !== 'http:' && url.protocol !== 'https:'){
                throw new Error("Invalid protocol");
            }
            await this.#env.ui.setAttribute(anchor, 'href', url.toString());
        } catch (error) {
            this.#env.logger.warn(`Invalid URL provided for anchor element: ${href}. Setting href to '#' instead.`);
            await this.#env.ui.setAttribute(anchor, 'href', '#');
        }
        return SafeElement.create(this.#env, anchor);
    }
}
