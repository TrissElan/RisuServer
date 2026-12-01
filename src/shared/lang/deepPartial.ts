// 원본: reference/src/types.d.ts:1-3 (전역 DeepPartial. 언어 표 파일의 `satisfies` 검사에 쓰인다)
export type DeepPartial<T> = {
    [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P]
}
