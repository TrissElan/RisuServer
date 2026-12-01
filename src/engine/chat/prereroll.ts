// 원본: reference/src/ts/process/prereroll.ts:1-29
// 원본의 모듈 전역(rerolls, rerollIndex)은 만드는 함수가 돌려주는 객체 안에 둔다.
// 원본과 같은 동작을 위해 일반 객체를 그대로 쓴다.
export interface Prereroller {
    Prereroll(genId:string): string|null
    PreUnreroll(genId:string): string|null
    addRerolls(genId:string, values:string[]): void
}

export function createPrereroller(): Prereroller {
    let rerolls:{[key:string]:string[]} = {};
    let rerollIndex:{[key:string]:number} = {};

    function Prereroll(genId:string){
        if(rerolls[genId]){
            let index = rerollIndex[genId];
            index += 1;
            rerollIndex[genId] = index;
            return rerolls[genId][index] ?? null;
        }
        return null;
    }
    function PreUnreroll(genId:string){
        if(rerolls[genId]){
            let index = rerollIndex[genId];
            index -= 1;
            if(index < 0){
                return null
            }
            rerollIndex[genId] = index;
            return rerolls[genId][index] ?? null;
        }
        return null;
    }

    function addRerolls(genId:string, values:string[]){
        rerolls[genId] = values;
        rerollIndex[genId] = 0;
    }

    return { Prereroll, PreUnreroll, addRerolls }
}
