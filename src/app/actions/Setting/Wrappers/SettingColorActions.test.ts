import { describe, expect, it } from 'vitest'
import { createModelCatalog } from '../../../../engine/llm/catalog/modelCatalog'
import { languageFor } from '../../../../shared/lang'
import { createActionRegistry } from '../../../session/actions'
import { createFakeDb, createTestSession } from '../../../session/session.testkit'
import type { SettingCatalog, SettingCatalogs } from '../../../setting/catalog'
import type { SettingEnv } from '../../../setting/env'
import type { SettingItem } from '../../../setting/types'
import { SETTING_COLOR_ACTION, registerSettingColorActions } from './SettingColorActions'

const items: SettingItem[] = [
    { id: 'test.color', type: 'color', bindKey: 'textScreenBorder' },
    { id: 'test.nullable', type: 'color', bindKey: 'textScreenColor', options: { nullable: true } },
]

function setup() {
    const t = createTestSession({ db: createFakeDb({ textScreenBorder: '#010203', textScreenColor: '#040506' }) })
    const registry = createActionRegistry({ logger: t.logger })
    const models = createModelCatalog({ getSettings: () => t.db, getPluginModels: () => [], fetchModelList: async () => ({ json: async () => ({}) }) })
    const catalogs: SettingCatalogs = {
        for: () => ({ findItem: (id: string) => items.find((item) => item.id === id) }) as SettingCatalog,
    }
    registerSettingColorActions(registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        getModelInfo: models.getModelInfo,
        getEnv: () => ({}) as unknown as SettingEnv,
        catalogs,
    })
    const run = async (id: string, input: unknown) => {
        const result = registry.start(t.session, SETTING_COLOR_ACTION.set, { id }, input)
        if (result.status === 'started') await result.done
        return result
    }
    return { t, run }
}

describe('SettingColor 입력 검사', () => {
    it('6자리·8자리 16진수 색만 받고 다른 글과 타입은 거절한다', async () => {
        const { t, run } = setup()
        await run('test.color', '#a1B2c3')
        expect(t.db.textScreenBorder).toBe('#a1B2c3')
        await run('test.color', '#010203ff')
        expect(t.db.textScreenBorder).toBe('#010203ff')
        for (const input of ['', 'red', '#123', '#1234567', '#123456789', '#GG0000', 'javascript:1', 123, {}, undefined]) {
            expect((await run('test.color', input)).status, String(input)).toBe('rejected')
        }
        expect(t.db.textScreenBorder).toBe('#010203ff')
    })

    it('nullable 이 아닌 항목은 null 을 DB 에 쓰지 않는다', async () => {
        const { t, run } = setup()
        await run('test.color', null)
        expect(t.db.textScreenBorder).toBe('#010203')
        expect((await run('missing', '#010203')).status).toBe('rejected')
    })

    it('nullable 항목은 null 과 6자리·8자리 색을 받는다', async () => {
        const { t, run } = setup()
        await run('test.nullable', '#a1b2c3d4')
        expect(t.db.textScreenColor).toBe('#a1b2c3d4')
        await run('test.nullable', null)
        expect(t.db.textScreenColor).toBeNull()
        await run('test.nullable', '#A1b2C3')
        expect(t.db.textScreenColor).toBe('#A1b2C3')
        expect((await run('test.nullable', 'red')).status).toBe('rejected')
        expect(t.db.textScreenColor).toBe('#A1b2C3')
    })
})
