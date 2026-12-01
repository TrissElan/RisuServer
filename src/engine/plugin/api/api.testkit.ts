// 테스트 전용. 제품 코드에서 가져오지 않는다.
// v3 API 표 시험용 가짜 바깥 세계(DB, 스토어, 알림창, 브라우저 화면, 함수들)와 그것으로 API 표를 만드는 함수.
import type { Database } from '../../../domain/database'
import type { RisuPlugin } from '../../../domain/plugin'
import { createJsdomWindow } from '../../../adapters/render/jsdomWindow'
import type { FetchLogEntry, GlobalFetchResult } from '../../../ports/http'
import type {
    PluginUi,
    PluginUiEventData,
    PluginUiEventTarget,
    PluginUiFileSnapshot,
    PluginUiListenerOptions,
    PluginUiMutationObserverInit,
    PluginUiMutationRecord,
    PluginUiPickedFile,
    PluginUiRect,
    PluginUiRef,
} from '../../../ports/pluginUi'
import type { UserDialog } from '../../../ports/userDialog'
import { languageFor } from '../../../shared/lang'
import createDOMPurify from 'dompurify'
import { MemoryBlobStore } from '../storage/memoryBlobStore.testkit'
import { createPluginPermissionAsker } from '../permission/pluginPermission'
import { createPluginRegistry } from '../registry/pluginRegistry'
import { createPluginApiRuntime, makeRisuaiAPIV3, type PluginApiDeps } from './index'
import type { PluginProviderModel } from './deps'

// ---------------------------------------------------------------- 가짜 브라우저 화면

interface FakeNode {
    ref: string
    tag: string
    attrs: Map<string, string>
    children: FakeNode[]
    parent: FakeNode | null
    text: string
    classes: Set<string>
    style: Record<string, string>
}

interface FakeListener {
    id: string
    target: PluginUiEventTarget
    type: string
    options: PluginUiListenerOptions
    handler: (event: PluginUiEventData) => void
}

// 선택자는 #id, .class, tag, [attr], [attr="value"] 한 개만 알아본다.
function matchesSimple(node: FakeNode, selector: string): boolean {
    if (selector.startsWith('#')) return node.attrs.get('id') === selector.slice(1)
    if (selector.startsWith('.')) return node.classes.has(selector.slice(1))
    const attr = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(selector)
    if (attr) {
        return attr[2] === undefined ? node.attrs.has(attr[1]) : node.attrs.get(attr[1]) === attr[2]
    }
    return node.tag === selector
}

export class FakeUi implements PluginUi {
    // 부른 메서드와 인자를 순서대로 적는다.
    calls: { method: string, args: unknown[] }[] = []
    // true 면 모든 메서드가 연결된 브라우저가 없는 것처럼 던진다.
    offline = false
    nodes = new Map<string, FakeNode>()
    listeners: FakeListener[] = []
    observers = new Map<string, { ref: PluginUiRef, options: PluginUiMutationObserverInit, onMutations: (records: PluginUiMutationRecord[]) => void }>()
    containers = new Map<string, { visible: boolean, type?: string }>()
    filePickerSupported = true
    pickedFile: PluginUiPickedFile | null = { id: 'file-1' }
    snapshots: PluginUiFileSnapshot[] = []
    private seq = 0
    readonly root: FakeNode

    constructor() {
        this.root = this.make('html')
        this.make('body', this.root)
        // 오프라인 검사를 모든 메서드 앞에 붙인다.
        for (const name of Object.getOwnPropertyNames(FakeUi.prototype)) {
            if (name === 'constructor') continue
            const original = (this as any)[name]
            if (typeof original !== 'function') continue
            ;(this as any)[name] = (...args: unknown[]) => {
                this.calls.push({ method: name, args })
                if (this.offline) {
                    return Promise.reject(new Error('No browser connected'))
                }
                return original.apply(this, args)
            }
        }
    }

    make(tag: string, parent: FakeNode | null = null): FakeNode {
        const node: FakeNode = {
            ref: `n${++this.seq}`, tag, attrs: new Map(), children: [], parent, text: '', classes: new Set(), style: {},
        }
        this.nodes.set(node.ref, node)
        parent?.children.push(node)
        return node
    }
    node(ref: string): FakeNode {
        const n = this.nodes.get(ref)
        if (!n) throw new Error('unknown ref ' + ref)
        return n
    }
    callsOf(method: string) {
        return this.calls.filter((c) => c.method === method)
    }
    private find(from: FakeNode, selector: string, all: FakeNode[]) {
        for (const c of from.children) {
            if (matchesSimple(c, selector)) all.push(c)
            this.find(c, selector, all)
        }
        return all
    }
    // 시험이 브라우저의 이벤트를 일으킨다.
    fire(type: string, event: PluginUiEventData) {
        for (const l of [...this.listeners]) {
            if (l.type === type) l.handler(event)
        }
    }

    async showContainer(pluginName: string, type: string) { this.containers.set(pluginName, { visible: true, type }) }
    async hideContainer(pluginName: string) { this.containers.set(pluginName, { visible: false }) }
    async removeContainer(pluginName: string) { this.containers.delete(pluginName) }
    async documentElement() { return this.root.ref }
    async createElement(tagName: string) { return this.make(tagName).ref }
    async documentQuerySelector(selector: string) { return this.find(this.root, selector, [])[0]?.ref ?? null }
    async getAttribute(ref: string, name: string) { return this.node(ref).attrs.get(name) ?? null }
    async setAttribute(ref: string, name: string, value: string) {
        this.node(ref).attrs.set(name, value)
        if (name === 'class') this.node(ref).classes = new Set(value.split(/\s+/).filter(Boolean))
    }
    async appendChild(parent: string, child: string) {
        const c = this.node(child)
        c.parent?.children.splice(c.parent.children.indexOf(c), 1)
        c.parent = this.node(parent)
        this.node(parent).children.push(c)
    }
    async removeChild(parent: string, child: string) {
        const p = this.node(parent), c = this.node(child)
        p.children.splice(p.children.indexOf(c), 1)
        c.parent = null
    }
    async replaceChild(parent: string, newChild: string, oldChild: string) {
        const p = this.node(parent), o = this.node(oldChild), n = this.node(newChild)
        p.children.splice(p.children.indexOf(o), 1, n)
        n.parent = p
        o.parent = null
    }
    async replaceWith(ref: string, newElement: string) {
        const o = this.node(ref), n = this.node(newElement)
        if (o.parent) {
            o.parent.children.splice(o.parent.children.indexOf(o), 1, n)
            n.parent = o.parent
            o.parent = null
        }
    }
    async cloneNode(ref: string, deep: boolean) {
        const o = this.node(ref)
        const c = this.make(o.tag)
        o.attrs.forEach((v, k) => c.attrs.set(k, v))
        c.text = o.text
        if (deep) {
            for (const child of o.children) {
                const cc = await this.cloneNode(child.ref, true)
                c.children.push(this.node(cc))
                this.node(cc).parent = c
            }
        }
        return c.ref
    }
    async prepend(ref: string, child: string) {
        const p = this.node(ref), c = this.node(child)
        c.parent?.children.splice(c.parent.children.indexOf(c), 1)
        c.parent = p
        p.children.unshift(c)
    }
    async remove(ref: string) {
        const c = this.node(ref)
        c.parent?.children.splice(c.parent.children.indexOf(c), 1)
        c.parent = null
    }
    async innerText(ref: string) { return this.node(ref).text }
    async textContent(ref: string) { return this.node(ref).text }
    async setTextContent(ref: string, value: string) { this.node(ref).text = value }
    async setInnerText(ref: string, value: string) { this.node(ref).text = value }
    async setStyle(ref: string, property: string, value: string) { this.node(ref).style[property] = value }
    async getStyle(ref: string, property: string) { return this.node(ref).style[property] ?? '' }
    async addClass(ref: string, className: string) { this.node(ref).classes.add(className) }
    async removeClass(ref: string, className: string) { this.node(ref).classes.delete(className) }
    async setClassName(ref: string, className: string) { this.node(ref).classes = new Set(className.split(/\s+/).filter(Boolean)) }
    async getClassName(ref: string) { return [...this.node(ref).classes].join(' ') }
    async hasClass(ref: string, className: string) { return this.node(ref).classes.has(className) }
    async focus(_ref: string) {}
    async getChildren(ref: string) { return this.node(ref).children.map((c) => c.ref) }
    async getParent(ref: string) { return this.node(ref).parent?.ref ?? null }
    async getInnerHTML(ref: string) { return this.node(ref).text }
    async getOuterHTML(ref: string) { return `<${this.node(ref).tag}>${this.node(ref).text}</${this.node(ref).tag}>` }
    async setInnerHTML(ref: string, sanitizedHtml: string) { this.node(ref).text = sanitizedHtml }
    async setOuterHTML(ref: string, sanitizedHtml: string) { this.node(ref).text = sanitizedHtml }
    async clientHeight(_ref: string) { return 10 }
    async clientWidth(_ref: string) { return 20 }
    async clientTop(_ref: string) { return 1 }
    async clientLeft(_ref: string) { return 2 }
    async nodeName(ref: string) { return this.node(ref).tag.toUpperCase() }
    async nodeType(_ref: string) { return 1 }
    async querySelectorAll(ref: string, selector: string) { return this.find(this.node(ref), selector, []).map((n) => n.ref) }
    async querySelector(ref: string, selector: string) { return this.find(this.node(ref), selector, [])[0]?.ref ?? null }
    async getClientRects(_ref: string): Promise<PluginUiRect[]> { return [{ x: 0, y: 0, width: 1, height: 1, top: 0, right: 1, bottom: 1, left: 0 }] }
    async getBoundingClientRect(_ref: string): Promise<PluginUiRect> { return { x: 0, y: 0, width: 1, height: 1, top: 0, right: 1, bottom: 1, left: 0 } }
    async scrollIntoView(_ref: string, _options?: unknown) {}
    async matches(ref: string, selector: string) { return matchesSimple(this.node(ref), selector) }
    async addEventListener(target: PluginUiEventTarget, type: string, options: PluginUiListenerOptions, handler: (event: PluginUiEventData) => void) {
        const id = `listener-${++this.seq}`
        this.listeners.push({ id, target, type, options, handler })
        return id
    }
    async removeEventListener(listenerId: string) {
        this.listeners = this.listeners.filter((l) => l.id !== listenerId)
    }
    async observeMutations(observerId: string, ref: string, options: PluginUiMutationObserverInit, onMutations: (records: PluginUiMutationRecord[]) => void) {
        this.observers.set(observerId, { ref, options, onMutations })
    }
    async disconnectMutationObserver(observerId: string) { this.observers.delete(observerId) }
    async isFilePickerSupported() { return this.filePickerSupported }
    async pickPluginFile() { return this.pickedFile }
    async readPickedFile(_file: PluginUiPickedFile) {
        const next = this.snapshots.length > 1 ? this.snapshots.shift()! : this.snapshots[0]
        if (!next) throw new Error('no snapshot')
        return next
    }
}

// ---------------------------------------------------------------- 가짜 deps

export function makePlugin(name: string, extra: Partial<RisuPlugin> = {}): RisuPlugin {
    return {
        name,
        script: `//script of ${name}`,
        arguments: {},
        realArg: {},
        version: '3.0',
        customLink: [],
        argMeta: {},
        enabled: true,
        ...extra,
    }
}

export interface ApiTestEnv {
    deps: PluginApiDeps
    db: Database
    ui: FakeUi
    plugin: RisuPlugin
    api: ReturnType<typeof makeRisuaiAPIV3>
    // 알림 기록
    dialog: { confirms: string[], normals: string[], errors: unknown[], confirmAnswer: boolean }
    logs: { level: string, args: unknown[] }[]
    blobStore: MemoryBlobStore
    // 부른 외부 함수들
    calls: { name: string, args: unknown[] }[]
    state: {
        selectedCharID: number
        doingChat: boolean
        now: number
        pageUrl: string
        fetchLogs: FetchLogEntry[]
        modelId: string
        random: number
    }
    runtime: ReturnType<typeof createPluginApiRuntime>
    // 원본 탭 닫기: 등록해 둔 내릴 때 함수 부르기(unloadV3Plugin 의 앞부분과 같다)
    unloadAll(): Promise<void>
}

// shareDepsOf: 다른 환경과 같은 deps(등록기, 기록)를 쓰는 다른 플러그인의 환경을 만든다(등록 걷기 겹침 시험용).
export function createApiTestEnv(options: { plugin?: RisuPlugin, db?: Record<string, unknown>, confirmAnswer?: boolean, shareDepsOf?: ApiTestEnv } = {}): ApiTestEnv {
    const plugin = options.plugin ?? makePlugin('P')
    if (options.shareDepsOf) {
        const base = options.shareDepsOf
        const sharedRuntime = createPluginApiRuntime()
        return {
            ...base,
            plugin,
            runtime: sharedRuntime,
            api: makeRisuaiAPIV3(plugin, base.deps, sharedRuntime),
            async unloadAll() {
                const callbacks = sharedRuntime.unloadCallbacks.get(plugin.name) ?? []
                sharedRuntime.unloadCallbacks.delete(plugin.name)
                for (const cb of callbacks) await cb()
            },
        }
    }
    const db = {
        plugins: [plugin],
        characters: [],
        aiModel: 'gpt35',
        colorSchemeName: 'default',
        colorScheme: { bgcolor: '#000', darkbg: '#000', borderc: '#000', selected: '#000', draculared: '#000', textcolor: '#fff', textcolor2: '#fff', darkBorderc: '#000', darkbutton: '#000', type: 'dark' },
        textTheme: 'standard',
        customTextTheme: { FontColorStandard: 'a', FontColorBold: 'b', FontColorItalic: 'c', FontColorItalicBold: 'd', FontColorQuote1: 'e', FontColorQuote2: 'f' },
        ...(options.db ?? {}),
    } as unknown as Database
    const ui = new FakeUi()
    const blobStore = new MemoryBlobStore()
    const calls: { name: string, args: unknown[] }[] = []
    const logs: { level: string, args: unknown[] }[] = []
    const dialogState = { confirms: [] as string[], normals: [] as string[], errors: [] as unknown[], confirmAnswer: options.confirmAnswer ?? true }
    const state = { selectedCharID: 0, doingChat: false, now: 1_700_000_000_000, pageUrl: 'https://my.server/app', fetchLogs: [] as FetchLogEntry[], modelId: 'gpt35', random: 0.5 }
    const record = (name: string, result?: unknown) => (...args: unknown[]) => { calls.push({ name, args }); return result }
    const dialog = {
        alertConfirm: async (msg: string) => { dialogState.confirms.push(msg); return dialogState.confirmAnswer },
        alertNormal: (msg: string) => { dialogState.normals.push(msg) },
        alertError: (msg: unknown) => { dialogState.errors.push(msg) },
    } as unknown as UserDialog
    const logger = {
        debug: (...args: unknown[]) => logs.push({ level: 'debug', args }),
        info: (...args: unknown[]) => logs.push({ level: 'info', args }),
        warn: (...args: unknown[]) => logs.push({ level: 'warn', args }),
        error: (...args: unknown[]) => logs.push({ level: 'error', args }),
    }
    let idSeq = 0
    const clock = { now: () => state.now }
    const getLanguage = () => languageFor('en')
    // 원본은 DOMPurify 기본 인스턴스(렌더 쪽 훅이 붙은 것)를 쓴다. 여기서는 훅 없는 DOMPurify 로 걸러진 값만 포트로 나가는지 본다.
    const purify = createDOMPurify(createJsdomWindow() as unknown as Parameters<typeof createDOMPurify>[0])
    const registry = createPluginRegistry<PluginProviderModel>()
    const permissions = createPluginPermissionAsker({ store: blobStore, clock, dialog, getLanguage })
    const pluginStorageData = new Map<string, unknown>()
    // 등록 때마다 새로 만드는 표지 객체(등록기의 get 이 돌려준다)
    const mcpMarks = new Map<string, object>()

    const deps: PluginApiDeps = {
        getDatabase: () => db,
        setDBState: (d) => { calls.push({ name: 'setDBState', args: [d] }) },
        setDatabase: (d) => { calls.push({ name: 'setDatabase', args: [d] }) },
        setDatabaseLite: (d) => { calls.push({ name: 'setDatabaseLite', args: [d] }) },
        stores: {
            additionalSettingsMenu: [],
            additionalFloatingActionButtons: [],
            additionalHamburgerMenu: [],
            additionalChatMenu: [],
            bodyIntercepterStore: [],
            chatPanelStore: [],
            selectedCharID: { get: () => state.selectedCharID, set: (v) => { state.selectedCharID = v } },
            doingChat: { get: () => state.doingChat, set: (v) => { state.doingChat = v } },
        },
        dialog,
        getLanguage,
        http: {
            globalFetch: async (url, arg) => { calls.push({ name: 'globalFetch', args: [url, arg] }); return { ok: true, data: 'g', headers: {}, status: 200 } as GlobalFetchResult },
            fetchNative: async (url, arg) => { calls.push({ name: 'fetchNative', args: [url, arg] }); return new Response('native') },
        },
        getFetchLogs: () => state.fetchLogs,
        logger,
        clock,
        ids: { uuid: () => `id-${++idSeq}` },
        random: { random: () => state.random },
        getPageUrl: () => state.pageUrl,
        registry,
        permissions,
        pluginStorage: {
            getItem: async (key) => pluginStorageData.get(key) ?? null,
            setItem: async (key, value) => { pluginStorageData.set(key, value) },
            removeItem: async (key) => { pluginStorageData.delete(key) },
            clear: async () => { pluginStorageData.clear() },
            keys: async () => [...pluginStorageData.keys()],
        },
        blobStore,
        ui,
        sanitize: (html, config) => purify.sanitize(html, config as any) as unknown as string,
        loadPlugins: async () => { calls.push({ name: 'loadPlugins', args: [] }) },
        installPlugin: async (plugins) => { calls.push({ name: 'installPlugin', args: [plugins] }); return plugins },
        readImage: async (path) => { calls.push({ name: 'readImage', args: [path] }); return new Uint8Array([1, 2, 3]) },
        saveAsset: async (data) => { calls.push({ name: 'saveAsset', args: [data] }); return 'assets/saved.png' },
        getInlayAsset: async (id) => { calls.push({ name: 'getInlayAsset', args: [id] }); return { data: 'data:image/png;base64,AA==', ext: 'png', name: id, type: 'image' } },
        createInlayFromData: async (data, name) => { calls.push({ name: 'createInlayFromData', args: [data, name] }); return 'inlay-1' },
        getLLMCache: async (text) => { calls.push({ name: 'getLLMCache', args: [text] }); return 'cached:' + text },
        searchLLMCache: async (key) => { calls.push({ name: 'searchLLMCache', args: [key] }); return [{ key, value: 'v' }] },
        risuChatParser: (text, arg) => { calls.push({ name: 'risuChatParser', args: [text, arg] }); return 'parsed:' + text },
        processScriptFull: async (char, data, mode, chatID, cbs) => { calls.push({ name: 'processScriptFull', args: [char, data, mode, chatID, cbs] }); return { data: 'script:' + data, emoChanged: false } },
        getModuleLorebooks: () => [{ key: 'mk', comment: 'module', content: 'm', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false }] as any,
        tts: {
            registerTTSPreprocessor: (f) => { calls.push({ name: 'registerTTSPreprocessor', args: [f] }) },
            unregisterTTSPreprocessor: (f) => { calls.push({ name: 'unregisterTTSPreprocessor', args: [f] }) },
            registerTTSPostprocessor: (f) => { calls.push({ name: 'registerTTSPostprocessor', args: [f] }) },
            unregisterTTSPostprocessor: (f) => { calls.push({ name: 'unregisterTTSPostprocessor', args: [f] }) },
            getTTSPreprocessors: () => [],
            getTTSPostprocessors: () => [],
        },
        theme: {
            changeColorScheme: record('changeColorScheme') as (name: string) => void,
            updateColorScheme: record('updateColorScheme') as () => void,
            updateTextThemeAndCSS: record('updateTextThemeAndCSS') as () => void,
        },
        requestChatDataMain: async (arg, model) => { calls.push({ name: 'requestChatDataMain', args: [arg, model] }); return { type: 'success', result: 'llm' } },
        sendChat: async (index, arg) => { calls.push({ name: 'sendChat', args: [index, arg] }); return true },
        getModelInfo: (id) => ({ id: state.modelId + (id ? '' : '') }),
        mcp: {
            registerMCPModule: async (arg, getToolList, callTool) => {
                calls.push({ name: 'registerMCPModule', args: [arg, getToolList, callTool] })
                mcpMarks.set(arg.identifier, {})
            },
            unregisterMCPModule: async (id) => { calls.push({ name: 'unregisterMCPModule', args: [id] }); mcpMarks.delete(id) },
            get: (id) => mcpMarks.get(id),
        },
    }
    const runtime = createPluginApiRuntime()
    const api = makeRisuaiAPIV3(plugin, deps, runtime)
    return {
        deps, db, ui, plugin, api, dialog: dialogState, logs, blobStore, calls, state, runtime,
        async unloadAll() {
            const callbacks = runtime.unloadCallbacks.get(plugin.name) ?? []
            runtime.unloadCallbacks.delete(plugin.name)
            for (const cb of callbacks) await cb()
        },
    }
}
