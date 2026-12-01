import { describe, expect, it } from 'vitest'
import { checkerVersion, createCodeSafetyChecker } from './codeSafety'
import { pluginCodeTranspiler } from './transpiler'

// 기대값은 원본 reference/src/ts/plugins/pluginSafety.ts 를 읽고 구했다.
// acorn-walk 의 ancestor 는 자식을 먼저 방문한 뒤 그 노드의 방문자를 부른다(node_modules/acorn-walk 의 ancestor 구현).
// 그래서 `new Function()` 은 callee 식별자가 먼저 SafeFunction 으로 바뀐 뒤 NewExpression 방문자가 보므로 규칙에 걸리지 않는다.
const FINAL_NOTE = {
    message: 'Code passed safety checks but may still be unsafe due to limitations in static analysis.',
    userAlertKey: 'errorInVerification',
}

describe('createCodeSafetyChecker', () => {
    it('검사기 버전은 3 이다(원본 pluginSafety.ts:54)', () => {
        expect(checkerVersion).toBe(3)
    })

    it('eval 호출을 막고, 끝에 정적 분석 한계 안내를 항상 덧붙인다', async () => {
        const check = createCodeSafetyChecker()
        const result = await check('eval("1+1")')
        expect(result.errors).toEqual([
            { message: 'Usage of "eval()" is forbidden.', userAlertKey: 'eval' },
            FINAL_NOTE,
        ])
        expect(result.isSafe).toBe(false)
        expect(result.checkerVersion).toBe(3)
    })

    it('막을 것이 없어도 안내 한 줄이 들어가므로 isSafe 는 거짓이다(원본 153-158행)', async () => {
        const check = createCodeSafetyChecker()
        const result = await check('const a = 1;')
        expect(result.errors).toEqual([FINAL_NOTE])
        expect(result.isSafe).toBe(false)
        expect(result.modifiedCode).toBe('const a = 1;\n')
    })

    it('sessionStorage 와 cookieStore 접근을 막는다', async () => {
        const check = createCodeSafetyChecker()
        const a = await check('sessionStorage.setItem("a","b")')
        expect(a.errors[0]).toEqual({ message: 'Access to "sessionStorage" is forbidden.', userAlertKey: 'storageAccess' })
        const b = await check('cookieStore.get("a")')
        expect(b.errors[0]).toEqual({ message: 'Access to "cookieStore" is forbidden.', userAlertKey: 'storageAccess' })
    })

    it('전역 접근 이름을 안전한 이름으로 바꾼다', async () => {
        const check = createCodeSafetyChecker()
        const names: [string, string][] = [
            ['window', 'safeGlobalThis'],
            ['global', 'safeGlobalThis'],
            ['globalThis', 'safeGlobalThis'],
            ['self', 'safeGlobalThis'],
            ['top', 'safeGlobalThis'],
            ['parent', 'safeGlobalThis'],
            ['frames', 'safeGlobalThis'],
            ['localStorage', 'safeLocalStorage'],
            ['indexedDB', 'safeIdbFactory'],
            ['document', 'safeDocument'],
            ['ownerDocument', 'safeOwnerDocument'],
        ]
        for (const [from, to] of names) {
            const result = await check(`${from}.x = 1;`)
            expect(result.modifiedCode).toBe(`${to}.x = 1;\n`)
            expect(result.errors).toEqual([FINAL_NOTE])
        }
    })

    it('prototype, constructor, Function 이름도 바꾼다', async () => {
        const check = createCodeSafetyChecker()
        expect((await check('prototype.b = 1;')).modifiedCode).toBe('safePrototype.b = 1;\n')
        expect((await check('a[constructor]("x");')).modifiedCode).toBe('a[safeConstructor]("x");\n')
        expect((await check('const f = Function;')).modifiedCode).toBe('const f = SafeFunction;\n')
    })

    it('점으로 쓴 속성 이름(a.prototype)은 acorn-walk 가 식별자로 방문하지 않아 바뀌지 않는다', async () => {
        const check = createCodeSafetyChecker()
        expect((await check('a.prototype.b = 1;')).modifiedCode).toBe('a.prototype.b = 1;\n')
        expect((await check('a.constructor("x");')).modifiedCode).toBe('a.constructor("x");\n')
    })

    it('new Function 은 callee 가 먼저 바뀌어 규칙에 걸리지 않고 SafeFunction 이 된다', async () => {
        const check = createCodeSafetyChecker()
        const result = await check('new Function("return 1")')
        expect(result.errors).toEqual([FINAL_NOTE])
        expect(result.modifiedCode).toBe('new SafeFunction("return 1");\n')
    })

    it('호출 대상이 식별자가 아니면(a.eval()) eval 규칙을 쓰지 않는다', async () => {
        const check = createCodeSafetyChecker()
        const result = await check('a.eval("1")')
        expect(result.errors).toEqual([FINAL_NOTE])
    })

    it('문법 오류는 검증 오류 하나만 돌려주고 원래 코드를 그대로 둔다', async () => {
        const check = createCodeSafetyChecker()
        const result = await check('const = ;')
        expect(result.isSafe).toBe(false)
        expect(result.errors).toHaveLength(1)
        expect(result.errors[0].userAlertKey).toBe('errorInVerification')
        expect(result.errors[0].message).toBe('Error during code verification: Unexpected token (1:6)')
        expect(result.modifiedCode).toBe('const = ;')
        expect(result.checkerVersion).toBe(3)
    })

    it('같은 코드는 해시를 구한 뒤 캐시에서 꺼내고, 꺼낸 것을 고쳐도 다음 결과에 새지 않는다', async () => {
        let hashCalls = 0
        const check = createCodeSafetyChecker({
            hasher: async (data) => {
                hashCalls++
                return 'hash-' + data.length
            },
        })
        const first = await check('eval("1")')
        first.errors.length = 0
        first.modifiedCode = 'changed'
        const second = await check('eval("1")')
        expect(second.errors).toHaveLength(2)
        expect(second.modifiedCode).toBe('eval("1");\n')
        // 원본도 캐시를 보기 전에 매번 해시를 구한다(pluginSafety.ts:58)
        expect(hashCalls).toBe(2)
    })

    it('문법 오류 결과는 캐시에 넣지 않는다(원본은 오류 반환 시 저장하지 않는다)', async () => {
        const check = createCodeSafetyChecker()
        const a = await check('const = ;')
        const b = await check('const = ;')
        expect(b).toEqual(a)
        expect(b).not.toBe(a)
    })

    it('검사기마다 캐시가 따로다', async () => {
        const hashes: string[] = []
        const hasher = async (d: Uint8Array) => { hashes.push('x'); return 'same' }
        const a = createCodeSafetyChecker({ hasher })
        const b = createCodeSafetyChecker({ hasher })
        await a('1')
        expect((await b('1')).modifiedCode).toBe('1;\n')
    })
})

describe('pluginCodeTranspiler', () => {
    it('타입스크립트의 타입을 지운다', async () => {
        const out = await pluginCodeTranspiler('const a: number = 1;\nfunction f(x: string): void {}\n')
        expect(out).not.toContain(': number')
        expect(out).not.toContain(': string')
        expect(out).toContain('const a = 1;')
        expect(out).toContain('function f(x) {}')
    })

    it('문법이 틀리면 던진다', async () => {
        await expect(pluginCodeTranspiler('const = ;')).rejects.toThrow()
    })
})
