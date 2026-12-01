// 플러그인에 돌려주는 요소 감싸개. 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:71-382 (SafeElement)
// 원본은 브라우저의 HTMLElement 를 직접 감쌌다. 서버판은 브라우저의 요소를 가리키는 참조 id 를 들고, 모든 동작을 PluginUi 포트로 보낸다.
// 허용 목록 검사(x- 속성, 허용 이벤트 종류)와 HTML 거르기는 여기서 하고, 걸러진 값만 포트로 나간다.
import { sleep } from '../../../../shared/async'
import type { PluginUiEventData, PluginUiEventTarget, PluginUiListenerOptions, PluginUiRef } from '../../../../ports/pluginUi'
import type { TrackedEventListener } from '../runtime'
import type { SafeDomEnv } from './env'
import { SafeClassArray } from './safeClassArray'

// 원본: v3.svelte.ts:261-280
//allowed with unlimited
const allowedDocumentEventListeners = [
    'click',
    'dblclick',
    'contextmenu',
    'mousedown',
    'mouseup',
    'mousemove',
    'mouseover',
    'mouseleave',
    'pointercancel',
    'pointerdown',
    'pointerenter',
    'pointerleave',
    'pointermove',
    'pointerout',
    'pointerover',
    'pointerup',
    'scroll',
    'scrollend'
]

// 원본: v3.svelte.ts:284-288
//allowed, but it has fingerprinting issues,
//so it will be delayed random ms.
const allowedDelayedEventListeners = [
    'keydown',
    'keyup',
    'keypress'
]

// 원본: v3.svelte.ts:292-324 (trimEvent). 브라우저가 알려 준 이벤트에서 플러그인에 보낼 값만 남긴다.
function trimEvent(event: PluginUiEventData) {
    if(event.kind === 'mouse'){
        return {
            type: event.type,
            clientX: event.clientX,
            clientY: event.clientY,
            button: event.button,
            buttons: event.buttons,
            altKey: event.altKey,
            ctrlKey: event.ctrlKey,
            shiftKey: event.shiftKey,
            metaKey: event.metaKey,
        }
    }
    else if(event.kind === 'keyboard'){
        return {
            type: event.type,
            key: event.key,
            code: event.code,
            repeat: event.repeat,
            altKey: event.altKey,
            ctrlKey: event.ctrlKey,
            shiftKey: event.shiftKey,
            metaKey: event.metaKey,
        }
    }
    else{
        return {
            type: event.type
        }
    }
}

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:71-382 (SafeElement)
export class SafeElement {
    #env: SafeDomEnv;
    #element: PluginUiRef;
    #eventTarget: PluginUiEventTarget;  // Differs from #element for SafeDocument
    __classType = 'REMOTE_REQUIRED' as const;

    // 원본: v3.svelte.ts:76-82 (생성자). freezed 속성이 있으면 오류. 포트가 비동기라 생성자 대신 이 함수로 만든다.
    protected constructor(env: SafeDomEnv, element: PluginUiRef, eventTarget: PluginUiEventTarget) {
        this.#env = env;
        this.#element = element;
        this.#eventTarget = eventTarget;
    }

    // 원본: v3.svelte.ts:76-82
    static async create(env: SafeDomEnv, element: PluginUiRef, eventTarget?: PluginUiEventTarget): Promise<SafeElement> {
        await SafeElement.assertAccessible(env, element)
        return new SafeElement(env, element, eventTarget ?? { kind: 'element', ref: element })
    }

    // 원본: v3.svelte.ts:77-79
    protected static async assertAccessible(env: SafeDomEnv, element: PluginUiRef): Promise<void> {
        if(await env.ui.getAttribute(element, 'freezed')){
            throw new Error("This element cannot be accessed by SafeELement")
        }
    }

    public async appendChild(child: SafeElement) {
        await this.#env.ui.appendChild(this.#element, child.#element);
    }

    public async removeChild(child: SafeElement) {
        await this.#env.ui.removeChild(this.#element, child.#element);
    }

    public async replaceChild(newChild: SafeElement, oldChild: SafeElement) {
        await this.#env.ui.replaceChild(this.#element, newChild.#element, oldChild.#element);
    }

    public async replaceWith(newElement: SafeElement) {
        await this.#env.ui.replaceWith(this.#element, newElement.#element);
    }

    public async cloneNode(deep: boolean = false): Promise<SafeElement> {
        const cloned = await this.#env.ui.cloneNode(this.#element, deep);
        return SafeElement.create(this.#env, cloned);
    }

    public async prepend(child: SafeElement) {
        await this.#env.ui.prepend(this.#element, child.#element);
    }

    public async remove() {
        await this.#env.ui.remove(this.#element);
    }

    public async innerText(): Promise<string> {
        return this.#env.ui.innerText(this.#element);
    }

    public async textContent(): Promise<string | null> {
        return this.#env.ui.textContent(this.#element);
    }

    public async setTextContent(value: string) {
        await this.#env.ui.setTextContent(this.#element, value);
    }

    public async setInnerText(value: string) {
        await this.#env.ui.setInnerText(this.#element, value);
    }


    public async setAttribute(name: string, value: string) {
        if(!name.startsWith('x-')){
            throw new Error("Can only set attributes starting with 'x-' for security reasons. for other attributes, use dedicated methods.");
        }
        await this.#env.ui.setAttribute(this.#element, name, value);
    }
    public async getAttribute(name: string): Promise<string | null> {
        if(!name.startsWith('x-')){
            throw new Error("Can only get attributes starting with 'x-' for security reasons. for other attributes, use dedicated methods.");
        }
        return this.#env.ui.getAttribute(this.#element, name);
    }
    public async setStyle(property: string, value: string) {
        await this.#env.ui.setStyle(this.#element, property, value);
    }
    public async getStyle(property: string): Promise<string> {
        return this.#env.ui.getStyle(this.#element, property);
    }
    public async getStyleAttribute(): Promise<string> {
        return (await this.#env.ui.getAttribute(this.#element, 'style')) || '';
    }
    public async setStyleAttribute(value: string) {
        await this.#env.ui.setAttribute(this.#element, 'style', value);
    }
    public async addClass(className: string) {
        //
        await this.#env.ui.addClass(this.#element, className);
    }
    public async removeClass(className: string) {
        //
        await this.#env.ui.removeClass(this.#element, className);
    }
    public async setClassName(className: string){
        await this.#env.ui.setClassName(this.#element, className)
    }
    public async getClassName(){
        return this.#env.ui.getClassName(this.#element)
    }
    public async hasClass(className: string): Promise<boolean> {
        //We don't need to check the className here since we're just checking
        return this.#env.ui.hasClass(this.#element, className);
    }
    public async focus() {
        await this.#env.ui.focus(this.#element);
    }
    public async getChildren(): Promise<SafeClassArray<SafeElement>> {
        const children: SafeElement[] = [];
        for(const ref of await this.#env.ui.getChildren(this.#element)){
            children.push(await SafeElement.create(this.#env, ref));
        }
        return new SafeClassArray<SafeElement>(children);
    }
    public async getParent(): Promise<SafeElement | null> {
        const parent = await this.#env.ui.getParent(this.#element)
        if(parent) {
            return SafeElement.create(this.#env, parent);
        }
        return null;
    }
    public async getInnerHTML(): Promise<string> {
        return this.#env.ui.getInnerHTML(this.#element);
    }
    public async getOuterHTML(): Promise<string> {
        return this.#env.ui.getOuterHTML(this.#element);
    }
    public async clientHeight(): Promise<number> {
        return this.#env.ui.clientHeight(this.#element);
    }
    public async clientWidth(): Promise<number> {
        return this.#env.ui.clientWidth(this.#element);
    }
    public async clientTop(): Promise<number> {
        return this.#env.ui.clientTop(this.#element);
    }
    public async clientLeft(): Promise<number> {
        return this.#env.ui.clientLeft(this.#element);
    }
    public async nodeName(): Promise<string> {
        return this.#env.ui.nodeName(this.#element);
    }
    public async nodeType(): Promise<number> {
        return this.#env.ui.nodeType(this.#element);
    }
    public async querySelectorAll(selector: string): Promise<SafeClassArray<SafeElement>> {
        const elements: SafeElement[] = [];
        for(const ref of await this.#env.ui.querySelectorAll(this.#element, selector)){
            elements.push(await SafeElement.create(this.#env, ref));
        }
        return new SafeClassArray<SafeElement>(elements);
    }
    public async querySelector(selector: string): Promise<SafeElement | null> {
        const element = await this.#env.ui.querySelector(this.#element, selector);
        if(element){
            return SafeElement.create(this.#env, element);
        }
        return null;
    }
    public async getElementById(id: string): Promise<SafeElement | null> {
        const element = await this.querySelector('#' + id);
        return element;
    }
    public async getElementsByClassName(className: string): Promise<SafeClassArray<SafeElement>> {
        return this.querySelectorAll('.' + className);
    }
    public async getClientRects() {
        return this.#env.ui.getClientRects(this.#element);
    }
    public async getBoundingClientRect() {
        return this.#env.ui.getBoundingClientRect(this.#element);
    }
    public async setInnerHTML(value: string) {
        const san = this.#env.sanitize(value);
        await this.#env.ui.setInnerHTML(this.#element, san);
    }
    public async setOuterHTML(value: string) {
        const san = this.#env.sanitize(value);
        await this.#env.ui.setOuterHTML(this.#element, san);
    }
    public async scrollIntoView(options?: boolean | { behavior?: string, block?: string, inline?: string }) {
        await this.#env.ui.scrollIntoView(this.#element, options);
    }
    #eventIdMap = new Map<string, TrackedEventListener>()

    public async addEventListener(type:string, listener: (event: any) => void, options?: boolean | PluginUiListenerOptions):Promise<string> {
        const realOptions: PluginUiListenerOptions = typeof options === 'boolean' ? { capture: options } : options || {};

        const id = this.#env.ids.uuid()

        // 원본이 브라우저에 붙이던 리스너가 불리면 플러그인 콜백을 부른다. 콜백의 거부는 서버가 죽지 않도록 기록만 한다.
        const call = (event: PluginUiEventData) => {
            try {
                Promise.resolve(listener(trimEvent(event))).catch((error: unknown) => {
                    this.#env.logger.error(`Plugin event listener '${type}' failed:`, error)
                })
            } catch (error) {
                this.#env.logger.error(`Plugin event listener '${type}' failed:`, error)
            }
        }

        if(allowedDocumentEventListeners.includes(type)){
            const listenerId = await this.#env.ui.addEventListener(this.#eventTarget, type, realOptions, call)
            const tracked: TrackedEventListener = { listenerId };
            this.#eventIdMap.set(id, tracked);
            this.#env.eventListeners.push(tracked);
            // 원본: 없음 — 플러그인 프로세스가 스스로 끝나면 그 플러그인의 리스너를 브라우저에서 뺀다(AGENTS.md 플러그인 절)
            this.#env.addExitCallback?.(() => this.removeEventListener(type, id));
            return id;
        }
        else if(allowedDelayedEventListeners.includes(type)){
            const modifiedListener = (event: PluginUiEventData) => {
                let delay = 0;
                try {
                    delay = (Math.floor(this.#env.random.random() * 4294967296) / 100) % 100; //0-99 ms
                } catch (error) {}
                sleep(delay).then(() => call(event));
            }
            const listenerId = await this.#env.ui.addEventListener(this.#eventTarget, type, realOptions, modifiedListener)
            const tracked: TrackedEventListener = { listenerId };
            this.#eventIdMap.set(id, tracked);
            this.#env.eventListeners.push(tracked);
            this.#env.addExitCallback?.(() => this.removeEventListener(type, id));
            return id;
        }
        else{
            throw new Error(`Event listener of type '${type}' is not allowed for security reasons.`);
        }
    }

    public async removeEventListener(type:string, id:string, options?: boolean | PluginUiListenerOptions) {
        // type/options are unused, but are kept in the signature for API compatibility
        // DOM removal silently no-ops if type/capture don't exactly match the registration, so the stored record is replayed instead
        const tracked = this.#eventIdMap.get(id);
        if(tracked){
            await this.#env.ui.removeEventListener(tracked.listenerId);
            const idx = this.#env.eventListeners.indexOf(tracked);
            if(idx !== -1) this.#env.eventListeners.splice(idx, 1);
            this.#eventIdMap.delete(id);
        }
    }

    public async matches (selector: string): Promise<boolean> {
        return this.#env.ui.matches(this.#element, selector);
    }
}
