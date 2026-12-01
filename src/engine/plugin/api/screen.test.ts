import { describe, expect, it } from 'vitest'
import { createApiTestEnv } from './api.testkit'

describe('showContainer / hideContainer', () => {
    it('플러그인 이름으로 화면 포트에 넘긴다. 기본 type 은 fullscreen', async () => {
        const env = createApiTestEnv()
        await env.api.showContainer()
        expect(env.ui.containers.get('P')).toEqual({ visible: true, type: 'fullscreen' })
        await env.api.hideContainer()
        expect(env.ui.containers.get('P')).toEqual({ visible: false })
    })
    it('연결된 브라우저가 없으면 오류를 그대로 전달한다', async () => {
        const env = createApiTestEnv()
        env.ui.offline = true
        await expect(env.api.showContainer()).rejects.toThrow('No browser connected')
        await expect(env.api.hideContainer()).rejects.toThrow('No browser connected')
    })
})

describe('getRootDocument', () => {
    it('권한이 없으면 null, 화면에는 아무것도 묻지 않는다', async () => {
        const env = createApiTestEnv({ confirmAnswer: false })
        expect(await env.api.getRootDocument()).toBeNull()
        expect(env.ui.calls).toEqual([])
    })
    it('권한이 있으면 문서 감싸개를 돌려준다(원격 참조 표시가 붙는다)', async () => {
        const env = createApiTestEnv()
        const doc = await env.api.getRootDocument() as any
        expect(doc.__classType).toBe('REMOTE_REQUIRED')
        expect(typeof doc.createElement).toBe('function')
    })
    it('mainDom 권한은 다시 묻지 않는 종류(false)라 한 번 허락하면 계속 쓴다', async () => {
        const env = createApiTestEnv()
        await env.api.getRootDocument()
        await env.api.getRootDocument()
        expect(env.dialog.confirms).toHaveLength(1)
    })
    it('브라우저가 없으면 오류를 그대로 전달한다', async () => {
        const env = createApiTestEnv()
        env.ui.offline = true
        await expect(env.api.getRootDocument()).rejects.toThrow('No browser connected')
    })
})

describe('registerSetting', () => {
    it('iconType 과 name 을 검사한다', () => {
        const env = createApiTestEnv()
        expect(() => env.api.registerSetting('n', () => {}, '', 'bad' as any)).toThrow("iconType must be 'html', 'img' or 'none'")
        expect(() => env.api.registerSetting('  ', () => {})).toThrow('name must be a non-empty string')
        expect(() => env.api.registerSetting(5 as any, () => {})).toThrow('name must be a non-empty string')
    })
    it('새 id 로 등록하고 같은 id 면 바꾼다. 내릴 때 뺀다', async () => {
        const env = createApiTestEnv()
        const cb = () => {}
        expect(env.api.registerSetting('Set', cb, '<b/>', 'html')).toEqual({ id: 'id-1' })
        expect(env.deps.stores.additionalSettingsMenu).toEqual([{ id: 'id-1', name: 'Set', icon: '<b/>', iconType: 'html', callback: cb }])
        env.api.registerSetting('Set2', cb, '', 'none', 'id-1')
        expect(env.deps.stores.additionalSettingsMenu).toHaveLength(1)
        expect(env.deps.stores.additionalSettingsMenu[0].name).toBe('Set2')
        await env.unloadAll()
        expect(env.deps.stores.additionalSettingsMenu).toEqual([])
    })
    it('브라우저가 없어도 등록된다', () => {
        const env = createApiTestEnv()
        env.ui.offline = true
        env.api.registerSetting('Set', () => {})
        expect(env.deps.stores.additionalSettingsMenu).toHaveLength(1)
        expect(env.ui.calls).toEqual([])
    })
})

describe('registerButton', () => {
    const base = { name: 'B', icon: 'i', iconType: 'none' as const }
    it('위치에 따라 다른 목록에 넣는다(기본 action)', () => {
        const env = createApiTestEnv()
        const cb = () => {}
        env.api.registerButton({ ...base }, cb)
        env.api.registerButton({ ...base, location: 'hamburger' }, cb)
        env.api.registerButton({ ...base, location: 'chat' }, cb)
        expect(env.deps.stores.additionalFloatingActionButtons).toHaveLength(1)
        expect(env.deps.stores.additionalHamburgerMenu).toHaveLength(1)
        expect(env.deps.stores.additionalChatMenu).toHaveLength(1)
        expect(env.deps.stores.additionalFloatingActionButtons[0]).toEqual({ name: 'B', icon: 'i', iconType: 'none', callback: cb, id: 'id-1' })
    })
    it('같은 id 가 어느 목록에 있으면 그 자리를 바꾼다', () => {
        const env = createApiTestEnv()
        env.api.registerButton({ ...base, location: 'chat', id: 'same' }, () => {})
        expect(env.api.registerButton({ ...base, name: 'B2', location: 'action', id: 'same' }, () => {})).toEqual({ id: 'same' })
        expect(env.deps.stores.additionalChatMenu[0].name).toBe('B2')
        expect(env.deps.stores.additionalFloatingActionButtons).toHaveLength(0)
    })
    it('잘못된 인자와 위치는 던진다', () => {
        const env = createApiTestEnv()
        expect(() => env.api.registerButton({ ...base, iconType: 'x' as any }, () => {})).toThrow("iconType must be 'html', 'img' or 'none'")
        expect(() => env.api.registerButton({ ...base, name: '' }, () => {})).toThrow('name must be a non-empty string')
        expect(() => env.api.registerButton({ ...base, icon: 5 as any }, () => {})).toThrow('icon must be a string')
        expect(() => env.api.registerButton({ ...base, location: 'nowhere' as any }, () => {})).toThrow('Invalid location for button')
    })
    it('내릴 때 뺀다', async () => {
        const env = createApiTestEnv()
        env.api.registerButton({ ...base }, () => {})
        await env.unloadAll()
        expect(env.deps.stores.additionalFloatingActionButtons).toEqual([])
    })
})

describe('setChatPanel', () => {
    it('HTML 을 걸러서 넣고 기본 id 는 이름:default', () => {
        const env = createApiTestEnv()
        expect(env.api.setChatPanel('<b onclick="x()">hi</b><script>alert(1)</script>', { className: 'c<b>x</b><script>y</script>' })).toEqual({ id: 'P:default' })
        const panel = env.deps.stores.chatPanelStore[0]
        expect(panel.html).toBe('<b>hi</b>')
        expect(panel.className).toBe('cx')
        expect(panel.pluginName).toBe('P')
    })
    it('같은 id 는 바꾸고 null 이나 빈 글이면 지운다', () => {
        const env = createApiTestEnv()
        env.api.setChatPanel('a', { id: 'x' })
        env.api.setChatPanel('b', { id: 'x' })
        expect(env.deps.stores.chatPanelStore.map((p) => p.html)).toEqual(['b'])
        expect(env.api.setChatPanel(null, { id: 'x' })).toEqual({ id: 'x' })
        expect(env.deps.stores.chatPanelStore).toEqual([])
        env.api.setChatPanel('a')
        env.api.setChatPanel('')
        expect(env.deps.stores.chatPanelStore).toEqual([])
    })
    it('글이 아니면 던진다', () => {
        const env = createApiTestEnv()
        expect(() => env.api.setChatPanel(5 as any)).toThrow('content must be a string or null')
    })
    it('내릴 때 그 플러그인의 패널을 모두 뺀다', async () => {
        const env = createApiTestEnv()
        env.api.setChatPanel('a', { id: 'x' })
        env.api.setChatPanel('b', { id: 'y' })
        env.deps.stores.chatPanelStore.push({ id: 'o', pluginName: 'Other', html: 'z' })
        await env.unloadAll()
        expect(env.deps.stores.chatPanelStore.map((p) => p.id)).toEqual(['o'])
    })
})

describe('unregisterUIPart', () => {
    it('모든 목록과 패널에서 id 를 뺀다', () => {
        const env = createApiTestEnv()
        env.api.registerSetting('s', () => {}, '', 'none', 'same')
        env.api.registerButton({ name: 'b', icon: '', iconType: 'none', location: 'chat', id: 'same' }, () => {})
        env.api.setChatPanel('p', { id: 'same' })
        env.api.registerSetting('keep', () => {}, '', 'none', 'keep')
        env.api.unregisterUIPart('same')
        expect(env.deps.stores.additionalSettingsMenu.map((m) => m.id)).toEqual(['keep'])
        expect(env.deps.stores.additionalChatMenu).toEqual([])
        expect(env.deps.stores.chatPanelStore).toEqual([])
    })
})
