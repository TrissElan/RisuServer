import { transform } from 'sucrase'

// 원본: reference/src/ts/plugins/apiV3/transpiler.ts:1-10 (원본은 sucrase 를 동적으로 불러온다)
export async function pluginCodeTranspiler(code: string): Promise<string> {
    //Maybe jsx in the future?
    const transformed = transform(code, {
        transforms: ['typescript'],
    });

    return transformed.code;
}
