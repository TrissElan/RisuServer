import { describe, expect, it } from 'vitest'
import { ALL_SEPARATE_PARAMETERS_ACTION } from '../../app/actions/Others/AllSeperateParametersActions'
import { createFakeDb } from '../../app/session/session.testkit'
import { createTestView } from '../core/view.testkit'
import { AllSeperateParameters } from './AllSeperateParameters'

// 기대값은 원본 reference/src/lib/Others/AllSeperateParameters.svelte 를 읽어 구했다. 원본과 같은 모양인지는 parity/viewOthersAllSeperateParameters.test.ts 가 원본을 그려 견준다.
function setup() {
  return createTestView({
    db: createFakeDb({
      aiModel: 'gpt4o', subModel: 'gpt4o_mini', seperateModelsForAxModels: false,
      seperateModels: { memory: '', emotion: '', translate: '', otherAx: '' },
      seperateParameters: { memory: { temperature: 50, top_k: 4 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
    } as never) as never,
  })
}

const has = (got: string, ...parts: string[]) => parts.forEach((p) => expect(got).toContain(p))
const lacks = (got: string, ...parts: string[]) => parts.forEach((p) => expect(got).not.toContain(p))

describe('AllSeperateParameters', () => {
  it('원본 순서대로 슬라이더 칸과 Top K 등을 그리고, 칸마다 bind 동작을 단다', async () => {
    const t = setup()
    const got = (await AllSeperateParameters({ value: { temperature: 50, top_k: 4 } as never, paramKey: 'memory' }, t.ctx)).html
    has(got, 'Top K', 'Repetition Penalty', 'Min P', 'Top A', 'Top P')
    has(got, ALL_SEPARATE_PARAMETERS_ACTION.setField, '&quot;memory&quot;', '&quot;top_k&quot;')
    lacks(got, 'lucide-file-down', 'lucide-file-up')
  })

  it('withImportExport 를 주면 내보내기·가져오기 단추를 그리고 각각 동작을 단다', async () => {
    const t = setup()
    const got = (await AllSeperateParameters({ value: {} as never, paramKey: 'memory', withImportExport: true }, t.ctx)).html
    has(got, 'lucide-file-down', 'lucide-file-up', ALL_SEPARATE_PARAMETERS_ACTION.download, ALL_SEPARATE_PARAMETERS_ACTION.upload)
  })

  it('paramKey 가 없으면 bind 동작을 달지 않는다(위치를 모른다)', async () => {
    const t = setup()
    const got = (await AllSeperateParameters({ value: {} as never }, t.ctx)).html
    lacks(got, ALL_SEPARATE_PARAMETERS_ACTION.setField)
  })

  it('override 를 주면 위치가 seperateParameters.overrides[모델] 이다', async () => {
    const t = setup()
    const got = (await AllSeperateParameters({ value: {} as never, paramKey: 'gpt-4o', override: true }, t.ctx)).html
    has(got, '&quot;overrides&quot;', '&quot;gpt-4o&quot;', ALL_SEPARATE_PARAMETERS_ACTION.setField)
  })
})
