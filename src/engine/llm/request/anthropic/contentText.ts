// 응답의 content 블록들을 글 하나로 합친다(생각 블록은 <Thoughts> 로 감싼다).
// 원본에서 같은 코드가 세 번 쓰인다: Bedrock 응답, 배치 결과, 일반 응답.

// 원본: reference/src/ts/process/request/anthropic.ts:520-548 (Bedrock), 792-821 (배치), 1176-1205 (일반 응답)
export function joinClaudeContents(contents: any[]): string {
    let resText = ''
    let thinking = false
    for(const content of contents){
        if(content.type === 'text'){
            if(thinking){
                resText += "</Thoughts>\n\n"
                thinking = false
            }
            resText += content.text
        }
        if(content.type === 'thinking'){
            if(!thinking){
                resText += "<Thoughts>\n"
                thinking = true
            }
            resText += content.thinking ?? ''
        }
        if(content.type === 'redacted_thinking'){
            if(!thinking){
                resText += "<Thoughts>\n"
                thinking = true
            }
            resText += '\n{{redacted_thinking}}\n'
        }
    }

    if(thinking){
        resText += "</Thoughts>\n\n"
    }
    return resText
}
