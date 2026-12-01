import { describe, expect, it } from "vitest";

import { parseAdditionalParamJsonValue } from "./additionalParams";

// 원본 테스트: reference/src/ts/process/request/tests/additionalParams.test.ts
describe("parseAdditionalParamJsonValue", () => {
    it("parses standard JSON additional parameter values", () => {
        expect(
            parseAdditionalParamJsonValue('{"enable_thinking":true,"budget_tokens":0}')
        ).toEqual({
            enable_thinking: true,
            budget_tokens: 0,
        });
    });

    it("accepts Python-style booleans and null in json:: values", () => {
        expect(
            parseAdditionalParamJsonValue(
                '{"enable_thinking": True, "nested": {"flag": False, "value": None}}'
            )
        ).toEqual({
            enable_thinking: true,
            nested: {
                flag: false,
                value: null,
            },
        });
    });

    it("does not rewrite quoted keyword strings", () => {
        expect(
            parseAdditionalParamJsonValue(
                '{"string_true": "True", "string_false": "False", "string_none": "None"}'
            )
        ).toEqual({
            string_true: "True",
            string_false: "False",
            string_none: "None",
        });
    });

    it("returns undefined for invalid json:: payloads", () => {
        expect(parseAdditionalParamJsonValue('{"enable_thinking": Truthy}')).toBeUndefined();
    });
});

// 아래는 원본 코드를 읽어 손으로 구한 경계 입력이다.
describe("parseAdditionalParamJsonValue 경계 입력", () => {
    it("빈 문자열은 JSON 으로도 읽히지 않고 바꿀 키워드도 없어 undefined", () => {
        expect(parseAdditionalParamJsonValue("")).toBeUndefined();
    });

    it("키워드 한 개만 있는 값도 바꿔서 읽는다", () => {
        expect(parseAdditionalParamJsonValue("True")).toBe(true);
        expect(parseAdditionalParamJsonValue("False")).toBe(false);
        expect(parseAdditionalParamJsonValue("None")).toBeNull();
    });

    it("키워드가 다른 낱말의 일부이면 바꾸지 않는다 (앞뒤가 영문자·숫자·_·$ 이면 경계가 아님)", () => {
        expect(parseAdditionalParamJsonValue("[NoneX]")).toBeUndefined();
        expect(parseAdditionalParamJsonValue("[xTrue]")).toBeUndefined();
        expect(parseAdditionalParamJsonValue("[True_]")).toBeUndefined();
        expect(parseAdditionalParamJsonValue("[$False]")).toBeUndefined();
        expect(parseAdditionalParamJsonValue("[True1]")).toBeUndefined();
    });

    it("키워드 바로 앞뒤가 쉼표·대괄호이면 바꾼다", () => {
        expect(parseAdditionalParamJsonValue("[True,False,None]")).toEqual([true, false, null]);
    });

    it("작은따옴표 안의 키워드는 바꾸지 않지만, 작은따옴표 문자열은 JSON 이 아니어서 undefined", () => {
        expect(parseAdditionalParamJsonValue("{'a': True}")).toBeUndefined();
    });

    it("큰따옴표 문자열 안의 역슬래시 이스케이프 뒤의 따옴표는 문자열을 닫지 않는다", () => {
        // 문자열은 "a\"True" 이고 밖의 True 는 바뀐다
        expect(parseAdditionalParamJsonValue('["a\\"True", True]')).toEqual(['a"True', true]);
    });

    it("정상 JSON 은 바꾸지 않고 그대로 읽는다", () => {
        expect(parseAdditionalParamJsonValue("[1, 2, 3]")).toEqual([1, 2, 3]);
        expect(parseAdditionalParamJsonValue("null")).toBeNull();
        expect(parseAdditionalParamJsonValue('"True"')).toBe("True");
    });

    it("닫히지 않은 따옴표 뒤의 키워드는 문자열 안으로 보고 바꾸지 않는다", () => {
        // 바뀐 것이 없으므로 undefined
        expect(parseAdditionalParamJsonValue('{"a": "True')).toBeUndefined();
    });
});
