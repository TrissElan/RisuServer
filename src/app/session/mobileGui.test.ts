import { describe, expect, it } from 'vitest'
import { mobileGuiFor } from './mobileGui'
import { createTestSession } from './session.testkit'
import type { Database } from '../../domain/database'

const client = (screenWidth: number) => ({ screenWidth, screenHeight: 800, language: 'en', timeZone: 'UTC' })

// 기대값은 원본 reference/src/ts/bootstrap.ts:249-251 의 조건(db.betaMobileGUI && window.innerWidth <= 800)에서 구했다.
describe('mobileGuiFor', () => {
    it('betaMobileGUI 가 켜져 있고 너비가 800 이하일 때만 참이다', () => {
        expect(mobileGuiFor({ betaMobileGUI: true }, client(800))).toBe(true)
        expect(mobileGuiFor({ betaMobileGUI: true }, client(801))).toBe(false)
        expect(mobileGuiFor({ betaMobileGUI: false }, client(400))).toBe(false)
    })

    it('DB 가 아직 없거나 비어 있으면(읽기 전) 거짓이다', () => {
        expect(mobileGuiFor(null, client(400))).toBe(false)
        expect(mobileGuiFor(undefined, client(400))).toBe(false)
        expect(mobileGuiFor({} as Database, client(400))).toBe(false)
    })
})

describe('Session 의 MobileGUI 는 원본처럼 한 번만 정한다(bootstrap.ts:249-251)', () => {
    it('DB 를 읽은 뒤 브라우저가 처음 크기를 알릴 때 한 번 정하고, 그 뒤 크기를 바꿔도 그대로이다', () => {
        const t = createTestSession()
        t.shared.loadedStore.set(true)
        ;(t.db as { betaMobileGUI: boolean }).betaMobileGUI = true
        expect(t.session.stores.MobileGUI.get()).toBe(false)
        t.session.updateClientInfo(client(375))
        expect(t.session.stores.MobileGUI.get()).toBe(true)
        t.session.updateClientInfo(client(1280))
        expect(t.session.stores.MobileGUI.get()).toBe(true)
    })

    it('처음 알린 크기가 넓으면 꺼진 채이고, 그 뒤 좁아져도(설정을 켜도) 새로고침 전에는 켜지지 않는다', () => {
        const t = createTestSession()
        t.shared.loadedStore.set(true)
        ;(t.db as { betaMobileGUI: boolean }).betaMobileGUI = true
        t.session.updateClientInfo(client(1280))
        expect(t.session.stores.MobileGUI.get()).toBe(false)
        t.session.updateClientInfo(client(375))
        expect(t.session.stores.MobileGUI.get()).toBe(false)
        // 새로고침(브라우저가 다시 연결): 지금 DB 와 지금 크기로 다시 정한다
        t.session.decideMobileGui()
        expect(t.session.stores.MobileGUI.get()).toBe(true)
        // 다시 새로고침하면 꺼진 상태로 시작해 다시 정한다
        ;(t.db as { betaMobileGUI: boolean }).betaMobileGUI = false
        t.session.decideMobileGui()
        expect(t.session.stores.MobileGUI.get()).toBe(false)
    })

    it('betaMobileGUI 가 꺼져 있으면 작은 화면이어도 켜지지 않는다', () => {
        const t = createTestSession()
        t.shared.loadedStore.set(true)
        ;(t.db as { betaMobileGUI: boolean }).betaMobileGUI = false
        t.session.updateClientInfo(client(375))
        expect(t.session.stores.MobileGUI.get()).toBe(false)
    })

    it('DB 를 아직 읽기 전에 크기를 알리면 정하지 않고, 읽은 뒤 settleMobileGui 가 한 번 정한다', () => {
        const t = createTestSession()
        ;(t.db as { betaMobileGUI: boolean }).betaMobileGUI = true
        t.session.updateClientInfo(client(375))
        expect(t.session.stores.MobileGUI.get()).toBe(false)
        t.session.settleMobileGui()
        expect(t.session.stores.MobileGUI.get()).toBe(false)
        t.shared.loadedStore.set(true)
        t.session.settleMobileGui()
        expect(t.session.stores.MobileGUI.get()).toBe(true)
        // 한 번 정했으면 다시 부르지 않는 한 바뀌지 않는다
        ;(t.db as { betaMobileGUI: boolean }).betaMobileGUI = false
        t.session.settleMobileGui()
        expect(t.session.stores.MobileGUI.get()).toBe(true)
    })

    it('브라우저가 크기를 알리기 전에는 DB 를 읽어도 정하지 않는다(세션을 만들 때의 크기는 브라우저가 알려 준 것이 아니다)', () => {
        const t = createTestSession()
        t.shared.loadedStore.set(true)
        ;(t.db as { betaMobileGUI: boolean }).betaMobileGUI = true
        t.session.settleMobileGui()
        expect(t.session.stores.MobileGUI.get()).toBe(false)
    })

    it('새 세션은 페이지를 불러와도(decideMobileGui) 너비를 모르므로 정하지 않고, 브라우저가 처음 알린 너비로 정한다', () => {
        // 원본: 페이지를 불러올 때의 창 너비로 정한다(bootstrap.ts:249-251). 새 세션의 기본 너비(1280)로 정하면 폰의 첫 접속이 데스크톱 화면이 된다.
        const t = createTestSession()
        t.shared.loadedStore.set(true)
        ;(t.db as { betaMobileGUI: boolean }).betaMobileGUI = true
        t.session.decideMobileGui()
        expect(t.session.stores.MobileGUI.get()).toBe(false)
        t.session.updateClientInfo(client(375))
        expect(t.session.stores.MobileGUI.get()).toBe(true)
    })

    it('화면 상태를 처음으로 되돌리면 다시 한 번 정한다', () => {
        const t = createTestSession()
        t.shared.loadedStore.set(true)
        ;(t.db as { betaMobileGUI: boolean }).betaMobileGUI = true
        t.session.updateClientInfo(client(375))
        expect(t.session.stores.MobileGUI.get()).toBe(true)
        t.session.resetScreen()
        expect(t.session.stores.MobileGUI.get()).toBe(false)
        t.session.settleMobileGui()
        expect(t.session.stores.MobileGUI.get()).toBe(true)
    })
})
