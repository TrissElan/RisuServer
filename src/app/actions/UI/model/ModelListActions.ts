// 모델 고르기 단추(원본 reference/src/lib/UI/ModelList.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   바깥 배경 onclick (39-41행: openOptions = false), 되돌아가기 단추 onclick (49-51행: openOptions = false)   → close
//   안쪽 칸 onclick (42-45행: e.stopPropagation(); onclick?.(e))                                           → innerClick (stopPropagation 은 요소의 data-stop 이 한다)
//   모델 단추들 onclick (63, 68, 77, 82, 93, 102행: changeModel(이름))                                       → pick
//   changeModel (25-29행: value = name; openOptions = false; onChange(name))                              → pick 안에서 같은 차례로 한다
//   '추천하지 않는 것도 보기' 체크 칸 bind:check={showUnrec} (105행)                                           → setShowUnrec
//   모델 단추 onclick (112행: openOptions = true)                                                         → open
// innerClick 과 pick 은 부모의 동작을 부르므로 DB 를 고칠 수 있다(touchesDatabase 를 끄지 않는다).
// 원본의 value 는 $bindable 이다. 서버판은 부모의 동작 참조(bind)를 이름으로 받아, 고른 모델 id 를 입력으로 주어 부른다.
// 모델 설정(DB)을 실제로 고치는 것은 그 부모의 bind 동작이다(원본에서 bind:value={DBState.db.aiModel} 처럼 부모가 묶던 자리).
//
// Horde 목록(원본 73-88행)은 원본이 Horde 칸을 펼칠 때(칸 안의 내용이 그려질 때) {#await getHordeModels()} 로 받아 오던 것이다. view 에서는 네트워크를 부르지 않으므로
// Horde 칸(Accordion)이 펼쳐질 때 부르는 동작 loadHorde 가 받아 와 지역 상태 horde 에 둔다. 받는 중에는 'loading' 이고, 받으면 'done' 이다(받기에 실패하면 원본의 getHordeModels 가 빈 목록을 돌려준다).
// 창을 열기만 해서는 받지 않는다. 칸을 펼칠 때마다 받는다(원본도 칸이 그려질 때마다 {#await} 를 새로 시작한다).
import type { HordeModel } from '../../../../engine/llm/catalog/remote/horde'
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseBoolean, parseText, parseNone } from '../../core/args'
import type { ActionRef } from '../../core/callRef'
import { parseInstance } from './modelArgs'
import type { ModelRemoteServices } from './modelServices'

export const MODEL_LIST = 'lib/UI/ModelList.svelte'

export const MODEL_LIST_ACTION = {
    open: `${MODEL_LIST}#open`,
    loadHorde: `${MODEL_LIST}#loadHorde`,
    close: `${MODEL_LIST}#close`,
    innerClick: `${MODEL_LIST}#innerClick`,
    pick: `${MODEL_LIST}#pick`,
    setShowUnrec: `${MODEL_LIST}#setShowUnrec`,
} as const

// Horde 목록을 받아 오는 상태. idle 은 아직 받기를 시작하지 않은 것이다(그릴 때는 loading 과 같다).
export interface HordeListState {
    status: 'idle' | 'loading' | 'done'
    models: HordeModel[]
}

// 원본 ModelList.svelte:23, 30 의 $state openOptions, showUnrec
export function modelListLocalState(local: LocalStateAccess, instance: string) {
    return {
        openOptions: local.store(MODEL_LIST, 'openOptions', () => false, instance),
        showUnrec: local.store(MODEL_LIST, 'showUnrec', () => false, instance),
    }
}

// Horde 목록(위 설명). 창이 열려 있는 동안만 그리는 쪽이 읽으므로 따로 둔다(창이 닫히면 그리는 쪽이 읽지 않아 그리기 구간이 끝날 때 지워진다).
export function modelListHordeState(local: LocalStateAccess, instance: string) {
    return local.store<HordeListState>(MODEL_LIST, 'horde', () => ({ status: 'idle', models: [] }), instance)
}

export interface ModelListActionDeps {
    logger: Logger
    remote: Pick<ModelRemoteServices, 'horde'>
}

interface InstanceArgs {
    instance: string
}

interface InnerClickArgs {
    onclick: ActionRef | null
}

interface PickArgs {
    instance: string
    id: string
    bind: ActionRef | null
    onChange: ActionRef | null
}

export function registerModelListActions(registry: ActionRegistry, deps: ModelListActionDeps): void {
    // 원본 112행
    registry.register<InstanceArgs, null>({
        name: MODEL_LIST_ACTION.open,
        touchesDatabase: false,
        parseArgs: (raw) => ({ instance: parseInstance(raw) }),
        parseInput: parseNone,
        run({ session, args }) {
            modelListLocalState(session.local, args.instance).openOptions.set(true)
        },
    })

    // 원본 73-88행. Horde 칸을 펼칠 때 목록을 받는다.
    registry.register<InstanceArgs, null>({
        name: MODEL_LIST_ACTION.loadHorde,
        touchesDatabase: false,
        parseArgs: (raw) => ({ instance: parseInstance(raw) }),
        parseInput: parseNone,
        async run({ session, args }) {
            const { openOptions } = modelListLocalState(session.local, args.instance)
            const horde = modelListHordeState(session.local, args.instance)
            horde.set({ status: 'loading', models: [] })
            const models = await deps.remote.horde.getHordeModels()
            // 받는 사이에 창이 닫혔으면 상태를 남기지 않는다(닫힌 창은 Horde 상태를 읽지 않아 지워진다. 지워진 뒤에 다시 만들지 않는다).
            if (openOptions.get()) {
                horde.set({ status: 'done', models })
            }
        },
    })

    // 원본 39-41행, 49-51행
    registry.register<InstanceArgs, null>({
        name: MODEL_LIST_ACTION.close,
        touchesDatabase: false,
        parseArgs: (raw) => ({ instance: parseInstance(raw) }),
        parseInput: parseNone,
        run({ session, args }) {
            modelListLocalState(session.local, args.instance).openOptions.set(false)
        },
    })

    // 원본 42-45행. onclick 콜백은 이벤트를 받지만 서버로는 보낼 수 없어 입력 없이 부른다.
    registry.register<InnerClickArgs, null>({
        name: MODEL_LIST_ACTION.innerClick,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { onclick: parseActionRef(raw.onclick) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'ModelList', args.onclick, null)
        },
    })

    // 원본 25-29행 changeModel
    registry.register<PickArgs, null>({
        name: MODEL_LIST_ACTION.pick,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return {
                instance: parseInstance(raw),
                id: parseText(raw.id),
                bind: parseActionRef(raw.bind),
                onChange: parseActionRef(raw.onChange),
            }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            // value = name
            await callActionRef(registry, deps.logger, session, 'ModelList', args.bind, args.id)
            // openOptions = false
            modelListLocalState(session.local, args.instance).openOptions.set(false)
            // onChange(name)
            await callActionRef(registry, deps.logger, session, 'ModelList', args.onChange, args.id)
        },
    })

    // 원본 105행 bind:check={showUnrec}
    registry.register<InstanceArgs, boolean>({
        name: MODEL_LIST_ACTION.setShowUnrec,
        touchesDatabase: false,
        parseArgs: (raw) => ({ instance: parseInstance(raw) }),
        parseInput: parseBoolean,
        run({ session, args, input }) {
            modelListLocalState(session.local, args.instance).showUnrec.set(input)
        },
    })
}
