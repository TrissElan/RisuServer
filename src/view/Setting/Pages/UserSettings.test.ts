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
    it('Risu Account 와 Login 없이 백업·보관 데이터 정리 단추 다섯 개만 그린다', async () => {
        const { host } = await render({ account: { id: 'x', token: 't', data: {} } })
        expect(host.querySelector('h2')?.textContent).toBe('백업 및 데이터 관리')
        const buttons = Array.from(host.querySelectorAll('button.mt-2')).filter((b) => b.getAttribute('data-act'))
        expect(buttons.map((b) => [b.textContent?.trim(), b.getAttribute('data-act')])).toEqual([
            ['Save Backup Locally', A.saveBackupLocal],
            ['Save Partial Backup Locally (Excluding Character Assets)', A.savePartialLocalBackup],
            ['Load Backup Locally', A.loadBackupLocal],
            ['Load Internal Backup', A.loadInternalBackup],
            ['Clean Unused Cold Storage', A.cleanColdStorage],
        ])
        expect(host.textContent).not.toContain('Risu Account')
        expect(host.textContent).not.toContain('Login')
        expect(host.textContent).not.toContain('Save Backup\n')
    })
})
