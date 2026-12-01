// 원본: reference/src/ts/plugins/plugins.svelte.ts:51-62 (compareVersions)
// 점으로 나눈 숫자를 앞에서부터 비교한다. 없는 자리나 숫자가 아닌 자리(NaN)는 0 으로 본다.
export const compareVersions = (v1: string, v2: string): 0|1|-1 => {
    const v1parts = v1.split('.').map(Number);
    const v2parts = v2.split('.').map(Number);
    const len = Math.max(v1parts.length, v2parts.length);
    for (let i = 0; i < len; i++) {
        const part1 = v1parts[i] || 0;
        const part2 = v2parts[i] || 0;
        if (part1 > part2) return 1;
        if (part1 < part2) return -1;
    }
    return 0;
}
