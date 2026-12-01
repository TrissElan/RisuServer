// 격리 안에서 문자열로 코드를 만드는 길(eval, Function 과 비동기·생성기·비동기 생성기 함수의 생성자)을 막는 고정 스크립트.
// 원본: reference/src/ts/plugins/apiV3/factory.ts:466, 930 (iframe 의 CSP script-src 에 'unsafe-eval' 이 없다. 'wasm-unsafe-eval' 만 있다)
// isolated-vm 의 격리에는 코드 생성을 끄는 옵션이 없다. 그래서 서버 쪽 평가(Context.eval 로 돌리는 초기 스크립트와 플러그인 코드)는 그대로 두고,
// 격리 안의 전역 eval 과 함수 생성자들을 EvalError 를 던지는 것으로 바꾼다(격리 안에서 그대로 통한다. 확인함).
// 이것은 원본과 같게 하려는 것이다. 격리의 근거는 격리(Isolate)의 경계이지 이 스크립트가 아니다.
// 가장 먼저 돈다(플러그인 코드와 전역 스크립트보다 앞).
export const EVAL_BLOCK_SCRIPT: string = String.raw`(function () {
    "use strict";
    const G = globalThis;
    const MESSAGE = "Refused to evaluate a string as JavaScript because 'unsafe-eval' is not an allowed source of script in the following Content Security Policy directive: \"script-src 'wasm-unsafe-eval'\".";
    const defineProperty = Object.defineProperty, getPrototypeOf = Object.getPrototypeOf;
    const refuse = (name) => {
        const holder = { [name]: function () { throw new EvalError(MESSAGE); } };
        return holder[name];
    };
    const evalBlocked = refuse("eval");
    defineProperty(G, "eval", { value: evalBlocked, writable: true, enumerable: false, configurable: true });
    // 함수 종류마다 프로토타입의 constructor 를 바꾼다. Function 은 전역에도 바꿔 단다.
    const kinds = [
        ["Function", getPrototypeOf(function () {}), true],
        ["AsyncFunction", getPrototypeOf(async function () {}), false],
        ["GeneratorFunction", getPrototypeOf(function* () {}), false],
        ["AsyncGeneratorFunction", getPrototypeOf(async function* () {}), false],
    ];
    for (let i = 0; i < kinds.length; i++) {
        const name = kinds[i][0], proto = kinds[i][1], isGlobal = kinds[i][2];
        const blocked = refuse(name);
        defineProperty(blocked, "prototype", { value: proto, writable: false, enumerable: false, configurable: false });
        defineProperty(proto, "constructor", { value: blocked, writable: false, enumerable: false, configurable: true });
        if (isGlobal) defineProperty(G, "Function", { value: blocked, writable: true, enumerable: false, configurable: true });
    }
})`
