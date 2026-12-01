// 원본: reference/src/ts/process/tts.ts:95-105
// 읽을 글을 다듬는다. '*' 를 모두 지우고, 캐릭터가 '따옴표 안만 읽기'를 켰으면 "..." 와 「...」 안의 글만 이어 붙인다(없으면 빈 글).
export function prepareReadText(text: string, readOnlyQuoted: boolean | undefined): string {
    text = text.replace(/\*/g,'')

    if(readOnlyQuoted){
        const matches = text.match(/["「](.*?)["」]/g)
        if(matches && matches.length > 0){
            text = matches.map(match => match.slice(1, -1)).join("");
        }
        else{
            text = ''
        }
    }
    return text
}
