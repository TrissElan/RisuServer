// 에셋 표기 {{종류::값}} 의 정규식.
// 원본은 모듈 전역 정규식 하나를 공유한다. 원본의 쓰임은 parser.svelte.ts:499 의 replaceAsync(util.ts:1117-1123, string.matchAll 후 string.replace)와
// process/scripts.ts:362 의 data.matchAll(assetRegex) 두 곳이다. matchAll 은 원래 정규식의 lastIndex 에서 시작하는 복사본을 쓰고
// g 플래그 replace 는 lastIndex 를 0 으로 되돌리므로 원본에서는 lastIndex 가 늘 0 이다.
// 호출마다 새 정규식을 만들면 같은 결과가 나오고 공유 상태가 없다.
// 원본: reference/src/ts/parser/parser.svelte.ts:412
export function createAssetRegex(): RegExp {
    return /{{(raw|path|img|image|video|audio|bgm|bg|emotion|asset|video-img|source)::(.+?)}}/gms
}
