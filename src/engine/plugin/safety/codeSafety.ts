// 플러그인 코드의 안전 검사. 원본: reference/src/ts/plugins/pluginSafety.ts
// 원본은 acorn, acorn-walk, astring 을 동적으로 불러온다. 여기서는 일반 가져오기로 쓴다.
// 원본의 검사 결과 캐시는 브라우저 localStorage(`safety-<해시>` 키)였다. 여기서는 만드는 함수가 돌려주는 검사기 안의 Map 에 둔다.
// (localStorage 가득 참 오류를 만나면 safety- 로 시작하는 항목을 지우던 원본 처리는 Map 에는 해당이 없어 옮기지 않았다.)
import * as acorn from 'acorn'
import * as walk from 'acorn-walk'
import { generate } from 'astring'
import { hasher as defaultHasher } from '../../../shared/crypto'

// 원본: pluginSafety.ts:3-8
export interface CheckResult {
    isSafe: boolean;
    errors: PluginSafetyErrors[];
    checkerVersion: number;
    modifiedCode: string;
}

// 원본: pluginSafety.ts:10-11
type DangerousNodeType = 'CallExpression' | 'NewExpression' | 'Identifier' | 'ThisExpression' | 'DefaultWarning'
export type UserFriendlyRuleAlertKey = 'eval' | 'globalAccess' | 'thisOutsideClass' | 'errorInVerification' | 'storageAccess';

// 원본: pluginSafety.ts:13-18
interface BlacklistRule {
    nodeType: DangerousNodeType;
    identifierName?: string;
    message: string;
    userAlertKey: UserFriendlyRuleAlertKey;
}

// 원본: pluginSafety.ts:20-45
const SAFETY_BLACKLIST: BlacklistRule[] = [
    {
        nodeType: 'CallExpression',
        identifierName: 'eval',
        message: 'Usage of "eval()" is forbidden.',
        userAlertKey: 'eval'
    },
    {
        nodeType: 'NewExpression',
        identifierName: 'Function',
        message: 'Usage of "new Function()" is forbidden.',
        userAlertKey: 'eval'
    },
    {
        nodeType: 'Identifier',
        identifierName: 'sessionStorage',
        message: 'Access to "sessionStorage" is forbidden.',
        userAlertKey: 'storageAccess'
    },
    {
        nodeType: 'Identifier',
        identifierName: 'cookieStore',
        message: 'Access to "cookieStore" is forbidden.',
        userAlertKey: 'storageAccess'
    },
];

// 원본: pluginSafety.ts:47-50
export type PluginSafetyErrors = {
    message: string; //message for developers
    userAlertKey: UserFriendlyRuleAlertKey; //key for user-friendly alert messages
}

// Increment this version if the safety rules change to invalidate the cache
// 원본: pluginSafety.ts:53-54
export const checkerVersion = 3;

export type CodeSafetyChecker = (code: string) => Promise<CheckResult>

export interface CodeSafetyDeps {
    // 코드의 해시를 구하는 함수. 없으면 src/shared/crypto 의 hasher(원본 parser.svelte.ts 의 hasher 와 같다)를 쓴다.
    hasher?: (data: Uint8Array) => Promise<string>
}

// 원본: reference/src/ts/plugins/pluginSafety.ts:55-166 (checkCodeSafety)
export function createCodeSafetyChecker(deps: CodeSafetyDeps = {}): CodeSafetyChecker {
    const hasher = deps.hasher ?? defaultHasher
    // 원본의 localStorage 자리. 값은 JSON 글자로 두어, 꺼낼 때마다 새 객체가 나오는 원본 동작과 같게 한다.
    const cache = new Map<string, string>()

    return async function checkCodeSafety(code: string): Promise<CheckResult> {
        const errors: PluginSafetyErrors[] = [];

        const hashedCode = await hasher(new TextEncoder().encode(code));
        const cacheKey = `safety-${hashedCode}`;
        try {
            const cachedResult = cache.get(cacheKey);
            if (cachedResult) {
                const got = JSON.parse(cachedResult) as CheckResult;
                if (got.checkerVersion === checkerVersion) {
                    return got;
                }
                cache.delete(cacheKey);
            }
        } catch {
            cache.delete(cacheKey);
        }

        try {
            const ast = acorn.parse(code, { ecmaVersion: 'latest' });

            walk.ancestor(ast, {

                CallExpression(node: any) {
                    if (node.callee?.type === 'Identifier') {
                        validateNode(node, 'CallExpression', node.callee.name, errors);
                    }
                },
                NewExpression(node: any) {
                    if (node.callee?.type === 'Identifier') {
                        validateNode(node, 'NewExpression', node.callee.name, errors);
                    }
                },

                Identifier(node: any, _state: unknown, _ancestors: any[]) {
                    const name = node.name;

                    switch (name) {
                        case 'window':
                        case 'global':
                        case 'globalThis':
                        case 'self':
                        case 'top':
                        case 'parent':
                        case 'frames':
                            node.name = 'safeGlobalThis';
                            return;
                        case 'localStorage':
                            node.name = 'safeLocalStorage';
                            return;
                        case 'indexedDB':
                            node.name = 'safeIdbFactory';
                            return;
                        case 'document':
                            node.name = 'safeDocument';
                            return;
                        case 'Function':
                            node.name = 'SafeFunction';
                            return;
                        case 'prototype':
                            node.name = 'safePrototype';
                            return;
                        case 'ownerDocument':
                            node.name = 'safeOwnerDocument';
                            return;
                        case 'constructor':
                            node.name = 'safeConstructor';
                            return;
                    }
                    const isTarget = SAFETY_BLACKLIST.some(r => r.nodeType === 'Identifier' && r.identifierName === name);
                    if (!isTarget) return;

                    validateNode(node, 'Identifier', name, errors);
                }
            });

            const modifiedCode = generate(ast);
            code = modifiedCode;

        } catch (err) {
            // Handles syntax errors or import errors
            return {
                isSafe: false,
                errors: [{
                    message: `Error during code verification: ${(err as Error).message}`,
                    userAlertKey: 'errorInVerification'
                }],
                checkerVersion,
                modifiedCode: code
            };
        }

        errors.push({
            message: 'Code passed safety checks but may still be unsafe due to limitations in static analysis.',
            userAlertKey: 'errorInVerification'
        })

        const result: CheckResult = { isSafe: errors.length === 0, errors, checkerVersion, modifiedCode: code };
        cache.set(cacheKey, JSON.stringify(result));
        return result;
    }
}

// 원본: pluginSafety.ts:183-191
function validateNode(node: any, type: DangerousNodeType, name: string | undefined, errors: PluginSafetyErrors[]) {
    const rule = SAFETY_BLACKLIST.find(r => r.nodeType === type && r.identifierName === name);
    if (rule) {
        errors.push({
            message: rule.message,
            userAlertKey: rule.userAlertKey
        });
    }
}
