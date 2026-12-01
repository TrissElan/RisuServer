// 원본 strongBan 이 쓰던 localStorage 자리(reference/src/ts/tokenizer.ts:493-494, 540). 값은 JSON 문자열
export interface StrongBanCache { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void> }
