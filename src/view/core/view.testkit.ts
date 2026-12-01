// 시험 전용: view 시험이 함께 쓰는 가짜 컨텍스트.
import { createTestSession } from '../../app/session/session.testkit'
import type { Database } from '../../domain/database'
import type { ClientInfo } from '../../ports/clientInfo'
import { createModelCatalog } from '../../engine/llm/catalog/modelCatalog'
import { languageFor } from '../../shared/lang'
import { createViewContext } from './context'
import type { ViewConfig, ViewContext, ViewServices } from './context'

export function fakeServices(extra: Partial<ViewServices> = {}): ViewServices {
    return {
        parseMarkdown: async (data) => `<p>${data}</p>`,
        getCharImage: async (loc) => `background: url("${loc}");background-size: cover;`,
        tokenize: async (data) => data.length,
        tokenizeAccurate: async (data) => data.replace('{{slot}}', '').length,
        getFileSrc: async (loc) => loc,
        getFetchLogs: () => [],
        getFetchData: () => null,
        getChatBranches: () => [],
        aiLawApplies: () => true,
        readLocalStorage: async () => null,
        // 모델 목록은 createTestView 가 그 세션의 DB 로 만든 목록으로 채운다. fakeServices 만 쓰면 넘겨야 한다.
        getModelList: () => { throw new Error('fakeServices: getModelList 를 넘겨야 한다') },
        getModelInfo: () => { throw new Error('fakeServices: getModelInfo 를 넘겨야 한다') },
        getEnvironmentInfo: () => ({
            risuVersion: '2026.10.295',
            risuEnvironment: 'node',
            userAgent: 'test-agent',
            fallbackOSLabel: 'TestOS',
            detailedOSLabel: null,
        }),
        ...extra,
    }
}

export function createTestView(opts: { db?: Partial<Database>, services?: Partial<ViewServices>, config?: Partial<ViewConfig>, client?: ClientInfo } = {}) {
    const t = createTestSession({ db: opts.db ? ({ usePlainFetch: false, language: 'en', characters: [], ...opts.db } as unknown as Database) : undefined, client: opts.client })
    const config: ViewConfig = { legalConfigured: true, ...opts.config }
    const catalog = createModelCatalog({ getSettings: () => t.db, getPluginModels: () => [], fetchModelList: async () => ({ json: async () => ({}) }) })
    const services = fakeServices({ getModelList: catalog.getModelList, getModelInfo: catalog.getModelInfo, ...opts.services })
    const ctx: ViewContext = createViewContext({
        session: t.session,
        language: languageFor('en'),
        clock: t.clock,
        config,
        services,
        getDatabase: () => t.db,
    })
    return { ...t, ctx, services, config }
}
