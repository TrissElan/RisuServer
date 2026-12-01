// 글 안의 {{char}}, {{user}} 자리 표시를 바꾼다. 지금 캐릭터 이름과 사용자 이름은 인자로 받는다.

// 원본: reference/src/ts/util.ts:101-108
// 원본의 두 번째 인자(name)는 쓰이지 않고, 캐릭터 이름은 지금 선택된 캐릭터의 name 을 읽는다. 여기서는 그 값을 charName 으로 받는다.
// 문자열을 그대로 바꿔 넣으므로 이름에 $& 같은 것이 있으면 원본과 똑같이 바꿔치기 규칙이 적용된다.
export const replacePlaceholders = (msg: string, charName: string, userName: string) => {
    return msg  .replace(/({{char}})|({{Char}})|(<Char>)|(<char>)/gi, charName)
                .replace(/({{user}})|({{User}})|(<User>)|(<user>)/gi, userName)
                .replace(/(\{\{((set)|(get))var::.+?\}\})/gu,'')
}
