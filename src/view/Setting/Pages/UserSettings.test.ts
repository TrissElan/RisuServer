import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../../adapters/render/jsdomWindow'
import { USER_SETTINGS_ACTION as A } from '../../../app/actions/Setting/Pages/User/UserSettingsActions'
import { createTestView } from '../../core/view.testkit'
import { UserSettings } from './UserSettings'

// 기대 HTML 은 원본 reference/src/lib/Setting/Pages/UserSettings.svelte 를 읽어 구했다(Node 서버판, 계정 없음). 원본 mount 와의 견주기는 parity/viewSettingPresetUser.test.ts.
const win = createJsdomWindow()

async function render(db: Record<string, unknown> = {}) {
    const t = createTestView({ db: { language: 'en', ...db } as never })
    const got = (await UserSettings({}, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

describe('UserSettings', () => {
    it('제목과 단추 여섯 개가 원본 순서로 나온다(Google Drive 단추 둘은 제외한 기능)', async () => {
        const { host } = await render()
        expect(host.querySelector('h2')?.textContent).toBe('Account & Files')
        const buttons = Array.from(host.querySelectorAll('button.mt-2')).filter((b) => b.getAttribute('data-act'))
        expect(buttons.map((b) => [b.textContent?.trim(), b.getAttribute('data-act')])).toEqual([
            ['Save Backup Locally', A.saveBackupLocal],
            ['Save Partial Backup Locally (Excluding Character Assets)', A.savePartialLocalBackup],
            ['Load Backup Locally', A.loadBackupLocal],
            ['Load Internal Backup', A.loadInternalBackup],
            ['Clean Unused Cold Storage', A.cleanColdStorage],
            ['Export Save as Dataset', A.exportAsDataset],
        ])
    })
    it('Google Drive 백업 단추는 그리지 않는다', async () => {
        const { host } = await render()
        const texts = Array.from(host.querySelectorAll('button')).map((b) => b.textContent?.trim())
        expect(texts).not.toContain('Save Backup')
        expect(texts).not.toContain('Load Backup')
        expect(texts).not.toContain('Load Auto Server Backup')
    })
    it('계정 영역은 늘 계정이 없을 때의 모습이다(DB 에 계정이 있어도)', async () => {
        const { host } = await render({ account: { id: 'x', token: 't', data: {} } })
        expect(host.querySelector('h1')?.textContent).toBe('Risu Account')
        expect(host.textContent).toContain('Not Logged in to Risu Account')
        expect(host.textContent).not.toContain('ID: x')
        const login = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Login')!
        expect(login).toBeDefined()
        expect(Array.from(login.attributes).some((a) => a.name.startsWith('data-act'))).toBe(false)
        expect(Array.from(host.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Logout')).toBe(false)
    })
})
